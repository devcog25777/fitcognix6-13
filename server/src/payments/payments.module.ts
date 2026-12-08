import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, Injectable, Ip, Logger, Module, NotFoundException, Param, Patch, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common'
import type { RawBodyRequest } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ApiBearerAuth, ApiExcludeEndpoint, ApiProduces, ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import type { Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, Public, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY, isMinor } from '../common/util'
import { NotificationsService } from '../notifications/notifications.module'
import { couponDiscount, createOrder, fyLabel, gstSplit, razorpayConfigured, refundPayment, verifyCheckoutSignature, verifyWebhookSignature } from './razorpay'
import { invoiceHtml, invoicePdf } from './invoice'

export class QuoteDto {
  @IsString() planId: string
  @IsOptional() @IsString() @Length(3, 30) couponCode?: string
}
export class VerifyDto {
  @IsString() razorpay_order_id: string
  @IsString() razorpay_payment_id: string
  @IsString() razorpay_signature: string
}
export class DevCompleteDto {
  @IsString() orderId: string
}
export class OfflinePaymentDto extends QuoteDto {
  @IsString() memberId: string
  @IsIn(['cash', 'upi', 'card', 'bank']) method: string
  @IsOptional() @IsString() @Length(1, 60) reference?: string
}
export class FreezeDto {
  @IsInt() @Min(3) @Max(60) days: number
}
export class ExtendDto {
  @IsInt() @Min(1) @Max(365) days: number
  @IsString() @Length(3, 200) reason: string
}
export class CouponDto {
  @IsString() @Length(3, 30) code: string
  @IsIn(['PERCENT', 'FLAT']) kind: 'PERCENT' | 'FLAT'
  /** Percent (1–100) or flat amount in paise. */
  @IsInt() @Min(1) value: number
  @IsOptional() @IsInt() @Min(1) maxUses?: number
  @IsOptional() @IsDateString() validFrom?: string
  @IsOptional() @IsDateString() validTill?: string
  @IsOptional() @IsString({ each: true }) planCodes?: string[]
  @IsOptional() @IsString() branchId?: string
  @IsOptional() @IsBoolean() active?: boolean
}
export class RefundDto {
  @IsOptional() @IsInt() @Min(100) amountPaise?: number
  @IsString() @Length(3, 200) reason: string
}

