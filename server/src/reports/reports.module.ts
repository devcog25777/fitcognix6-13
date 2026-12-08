import { BadRequestException, Body, Controller, Get, Injectable, Module, Param, Post, Query, Res } from '@nestjs/common'
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import ExcelJS from 'exceljs'
import { IsDateString, IsInt, IsOptional, IsString, Length, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday, isoDay, toCsv } from '../common/util'
import { pdfDocument, tableFromRows } from '../common/pdf'

export class ExpenseDto {
  @IsString() branchId: string
  @IsDateString() month: string
  @IsString() @Length(2, 40) category: string
  @IsInt() @Min(1) amountPaise: number
  @IsOptional() @IsString() @Length(0, 200) note?: string
}

type Scope = ReturnType<typeof branchScope>
const rupees = (p: number) => Math.round(p) / 100
const monthKey = (d: Date) => istToday(d).slice(0, 7)

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async kpis(scope: Scope) {
    const now = new Date()
    const todayStart = new Date(dateOnly(istToday()).getTime() - 5.5 * 3600_000)
    const monthStart = new Date(`${istToday().slice(0, 7)}-01T00:00:00+05:30`)
    const [members, active, frozen, newThisMonth, expiring7, expired30, revenueMonth, checkinsToday, checkins30, dues] = await Promise.all([
      this.prisma.memberProfile.count({ where: scope }),
      this.prisma.membership.count({ where: { ...scope, status: 'ACTIVE', endsOn: { gte: now } } }),
      this.prisma.membership.count({ where: { ...scope, status: 'FROZEN' } }),
      this.prisma.memberProfile.count({ where: { ...scope, onboardedAt: { gte: monthStart } } }),
      this.prisma.membership.count({ where: { ...scope, status: 'ACTIVE', endsOn: { gte: now, lt: new Date(now.getTime() + 7 * DAY) } } }),
      this.prisma.membership.count({ where: { ...scope, endsOn: { gte: new Date(now.getTime() - 30 * DAY), lt: now }, status: { in: ['ACTIVE', 'EXPIRED'] } } }),
      this.prisma.payment.aggregate({ where: { ...scope, status: 'CAPTURED', capturedAt: { gte: monthStart } }, _sum: { amountPaise: true }, _count: true }),
      this.prisma.attendance.count({ where: { ...scope, checkedIn: { gte: todayStart } } }),
      this.prisma.attendance.count({ where: { ...scope, checkedIn: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.payment.aggregate({ where: { ...scope, status: 'CREATED', createdAt: { gte: new Date(now.getTime() - 30 * DAY) } }, _sum: { amountPaise: true }, _count: true }),
    ])
    return {
      members, activeMemberships: active, frozen, newThisMonth, expiringIn7Days: expiring7, expiredLast30Days: expired30,
      revenueThisMonth: rupees(revenueMonth._sum.amountPaise ?? 0), paymentsThisMonth: revenueMonth._count,
      checkinsToday, avgDailyCheckins30: Math.round((checkins30 / 30) * 10) / 10,
      pendingOrders: dues._count, pendingOrderValue: rupees(dues._sum.amountPaise ?? 0),
    }
  }

  async revenue(scope: Scope, months: number) {
    const since = new Date(Date.now() - months * 31 * DAY)
    const [pays, exps] = await Promise.all([
      this.prisma.payment.findMany({ where: { ...scope, status: 'CAPTURED', capturedAt: { gte: since } }, select: { capturedAt: true, amountPaise: true, taxablePaise: true, plan: { select: { kind: true } } } }),
      this.prisma.expense.findMany({ where: { ...scope, month: { gte: since } } }),
    ])
    const out = new Map<string, { month: string; revenue: number; taxable: number; membership: number; pt: number; expenses: number }>()
    const row = (k: string) => out.get(k) ?? out.set(k, { month: k, revenue: 0, taxable: 0, membership: 0, pt: 0, expenses: 0 }).get(k)!
    for (const p of pays) {
      const r = row(monthKey(p.capturedAt!))
      r.revenue += p.amountPaise
      r.taxable += p.taxablePaise
      if (p.plan?.kind === 'PT') r.pt += p.amountPaise
      else r.membership += p.amountPaise
    }
    for (const e of exps) row(isoDay(e.month).slice(0, 7)).expenses += e.amountPaise
    return [...out.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({
      month: r.month, revenue: rupees(r.revenue), taxable: rupees(r.taxable), membership: rupees(r.membership), pt: rupees(r.pt), expenses: rupees(r.expenses), profit: rupees(r.taxable - r.expenses),
    }))
  }

  async expiring(scope: Scope, days: number) {
    const now = new Date()
    const rows = await this.prisma.membership.findMany({
      where: { ...scope, status: { in: ['ACTIVE', 'FROZEN'] }, endsOn: { gte: now, lt: new Date(now.getTime() + days * DAY) } },
      include: { plan: { select: { name: true } }, member: { select: { id: true, memberCode: true, user: { select: { name: true, phone: true } } } } },
      orderBy: { endsOn: 'asc' },
    })
    return rows.map((m) => ({ memberId: m.member.id, memberCode: m.member.memberCode, name: m.member.user.name, phone: m.member.user.phone, plan: m.plan.name, endsOn: isoDay(m.endsOn), daysLeft: Math.ceil((m.endsOn.getTime() - now.getTime()) / DAY), status: m.status }))
  }

  async inactive(scope: Scope, days: number) {
    const cutoff = new Date(Date.now() - days * DAY)
    const rows = await this.prisma.memberProfile.findMany({
      where: { ...scope, memberships: { some: { status: 'ACTIVE', endsOn: { gte: new Date() } } }, attendance: { none: { checkedIn: { gte: cutoff } } } },
      include: { user: { select: { name: true, phone: true } }, attendance: { orderBy: { checkedIn: 'desc' }, take: 1 }, trainer: { select: { user: { select: { name: true } } } } },
    })
    return rows.map((m) => ({ memberId: m.id, memberCode: m.memberCode, name: m.user.name, phone: m.user.phone, trainer: m.trainer?.user.name ?? null, lastVisit: m.attendance[0] ? isoDay(m.attendance[0].checkedIn) : null }))
      .sort((a, b) => (a.lastVisit ?? '').localeCompare(b.lastVisit ?? ''))
  }

  async trainers(scope: Scope) {
    const since = new Date(Date.now() - 30 * DAY)
    const trainers = await this.prisma.trainerProfile.findMany({ where: scope, include: { user: { select: { name: true } }, members: { select: { id: true, memberships: { where: { status: 'ACTIVE' }, select: { id: true }, take: 1 } } } } })
    return Promise.all(trainers.map(async (t) => {
      const ids = t.members.map((m) => m.id)
      const [sessions, reviews, pending, classes, visits] = await Promise.all([
        this.prisma.trainerSession.count({ where: { trainerId: t.id, date: { gte: since } } }),
        this.prisma.aiPlan.count({ where: { reviewerId: t.id, reviewedAt: { gte: since } } }),
        this.prisma.aiPlan.count({ where: { memberId: { in: ids }, review: 'PENDING' } }),
        this.prisma.classSession.findMany({ where: { trainerId: t.id, startsAt: { gte: since, lt: new Date() }, cancelled: false }, select: { capacity: true, _count: { select: { bookings: { where: { status: { in: ['BOOKED', 'ATTENDED'] } } } } } } }),
        this.prisma.attendance.count({ where: { memberId: { in: ids }, checkedIn: { gte: since } } }),
      ])
      const cap = classes.reduce((a, c) => a + c.capacity, 0)
      const filled = classes.reduce((a, c) => a + c._count.bookings, 0)
      return {
        trainerId: t.id, name: t.user.name, speciality: t.speciality, rating: t.rating, members: ids.length, activeMembers: t.members.filter((m) => m.memberships.length).length,
        ptSessions30: sessions, plansReviewed30: reviews, plansPending: pending, classes30: classes.length, classFillPct: cap ? Math.round((filled / cap) * 100) : null,
        memberVisits30: visits, visitsPerMember: ids.length ? Math.round((visits / ids.length) * 10) / 10 : 0,
      }
    }))
  }

  async occupancy(scope: Scope, days: number) {
    const since = new Date(Date.now() - days * DAY)
    const rows = await this.prisma.classSession.findMany({
      where: { ...scope, startsAt: { gte: since, lt: new Date() }, cancelled: false },
      select: { type: true, title: true, capacity: true, startsAt: true, _count: { select: { bookings: { where: { status: { in: ['BOOKED', 'ATTENDED'] } } } } } },
    })
    const by = new Map<string, { type: string; sessions: number; capacity: number; booked: number }>()
    for (const r of rows) {
      const x = by.get(r.type) ?? { type: r.type, sessions: 0, capacity: 0, booked: 0 }
      x.sessions++
      x.capacity += r.capacity
      x.booked += r._count.bookings
      by.set(r.type, x)
    }
    const hours = new Array(24).fill(0)
    const att = await this.prisma.attendance.findMany({ where: { ...scope, checkedIn: { gte: since } }, select: { checkedIn: true } })
    for (const a of att) hours[Number(new Date(a.checkedIn.getTime() + 5.5 * 3600_000).toISOString().slice(11, 13))]++
    return { byType: [...by.values()].map((x) => ({ ...x, fillPct: x.capacity ? Math.round((x.booked / x.capacity) * 100) : 0 })).sort((a, b) => b.fillPct - a.fillPct), peakHoursIST: hours.map((n, h) => ({ hour: h, checkins: n })) }
  }

  /** Share of members whose membership lapsed in a month who renewed within 30 days. */
  async retention(scope: Scope, months: number) {
    const since = new Date(Date.now() - months * 31 * DAY)
    const ended = await this.prisma.membership.findMany({ where: { ...scope, endsOn: { gte: since, lt: new Date() }, plan: { kind: 'MEMBERSHIP' } }, select: { memberId: true, endsOn: true } })
    const out = new Map<string, { month: string; due: number; renewed: number }>()
    for (const m of ended) {
      const k = monthKey(m.endsOn)
      const r = out.get(k) ?? { month: k, due: 0, renewed: 0 }
      r.due++
      const again = await this.prisma.membership.count({ where: { memberId: m.memberId, startsOn: { gte: new Date(m.endsOn.getTime() - 15 * DAY), lte: new Date(m.endsOn.getTime() + 30 * DAY) }, plan: { kind: 'MEMBERSHIP' } } })
      if (again) r.renewed++
      out.set(k, r)
    }
    return [...out.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({ ...r, ratePct: r.due ? Math.round((r.renewed / r.due) * 100) : null }))
  }

  async dataset(kind: string, scope: Scope): Promise<Record<string, unknown>[]> {
    switch (kind) {
      case 'members': {
        const rows = await this.prisma.memberProfile.findMany({ where: scope, include: { user: true, memberships: { orderBy: { endsOn: 'desc' }, take: 1, include: { plan: true } }, attendance: { orderBy: { checkedIn: 'desc' }, take: 1 }, trainer: { include: { user: true } } } })
        return rows.map((m) => ({
          memberCode: m.memberCode, name: m.user.name, phone: m.user.phone ?? '', email: m.user.email ?? '', gender: m.gender, goal: m.goal, diet: m.diet,
          plan: m.memberships[0]?.plan.name ?? '', status: m.memberships[0]?.status ?? 'NONE', endsOn: m.memberships[0] ? isoDay(m.memberships[0].endsOn) : '',
          trainer: m.trainer?.user.name ?? '', lastVisit: m.attendance[0] ? isoDay(m.attendance[0].checkedIn) : '', doctorFlag: m.doctorFlag ? 'yes' : '', joined: m.onboardedAt ? isoDay(m.onboardedAt) : '',
        }))
      }
      case 'payments': {
        const rows = await this.prisma.payment.findMany({ where: { ...scope, status: { in: ['CAPTURED', 'REFUNDED'] } }, include: { plan: true, member: { include: { user: true } }, coupon: true }, orderBy: { capturedAt: 'desc' } })
        return rows.map((p) => ({
          invoiceNo: p.invoiceNo, date: p.capturedAt ? isoDay(p.capturedAt) : '', memberCode: p.member.memberCode, name: p.member.user.name, plan: p.plan?.name ?? '',
          listPrice: rupees(p.listPricePaise ?? p.amountPaise), discount: rupees(p.discountPaise), coupon: p.coupon?.code ?? '', taxable: rupees(p.taxablePaise),
          cgst: rupees(p.cgstPaise), sgst: rupees(p.sgstPaise), igst: rupees(p.igstPaise), total: rupees(p.amountPaise), method: p.method ?? '', status: p.status, ref: p.razorpayPaymentId ?? '',
        }))
      }
      case 'attendance': {
        const rows = await this.prisma.attendance.findMany({ where: { ...scope, checkedIn: { gte: new Date(Date.now() - 90 * DAY) } }, include: { member: { include: { user: true } }, branch: true }, orderBy: { checkedIn: 'desc' } })
        return rows.map((a) => ({ date: istToday(a.checkedIn), timeIST: new Date(a.checkedIn.getTime() + 5.5 * 3600_000).toISOString().slice(11, 16), memberCode: a.member.memberCode, name: a.member.user.name, branch: a.branch.name, source: a.source }))
      }
      case 'expiring': return this.expiring(scope, 30)
      case 'inactive': return this.inactive(scope, 14)
      case 'trainers': return this.trainers(scope)
      case 'revenue': return this.revenue(scope, 12)
      default: throw new BadRequestException('Unknown report')
    }
  }
}

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly svc: ReportsService, private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Permit('reports.read') @Get('kpis')
  kpis(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    return this.svc.kpis(branchScope(u, branch))
  }

  /** Revenue vs expenses by month (₹). */
  @Permit('reports.read') @Get('revenue')
  revenue(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('months') months = '12') {
    return this.svc.revenue(branchScope(u, branch), Math.min(36, Number(months) || 12))
  }

  @Permit('reports.read') @Get('expiring')
  expiring(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('days') days = '14') {
    return this.svc.expiring(branchScope(u, branch), Math.min(90, Number(days) || 14))
  }

  @Permit('reports.read') @Get('inactive')
  inactive(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('days') days = '14') {
    return this.svc.inactive(branchScope(u, branch), Math.min(180, Number(days) || 14))
  }

  @Permit('reports.read') @Get('trainers')
  trainers(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    return this.svc.trainers(branchScope(u, branch))
  }

  /** Class fill by type and peak check-in hours (IST). */
  @Permit('reports.read') @Get('occupancy')
  occupancy(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('days') days = '30') {
    return this.svc.occupancy(branchScope(u, branch), Math.min(180, Number(days) || 30))
  }

  @Permit('reports.read') @Get('retention')
  retention(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('months') months = '6') {
    return this.svc.retention(branchScope(u, branch), Math.min(24, Number(months) || 6))
  }

  @Permit('reports.read') @Post('expenses')
  async expense(@CurrentUser() u: AuthUser, @Body() dto: ExpenseDto) {
    if (!inBranchScope(u, dto.branchId)) throw new BadRequestException('Branch not in your scope')
    const row = await this.prisma.expense.create({ data: { ...dto, month: dateOnly(`${dto.month.slice(0, 7)}-01`) } })
    await this.audit.record(u, 'expense.create', 'Expense', row.id, { amountPaise: dto.amountPaise, category: dto.category })
    return row
  }

  /** Download a report: kind = members | payments | attendance | expiring | inactive | trainers | revenue; format = csv | xlsx | pdf. Audited. */
  @Permit('reports.export') @ApiProduces('text/csv', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Get('export/:kind')
  async export(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Res() res: Response, @Query('format') format = 'csv', @Query('branch') branch?: string) {
    const rows = await this.svc.dataset(kind, branchScope(u, branch))
    await this.audit.record(u, 'report.export', 'Report', kind, { format, rows: rows.length, branch: branch ?? 'scope' })
    const name = `fitcognix-${kind}-${istToday()}`
    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`)
      res.send(pdfDocument({ title: `${kind[0].toUpperCase()}${kind.slice(1)} report`, subtitle: `Generated ${istToday()} - ${rows.length} rows`, meta: [`Branch: ${branch ?? (u.role === 'OWNER' ? 'all' : 'your branch')}`], tables: [tableFromRows(rows)] }))
      return
    }
    if (format === 'xlsx') {
      const wb = new ExcelJS.Workbook()
      wb.creator = 'FitCognix'
      const ws = wb.addWorksheet(kind)
      const cols = Object.keys(rows[0] ?? { empty: '' })
      ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(10, Math.min(40, c.length + 4)) }))
      rows.forEach((r) => ws.addRow(r))
      ws.getRow(1).font = { bold: true }
      ws.views = [{ state: 'frozen', ySplit: 1 }]
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`)
      res.send(Buffer.from(await wb.xlsx.writeBuffer()))
      return
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`)
    res.send('\uFEFF' + toCsv(rows))
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