@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments')
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService, private readonly audit: AuditService) {}

  async quote(planId: string, couponCode: string | undefined, branchId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } })
    if (!plan || !plan.active || (plan.branchId && plan.branchId !== branchId)) throw new NotFoundException('Plan not found')
    let coupon = null
    let discount = 0
    if (couponCode) {
      coupon = await this.prisma.coupon.findUnique({ where: { code: couponCode.trim().toUpperCase() } })
      const now = new Date()
      const bad =
        !coupon || !coupon.active || (coupon.validFrom && coupon.validFrom > now) || (coupon.validTill && coupon.validTill < now) ||
        (coupon.maxUses != null && coupon.used >= coupon.maxUses) || (coupon.planCodes.length && !coupon.planCodes.includes(plan.code)) ||
        (coupon.branchId && coupon.branchId !== branchId)
      if (bad) throw new BadRequestException('This coupon is not valid for this plan')
      discount = couponDiscount(plan.pricePaise, coupon!)
    }
    const amount = plan.pricePaise - discount
    return { plan, coupon, listPricePaise: plan.pricePaise, discountPaise: discount, amountPaise: amount, ...gstSplit(amount) }
  }

  private async memberFor(u: AuthUser) {
    const member = await this.prisma.memberProfile.findUnique({ where: { id: requireMember(u) } })
    if (!member) throw new ForbiddenException()
    if ((member.dob ? isMinor(member.dob) : member.isMinor) && !member.guardianConsent) throw new ForbiddenException('A parent or guardian must give consent before a member under 18 can buy a plan')
    return member
  }

  async createOrder(u: AuthUser, dto: QuoteDto) {
    const member = await this.memberFor(u)
    const q = await this.quote(dto.planId, dto.couponCode, member.branchId)
    const pay = { branchId: member.branchId, memberId: member.id, planId: q.plan.id, amountPaise: q.amountPaise, listPricePaise: q.listPricePaise, discountPaise: q.discountPaise, couponId: q.coupon?.id, taxablePaise: q.taxablePaise, cgstPaise: q.cgstPaise, sgstPaise: q.sgstPaise, igstPaise: q.igstPaise }
    if (q.amountPaise < 100) {
      // fully discounted: no gateway call
      const id = `order_free_${Date.now().toString(36)}`
      await this.prisma.payment.create({ data: { ...pay, razorpayOrderId: id } })
      const captured = await this.capture(id, `pay_free_${Date.now().toString(36)}`, 'coupon')
      return { orderId: id, amount: 0, currency: 'INR', keyId: null, stub: true, free: true, payment: captured }
    }
    const order = await createOrder(q.amountPaise, `fcx_${member.memberCode}_${Date.now()}`, { memberId: member.id, planId: q.plan.id })
    await this.prisma.payment.create({ data: { ...pay, razorpayOrderId: order.id } })
    await this.audit.record(u, 'payment.order', 'Payment', order.id, { amount: q.amountPaise, plan: q.plan.code, coupon: q.coupon?.code })
    return {
      orderId: order.id, amount: q.amountPaise, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID ?? null, stub: !!order.stub, free: false,
      listPricePaise: q.listPricePaise, discountPaise: q.discountPaise, plan: { id: q.plan.id, name: q.plan.name }
    }
  }

  async capture(orderId: string, paymentId: string, method?: string) {
    const pay = await this.prisma.$transaction(async (tx) => {
      const pay = await tx.payment.findUnique({ where: { razorpayOrderId: orderId }, include: { plan: true, branch: true } })
      if (!pay) throw new NotFoundException('Order not found')
      if (pay.status === 'CAPTURED') return { pay, fresh: false }
      const now = new Date()
      const fy = fyLabel(now)
      const prefix = `FCX/${pay.branch.code}/${fy}/`
      const seq = (await tx.payment.count({ where: { branchId: pay.branchId, invoiceNo: { startsWith: prefix } } })) + 1
      const invoiceNo = `${prefix}${String(seq).padStart(4, '0')}`

      let membershipId: string | undefined
      if (pay.plan) {
        const latest = await tx.membership.findFirst({ where: { memberId: pay.memberId, status: { in: ['ACTIVE', 'FROZEN'] } }, orderBy: { endsOn: 'desc' } })
        if (pay.plan.kind === 'PT' && latest) {
          await tx.membership.update({ where: { id: latest.id }, data: { ptLeft: { increment: pay.plan.sessions ?? 0 } } })
          membershipId = latest.id
        } else {
          const startsOn = latest && latest.endsOn > now ? latest.endsOn : now
          const created = await tx.membership.create({
            data: {
              branchId: pay.branchId, memberId: pay.memberId, planId: pay.plan.id, startsOn, status: 'ACTIVE',
              endsOn: new Date(startsOn.getTime() + pay.plan.months * 30 * DAY), ptLeft: pay.plan.kind === 'PT' ? pay.plan.sessions ?? 0 : 0,
            },
          })
          membershipId = created.id
        }
      }
      if (pay.couponId) await tx.coupon.update({ where: { id: pay.couponId }, data: { used: { increment: 1 } } })
      const updated = await tx.payment.update({ where: { id: pay.id }, data: { status: 'CAPTURED', razorpayPaymentId: paymentId, method, capturedAt: now, invoiceNo, membershipId } })
      return { pay: updated, fresh: true }
    })
    if (pay.fresh) {
      this.log.log(`Captured ${orderId} → ${pay.pay.invoiceNo}`)
      await this.afterCapture(pay.pay.memberId, pay.pay.id)
    }
    return pay.pay
  }

  /** Payment receipt + first-payment referral reward. */
  private async afterCapture(memberId: string, paymentId: string) {
    const m = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, include: { user: true } })
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { plan: true } })
    if (m && p) {
      await this.notify.notify(m.userId, { template: 'payment_success', title: 'Payment received', body: `₹${(p.amountPaise / 100).toLocaleString('en-IN')} for ${p.plan?.name ?? 'your plan'}. Invoice ${p.invoiceNo}.`, params: [m.user.name.split(' ')[0], `₹${p.amountPaise / 100}`, p.invoiceNo ?? ''], data: { paymentId } })
    }
    const ref = await this.prisma.referral.findUnique({ where: { refereeId: memberId } })
    if (ref && ref.status === 'PENDING') {
      const active = await this.prisma.membership.findFirst({ where: { memberId: ref.referrerId, status: { in: ['ACTIVE', 'FROZEN'] } }, orderBy: { endsOn: 'desc' } })
      if (active) await this.prisma.membership.update({ where: { id: active.id }, data: { endsOn: new Date(active.endsOn.getTime() + ref.rewardDays * DAY), extendedDays: { increment: ref.rewardDays } } })
      await this.prisma.referral.update({ where: { id: ref.id }, data: { status: 'REWARDED', rewardedAt: new Date() } })
      const r = await this.prisma.memberProfile.findUnique({ where: { id: ref.referrerId } })
      if (r) await this.notify.notify(r.userId, { template: 'referral_reward', title: 'Referral reward', body: `Your friend joined FitCognix — ${ref.rewardDays} days added to your membership.`, params: [String(ref.rewardDays)] })
    }
  }

  async verify(u: AuthUser, dto: VerifyDto) {
    const secret = process.env.RAZORPAY_KEY_SECRET
    if (!secret) throw new BadRequestException('Razorpay is not configured — use /payments/dev/complete in development')
    if (!verifyCheckoutSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature, secret)) throw new UnauthorizedException('Bad signature')
    const pay = await this.prisma.payment.findUnique({ where: { razorpayOrderId: dto.razorpay_order_id } })
    if (!pay || pay.memberId !== u.memberId) throw new ForbiddenException()
    return this.capture(dto.razorpay_order_id, dto.razorpay_payment_id)
  }

  /** Development only: completes a stub order as if Razorpay captured it. */
  async devComplete(u: AuthUser, orderId: string) {
    if (razorpayConfigured() || process.env.NODE_ENV === 'production') throw new ForbiddenException('Test checkout is disabled when Razorpay is configured or in production')
    const pay = await this.prisma.payment.findUnique({ where: { razorpayOrderId: orderId } })
    if (!pay || pay.memberId !== u.memberId) throw new NotFoundException('Order not found')
    return this.capture(orderId, `pay_test_${Date.now().toString(36)}`, 'test')
  }

  async webhook(raw: Buffer | undefined, signature: string | undefined) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!secret || !raw || !signature || !verifyWebhookSignature(raw, signature, secret)) throw new UnauthorizedException('Invalid webhook signature')
    const event = JSON.parse(raw.toString('utf8'))
    const p = event.payload?.payment?.entity
    if ((event.event === 'payment.captured' || event.event === 'order.paid') && p?.order_id) await this.capture(p.order_id, p.id, p.method)
    if (event.event === 'payment.failed' && p?.order_id) await this.prisma.payment.updateMany({ where: { razorpayOrderId: p.order_id, status: 'CREATED' }, data: { status: 'FAILED' } })
    if (event.event === 'refund.processed') {
      const r = event.payload?.refund?.entity
      if (r?.payment_id) await this.prisma.payment.updateMany({ where: { razorpayPaymentId: r.payment_id }, data: { status: 'REFUNDED' } })
    }
    await this.audit.record(undefined, 'payment.webhook', 'Payment', p?.order_id, { event: event.event })
    return { ok: true }
  }

  async offline(u: AuthUser, dto: OfflinePaymentDto) {
    const member = await this.prisma.memberProfile.findUnique({ where: { id: dto.memberId } })
    if (!member || !inBranchScope(u, member.branchId)) throw new NotFoundException('Member not found')
    const q = await this.quote(dto.planId, dto.couponCode, member.branchId)
    const id = `offline_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    await this.prisma.payment.create({
      data: { branchId: member.branchId, memberId: member.id, planId: q.plan.id, amountPaise: q.amountPaise, listPricePaise: q.listPricePaise, discountPaise: q.discountPaise, couponId: q.coupon?.id, taxablePaise: q.taxablePaise, cgstPaise: q.cgstPaise, sgstPaise: q.sgstPaise, igstPaise: q.igstPaise, razorpayOrderId: id },
    })
    const pay = await this.capture(id, dto.reference ? `${dto.method}_${dto.reference}` : `${id}_${dto.method}`, dto.method)
    await this.audit.record(u, 'payment.offline', 'Payment', pay.id, { amount: q.amountPaise, method: dto.method, member: member.memberCode })
    return pay
  }

  async freeze(memberId: string, days: number) {
    const m = await this.prisma.membership.findFirst({ where: { memberId, status: 'ACTIVE' }, include: { plan: true }, orderBy: { endsOn: 'desc' } })
    if (!m) throw new NotFoundException('No active membership')
    const left = m.plan.freezeDays - m.frozenDays
    if (days > left) throw new BadRequestException(left > 0 ? `You can freeze for up to ${left} more days on this plan` : 'This plan has no freeze days left')
    return this.prisma.membership.update({ where: { id: m.id }, data: { status: 'FROZEN', frozenFrom: new Date(), frozenUntil: new Date(Date.now() + days * DAY), frozenDays: { increment: days }, endsOn: new Date(m.endsOn.getTime() + days * DAY) } })
  }

  /** Ends a freeze early and gives back the unused days (endsOn moves back). */
  async resume(memberId: string) {
    const m = await this.prisma.membership.findFirst({ where: { memberId, status: 'FROZEN' }, orderBy: { endsOn: 'desc' } })
    if (!m) throw new NotFoundException('No frozen membership')
    const unused = m.frozenUntil ? Math.max(0, Math.floor((m.frozenUntil.getTime() - Date.now()) / DAY)) : 0
    return this.prisma.membership.update({
      where: { id: m.id },
      data: { status: 'ACTIVE', frozenFrom: null, frozenUntil: null, frozenDays: { decrement: unused }, endsOn: new Date(m.endsOn.getTime() - unused * DAY) },
    })
  }

  /** Daily 00:15 IST: frozen memberships whose freeze has ended become active again. */
  @Cron('0 15 0 * * *', { name: 'unfreeze', timeZone: 'Asia/Kolkata', disabled: process.env.JOBS_ENABLED === 'false' })
  async autoUnfreeze() {
    const r = await this.prisma.membership.updateMany({ where: { status: 'FROZEN', frozenUntil: { lte: new Date() } }, data: { status: 'ACTIVE', frozenFrom: null, frozenUntil: null } })
    return { resumed: r.count }
  }

  async invoice(id: string, u: AuthUser) {
    const p = await this.prisma.payment.findUnique({ where: { id }, include: { branch: true, plan: true, coupon: true, member: { include: { user: true } } } })
    if (!p || p.status === 'CREATED' || !p.invoiceNo) throw new NotFoundException()
    if (u.role === 'MEMBER' && p.memberId !== u.memberId) throw new NotFoundException()
    if (u.role !== 'MEMBER' && !inBranchScope(u, p.branchId)) throw new NotFoundException()
    return {
      id: p.id, invoiceNo: p.invoiceNo, date: p.capturedAt, status: p.status,
      seller: { name: process.env.INVOICE_LEGAL_NAME ?? 'FitCognix Fitness LLP', gstin: p.branch.gstin, address: p.branch.address, branch: p.branch.name },
      buyer: { name: p.member.user.name, phone: p.member.user.phone, email: p.member.user.email, memberCode: p.member.memberCode },
      item: p.plan ? { name: p.plan.name, code: p.plan.code, months: p.plan.months, sessions: p.plan.sessions } : null,
      sac: '999723', placeOfSupply: 'Karnataka (29)',
      listPrice: (p.listPricePaise ?? p.amountPaise) / 100, discount: p.discountPaise / 100, coupon: p.coupon?.code ?? null,
      taxable: p.taxablePaise / 100, cgst: p.cgstPaise / 100, sgst: p.sgstPaise / 100, igst: p.igstPaise / 100, total: p.amountPaise / 100,
      method: p.method, ref: p.razorpayPaymentId,
    }
  }
}

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService, private readonly audit: AuditService) {}

  /** Membership and PT plans (prices in paise, GST-inclusive). */
  @Public() @Get('plans')
  plans(@Query('branch') branch?: string) {
    return this.prisma.plan.findMany({ where: { active: true, OR: [{ branchId: null }, ...(branch ? [{ branchId: branch }] : [])] }, orderBy: [{ kind: 'asc' }, { months: 'asc' }] })
  }

  /** Price breakdown with an optional coupon. */
  @ApiBearerAuth() @Post('payments/quote')
  async quote(@CurrentUser() u: AuthUser, @Body() dto: QuoteDto) {
    const q = await this.payments.quote(dto.planId, dto.couponCode, u.branchId)
    return { ...q, coupon: q.coupon ? { code: q.coupon.code, kind: q.coupon.kind, value: q.coupon.value } : null }
  }

  /** Creates a Razorpay order. stub=true means no Razorpay keys: finish with /payments/dev/complete. */
  @ApiBearerAuth() @Post('payments/order')
  order(@CurrentUser() u: AuthUser, @Body() dto: QuoteDto) {
    return this.payments.createOrder(u, dto)
  }

  /** Verifies the Razorpay Checkout handler response and activates the membership. */
  @ApiBearerAuth() @Post('payments/verify')
  verify(@CurrentUser() u: AuthUser, @Body() dto: VerifyDto) {
    return this.payments.verify(u, dto)
  }

  @ApiBearerAuth() @Post('payments/dev/complete')
  dev(@CurrentUser() u: AuthUser, @Body() dto: DevCompleteDto) {
    return this.payments.devComplete(u, dto.orderId)
  }

  /** Razorpay webhook (payment.captured, order.paid, payment.failed, refund.processed). Source of truth. */
  @Public() @Post('payments/webhook') @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') sig?: string) {
    return this.payments.webhook(req.rawBody, sig)
  }

  @ApiBearerAuth() @Get('payments/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.prisma.payment.findMany({ where: { memberId: requireMember(u), status: { in: ['CAPTURED', 'REFUNDED'] } }, include: { plan: { select: { name: true, code: true } } }, orderBy: { createdAt: 'desc' } })
  }

  /** Staff: payments in branch scope. */
  @ApiBearerAuth() @Permit('reports.read') @Get('payments')
  list(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('from') from?: string, @Query('to') to?: string, @Query('status') status?: string) {
    const where: Prisma.PaymentWhereInput = { ...branchScope(u, branch), ...(status ? { status: status as Prisma.EnumPaymentStatusFilter['equals'] } : {}) }
    if (from || to) where.createdAt = { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) }
    return this.prisma.payment.findMany({ where, include: { plan: { select: { name: true } }, member: { select: { memberCode: true, user: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 1000 })
  }

  /** Front desk: cash / UPI / card at the counter. */
  @ApiBearerAuth() @Permit('payments.offline') @Post('payments/offline')
  offline(@CurrentUser() u: AuthUser, @Body() dto: OfflinePaymentDto) {
    return this.payments.offline(u, dto)
  }

  @ApiBearerAuth() @Permit('payments.refund') @Post('payments/:id/refund')
  async refund(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: RefundDto) {
    const p = await this.prisma.payment.findUnique({ where: { id } })
    if (!p || p.status !== 'CAPTURED' || !p.razorpayPaymentId) throw new NotFoundException('No captured payment')
    const r = p.razorpayOrderId.startsWith('order_') && !p.razorpayOrderId.startsWith('order_test_') && !p.razorpayOrderId.startsWith('order_free_') ? await refundPayment(p.razorpayPaymentId, dto.amountPaise) : { id: 'manual' }
    await this.prisma.payment.update({ where: { id }, data: { status: 'REFUNDED' } })
    await this.audit.record(u, 'payment.refund', 'Payment', id, { amount: dto.amountPaise ?? p.amountPaise, reason: dto.reason, refundId: r.id })
    return { refunded: true, refundId: r.id }
  }

  /** GST invoice as JSON. */
  @ApiBearerAuth() @Get('payments/:id/invoice')
  invoice(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.payments.invoice(id, u)
  }

  /** Printable GST invoice (HTML). */
  @ApiBearerAuth() @ApiProduces('text/html') @Get('payments/:id/invoice.html')
  async invoiceHtml(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    res.type('html').send(invoiceHtml(await this.payments.invoice(id, u)))
  }

  /** GST invoice as a PDF download. */
  @ApiBearerAuth() @ApiProduces('application/pdf') @Get('payments/:id/invoice.pdf')
  async invoicePdf(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const inv = await this.payments.invoice(id, u)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${(inv.invoiceNo ?? 'invoice').replace(/[^\w-]+/g, '-')}.pdf"`)
    res.send(invoicePdf(inv))
  }

  // --- memberships ---
  @ApiBearerAuth() @Get('memberships/mine')
  memberships(@CurrentUser() u: AuthUser) {
    return this.prisma.membership.findMany({ where: { memberId: requireMember(u) }, include: { plan: true }, orderBy: { endsOn: 'desc' } })
  }

  @ApiBearerAuth() @Post('memberships/freeze')
  freeze(@CurrentUser() u: AuthUser, @Body() dto: FreezeDto) {
    return this.payments.freeze(requireMember(u), dto.days)
  }

  @ApiBearerAuth() @Post('memberships/resume')
  resume(@CurrentUser() u: AuthUser) {
    return this.payments.resume(requireMember(u))
  }

  /** Front desk/admin: extend a membership (goodwill, medical, referral) — audited. */
  @ApiBearerAuth() @Permit('memberships.manage') @Post('memberships/:id/extend')
  async extend(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ExtendDto) {
    const m = await this.prisma.membership.findUnique({ where: { id } })
    if (!m || !inBranchScope(u, m.branchId)) throw new NotFoundException()
    const row = await this.prisma.membership.update({ where: { id }, data: { endsOn: new Date(m.endsOn.getTime() + dto.days * DAY), extendedDays: { increment: dto.days }, ...(m.status === 'EXPIRED' && m.endsOn.getTime() + dto.days * DAY > Date.now() ? { status: 'ACTIVE' } : {}) } })
    await this.audit.record(u, 'membership.extend', 'Membership', id, { days: dto.days, reason: dto.reason })
    return row
  }

  @ApiBearerAuth() @Permit('memberships.manage') @Post('memberships/:id/freeze')
  async staffFreeze(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: FreezeDto) {
    const m = await this.prisma.membership.findUnique({ where: { id } })
    if (!m || !inBranchScope(u, m.branchId)) throw new NotFoundException()
    const row = await this.payments.freeze(m.memberId, dto.days)
    await this.audit.record(u, 'membership.freeze', 'Membership', id, { days: dto.days })
    return row
  }

  // --- coupons ---
  @ApiBearerAuth() @Permit('coupons.manage') @Get('coupons')
  coupons(@CurrentUser() u: AuthUser) {
    return this.prisma.coupon.findMany({ where: u.role === 'OWNER' ? {} : { OR: [{ branchId: null }, { branchId: u.branchId }] }, orderBy: { createdAt: 'desc' } })
  }

  @ApiBearerAuth() @Permit('coupons.manage') @Post('coupons')
  async addCoupon(@CurrentUser() u: AuthUser, @Body() dto: CouponDto) {
    if (dto.kind === 'PERCENT' && dto.value > 100) throw new BadRequestException('Percent must be 1–100')
    const row = await this.prisma.coupon.create({ data: { ...dto, code: dto.code.toUpperCase(), validFrom: dto.validFrom ? new Date(dto.validFrom) : null, validTill: dto.validTill ? new Date(dto.validTill) : null } })
    await this.audit.record(u, 'coupon.create', 'Coupon', row.id, { code: row.code })
    return row
  }

  @ApiBearerAuth() @Permit('coupons.manage') @Patch('coupons/:id')
  editCoupon(@Param('id') id: string, @Body() dto: CouponDto) {
    return this.prisma.coupon.update({ where: { id }, data: { ...dto, code: dto.code.toUpperCase(), validFrom: dto.validFrom ? new Date(dto.validFrom) : undefined, validTill: dto.validTill ? new Date(dto.validTill) : undefined } })
  }

  @ApiExcludeEndpoint() @ApiBearerAuth() @Permit('memberships.manage') @Post('memberships/jobs/unfreeze')
  unfreeze() {
    return this.payments.autoUnfreeze()
  }
}

@Module({ controllers: [PaymentsController], providers: [PaymentsService], exports: [PaymentsService] })
export class PaymentsModule {}
