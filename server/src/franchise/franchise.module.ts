import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, Param, Patch, Post, Put, Query, Res } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import ExcelJS from 'exceljs'
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator'
import type { BranchModel, Prisma, StaffAttendanceStatus, TransferStatus } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, Roles, type AuthUser } from '../common/auth.decorators'
import { can } from '../common/permissions'
import { DAY, dateOnly, istToday, isoDay, toCsv } from '../common/util'
import { pdfDocument, tableFromRows } from '../common/pdf'
import {
  branchPnl, gstinValid, onboardingProgress, ONBOARDING_STEPS, payslip, scoreBranches, transferQuote,
  type AttendanceMark, type BranchFact, type OnboardingStep,
} from './engine'

/* ───────────────────────── DTOs ───────────────────────── */

export class ApplicationDto {
  @IsString() @Matches(/^[A-Z0-9]{2,6}$/) code: string
  @IsString() @Length(2, 60) name: string
  @IsString() @Length(2, 60) city: string
  @IsString() @Length(5, 200) address: string
  @IsString() @Length(2, 80) partnerName: string
  @Matches(/^\+91[6-9]\d{9}$/) partnerPhone: string
  @IsString() gstin: string
  @IsOptional() @IsIn(['COMPANY', 'FRANCHISE']) model?: BranchModel
  @IsOptional() @IsNumber() @Min(0) @Max(25) royaltyPct?: number
}
export class StepDto {
  @IsIn(ONBOARDING_STEPS.filter((s) => s !== 'golive')) step: OnboardingStep
  @IsBoolean() done: boolean
}
export class GoLiveDto {
  @IsOptional() @IsNumber() @Min(0.5) @Max(2) priceFactor?: number
}
export class MarkDto {
  @IsString() userId: string
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string
  @IsIn(['PRESENT', 'ABSENT', 'LEAVE', 'HALF_DAY', 'WEEK_OFF']) status: StaffAttendanceStatus
  @IsOptional() @IsString() @Length(0, 200) note?: string
}
export class ContractDto {
  @IsString() @Length(2, 60) designation: string
  @IsInt() @Min(0) basicPaise: number
  @IsOptional() @IsInt() @Min(0) allowancesPaise?: number
  @IsOptional() @IsInt() @Min(0) ptRatePaise?: number
  @IsOptional() @IsBoolean() pfEnrolled?: boolean
  @IsOptional() @IsBoolean() active?: boolean
}
export class RunDto {
  @IsString() branchId: string
  @Matches(/^\d{4}-\d{2}$/) month: string
}
export class TransferDto {
  /** Staff only; members transfer themselves */
  @IsOptional() @IsString() memberId?: string
  @IsString() toBranchId: string
  @IsOptional() @IsString() @Length(0, 200) reason?: string
  @IsOptional() @IsBoolean() keepAllDays?: boolean
}
export class DecideDto {
  @IsBoolean() approve: boolean
  @IsOptional() @IsString() @Length(0, 200) note?: string
}

/* ───────────────────────── helpers ───────────────────────── */

const MARK: Record<StaffAttendanceStatus, AttendanceMark> = { PRESENT: 'P', ABSENT: 'A', LEAVE: 'L', HALF_DAY: 'H', WEEK_OFF: 'O' }
const TRANSFER_FEE_PAISE = Number(process.env.TRANSFER_FEE_PAISE ?? 50000)
const rs = (paise: number) => paise / 100
const ps = (rupees: number) => Math.round(rupees * 100)
const monthStart = (m: string) => dateOnly(`${m}-01`)
const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 1)) }
const monthKeys = (n: number, from = istToday().slice(0, 7)) => {
  const [y, m] = from.split('-').map(Number)
  return Array.from({ length: n }, (_, k) => { const d = new Date(Date.UTC(y, m - 1 - k, 1)); return d.toISOString().slice(0, 7) }).reverse()
}
const daysIn = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate() }

/** Marks for every day of a month. Unmarked Sundays are weekly offs; any other unmarked day is loss of pay. */
export function monthMarks(month: string, rows: { date: Date; status: StaffAttendanceStatus }[]): AttendanceMark[] {
  const byDay = new Map(rows.map((r) => [isoDay(r.date), MARK[r.status]]))
  return Array.from({ length: daysIn(month) }, (_, d) => {
    const day = `${month}-${String(d + 1).padStart(2, '0')}`
    return byDay.get(day) ?? (new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? 'O' : 'A')
  })
}

/** A transfer can be acted on by the owner or staff of the destination branch. */
export const canDecide = (u: AuthUser, toBranchId: string) => can(u.role, 'transfers.decide') && inBranchScope(u, toBranchId)

/* ───────────────────────── service ───────────────────────── */

@Injectable()
export class FranchiseService {
  private readonly log = new Logger('Franchise')
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // --- payroll ---
  async computePayslips(branchId: string, month: string) {
    const contracts = await this.prisma.staffContract.findMany({ where: { branchId, active: true, startsOn: { lt: monthEnd(month) } }, include: { user: { select: { id: true, name: true, role: true, trainer: { select: { id: true } } } } } })
    return Promise.all(contracts.map(async (c) => {
      const [rows, pt] = await Promise.all([
        this.prisma.staffAttendance.findMany({ where: { userId: c.userId, date: { gte: monthStart(month), lt: monthEnd(month) } }, select: { date: true, status: true } }),
        c.user.trainer ? this.prisma.trainerSession.count({ where: { trainerId: c.user.trainer.id, kind: 'PT', date: { gte: monthStart(month), lt: monthEnd(month) } } }) : Promise.resolve(0),
      ])
      const p = payslip({ terms: { basic: rs(c.basicPaise), allowances: rs(c.allowancesPaise), ptRate: rs(c.ptRatePaise), pf: c.pfEnrolled }, marks: monthMarks(month, rows), ptSessions: pt })
      return { userId: c.userId, name: c.user.name, designation: c.designation, ptSessions: pt, ...p }
    }))
  }

  /** Employer cost for a month: the payroll run when there is one, otherwise an estimate at full attendance. */
  async payrollCost(branchId: string, month: string) {
    const run = await this.prisma.payrollRun.findUnique({ where: { branchId_month: { branchId, month: monthStart(month) } } })
    if (run) return { paise: run.employerPaise, estimated: false }
    const contracts = await this.prisma.staffContract.findMany({ where: { branchId, active: true } })
    const full = monthMarks(month, []).map((m) => (m === 'O' ? 'O' : 'P') as AttendanceMark)
    const paise = contracts.reduce((a, c) => a + ps(payslip({ terms: { basic: rs(c.basicPaise), allowances: rs(c.allowancesPaise), ptRate: 0, pf: c.pfEnrolled }, marks: full, ptSessions: 0 }).employerCost), 0)
    return { paise, estimated: true }
  }

  // --- P&L ---
  async pnl(branchId: string, month: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } })
    if (!branch) throw new NotFoundException('Branch not found')
    const [pays, exps, payroll] = await Promise.all([
      this.prisma.payment.findMany({ where: { branchId, status: 'CAPTURED', capturedAt: { gte: new Date(monthStart(month).getTime() - 5.5 * 3600_000), lt: new Date(monthEnd(month).getTime() - 5.5 * 3600_000) } }, select: { amountPaise: true, plan: { select: { kind: true } } } }),
      this.prisma.expense.findMany({ where: { branchId, month: monthStart(month) } }),
      this.payrollCost(branchId, month),
    ])
    const membership = rs(pays.filter((p) => p.plan?.kind !== 'PT').reduce((a, p) => a + p.amountPaise, 0))
    const pt = rs(pays.filter((p) => p.plan?.kind === 'PT').reduce((a, p) => a + p.amountPaise, 0))
    const expenses: Record<string, number> = {}
    for (const e of exps) expenses[e.category] = (expenses[e.category] ?? 0) + rs(e.amountPaise)
    const result = branchPnl({ membership, pt, other: 0, expenses, payroll: rs(payroll.paise), model: branch.model === 'FRANCHISE' ? 'franchise' : 'company', royaltyPct: branch.royaltyPct })
    return { branchId, branch: branch.name, month, model: branch.model, royaltyPct: branch.royaltyPct, payrollEstimated: payroll.estimated, ...result }
  }

  // --- analytics warehouse ---
  /** Rebuilds BranchMonthlyFact rows for every live branch over the last `months` months. */
  async rebuildFacts(months = 3) {
    const branches = await this.prisma.branch.findMany({ where: { status: 'LIVE' }, select: { id: true } })
    let rows = 0
    for (const b of branches) {
      for (const m of monthKeys(months)) {
        const start = monthStart(m)
        const end = monthEnd(m)
        const [pnl, members, active, fresh, checkins, tin, tout] = await Promise.all([
          this.pnl(b.id, m),
          this.prisma.memberProfile.count({ where: { branchId: b.id, onboardedAt: { lt: end } } }),
          this.prisma.membership.count({ where: { branchId: b.id, startsOn: { lt: end }, endsOn: { gte: new Date(Math.min(end.getTime(), Date.now()) - DAY) }, status: { in: ['ACTIVE', 'FROZEN', 'EXPIRED'] } } }),
          this.prisma.memberProfile.count({ where: { branchId: b.id, onboardedAt: { gte: start, lt: end } } }),
          this.prisma.attendance.count({ where: { branchId: b.id, checkedIn: { gte: start, lt: end } } }),
          this.prisma.memberTransfer.count({ where: { toBranchId: b.id, status: 'COMPLETED', decidedAt: { gte: start, lt: end } } }),
          this.prisma.memberTransfer.count({ where: { fromBranchId: b.id, status: 'COMPLETED', decidedAt: { gte: start, lt: end } } }),
        ])
        const data = {
          collectionsPaise: ps(pnl.collections), netRevenuePaise: ps(pnl.netRevenue), expensesPaise: ps(pnl.opex), payrollPaise: ps(pnl.payroll), royaltyPaise: ps(pnl.royalty), ebitdaPaise: ps(pnl.ebitda),
          members, activeMembers: active, newMembers: fresh, checkins, transfersIn: tin, transfersOut: tout, refreshedAt: new Date(),
        }
        await this.prisma.branchMonthlyFact.upsert({ where: { branchId_month: { branchId: b.id, month: start } }, create: { branchId: b.id, month: start, ...data }, update: data })
        rows++
      }
    }
    return { branches: branches.length, rows }
  }

  /** Nightly 02:30 IST: refresh this month and the two before it. */
  @Cron('0 30 2 * * *', { name: 'branch-facts', timeZone: 'Asia/Kolkata', disabled: process.env.JOBS_ENABLED === 'false' })
  async nightly() {
    try {
      const r = await this.rebuildFacts(3)
      this.log.log(`branch facts rebuilt: ${r.rows} rows`)
    } catch (e) {
      this.log.warn(`branch facts: ${(e as Error).message}`)
    }
  }

  // --- transfers ---
  async quote(memberId: string, toBranchId: string, keepAllDays = false) {
    const member = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, include: { memberships: { where: { status: { in: ['ACTIVE', 'FROZEN'] } }, orderBy: { endsOn: 'desc' }, take: 1, include: { plan: true } } } })
    if (!member) throw new NotFoundException('Member not found')
    const [from, to] = await Promise.all([
      this.prisma.branch.findUnique({ where: { id: member.branchId } }),
      this.prisma.branch.findUnique({ where: { id: toBranchId } }),
    ])
    if (!to || to.status !== 'LIVE' || !to.active) throw new BadRequestException('Destination branch is not open')
    const ms = member.memberships[0]
    const daysLeft = ms ? Math.max(0, Math.ceil((ms.endsOn.getTime() - dateOnly(istToday()).getTime()) / DAY)) : 0
    const monthly = ms ? rs(ms.plan.pricePaise) / Math.max(1, ms.plan.months) : 0
    const q = transferQuote({
      daysLeft, fromMonthly: monthly * (from?.priceFactor ?? 1), toMonthly: monthly * to.priceFactor, frozen: ms?.status === 'FROZEN', dues: 0,
      sameBranch: member.branchId === toBranchId, fee: rs(TRANSFER_FEE_PAISE), annual: (ms?.plan.months ?? 0) >= 12,
    })
    return { ...q, memberId, membershipId: ms?.id ?? null, fromBranchId: member.branchId, toBranchId, daysLeft, keepAllDays: keepAllDays && q.topUp > 0, newEndsOn: ms ? isoDay(new Date(dateOnly(istToday()).getTime() + (keepAllDays && q.topUp > 0 ? daysLeft : q.daysCarried) * DAY)) : null }
  }
}

/* ───────────────────────── controllers ───────────────────────── */

@ApiTags('franchise onboarding')
@ApiBearerAuth()
@Controller('franchise/applications')
export class OnboardingController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Permit('franchise.onboard') @Get()
  async list() {
    const rows = await this.prisma.franchiseApplication.findMany({ orderBy: { createdAt: 'desc' } })
    return rows.map((a) => ({ ...a, progress: onboardingProgress(Object.fromEntries(Object.entries((a.steps ?? {}) as Record<string, string>).map(([k, v]) => [k, !!v]))) }))
  }

  @Permit('franchise.onboard') @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: ApplicationDto) {
    const gstin = dto.gstin.toUpperCase()
    if (!gstinValid(gstin)) throw new BadRequestException('GSTIN format or checksum is wrong')
    if (await this.prisma.branch.findUnique({ where: { code: dto.code } })) throw new ConflictException('Branch code already in use')
    const a = await this.prisma.franchiseApplication.create({ data: { ...dto, gstin, model: dto.model ?? 'FRANCHISE', royaltyPct: dto.model === 'COMPANY' ? 0 : dto.royaltyPct ?? 8, steps: { loi: istToday() }, createdById: u.sub } })
    await this.audit.record(u, 'franchise.apply', 'FranchiseApplication', a.id, { code: a.code, city: a.city })
    return a
  }

  @Permit('franchise.onboard') @Patch(':id/steps')
  async step(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: StepDto) {
    const a = await this.prisma.franchiseApplication.findUnique({ where: { id } })
    if (!a) throw new NotFoundException()
    if (a.branchId) throw new BadRequestException('Already live')
    const steps = { ...((a.steps ?? {}) as Record<string, string>) }
    if (dto.done) steps[dto.step] = istToday()
    else delete steps[dto.step]
    const row = await this.prisma.franchiseApplication.update({ where: { id }, data: { steps } })
    await this.audit.record(u, 'franchise.step', 'FranchiseApplication', id, { step: dto.step, done: dto.done })
    return row
  }

  /** Creates the Branch once every step before go-live is ticked. */
  @Permit('franchise.onboard') @Post(':id/go-live')
  async goLive(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: GoLiveDto) {
    const a = await this.prisma.franchiseApplication.findUnique({ where: { id } })
    if (!a) throw new NotFoundException()
    if (a.branchId) throw new BadRequestException('Already live')
    const steps = (a.steps ?? {}) as Record<string, string>
    const p = onboardingProgress(Object.fromEntries(Object.keys(steps).map((k) => [k, true])))
    if (!p.readyToLaunch) throw new BadRequestException(`Finish onboarding first (next: ${p.next})`)
    const branch = await this.prisma.$transaction(async (tx) => {
      const b = await tx.branch.create({ data: { code: a.code, name: a.name, city: a.city, address: a.address, gstin: a.gstin, model: a.model, royaltyPct: a.royaltyPct, partnerName: a.partnerName, openedOn: dateOnly(istToday()), status: 'LIVE', priceFactor: dto.priceFactor ?? 1 } })
      await tx.franchiseApplication.update({ where: { id }, data: { branchId: b.id, liveAt: new Date(), steps: { ...steps, golive: istToday() } } })
      return b
    })
    await this.audit.record(u, 'franchise.golive', 'Branch', branch.id, { code: branch.code, model: branch.model })
    return branch
  }
}

@ApiTags('staff & payroll')
@ApiBearerAuth()
@Controller()
export class PayrollController {
  constructor(private readonly prisma: PrismaService, private readonly svc: FranchiseService, private readonly audit: AuditService) {}

  /** Roll call for a day: every staff member in scope with their mark. */
  @Permit('staff.attendance') @Get('staff/attendance')
  async roll(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('date') date?: string) {
    const day = dateOnly(date ?? istToday())
    const staff = await this.prisma.user.findMany({ where: { role: { not: 'MEMBER' }, active: true, ...branchScope(u, branch) }, select: { id: true, name: true, role: true, branchId: true, staffAttendance: { where: { date: day } } }, orderBy: { name: 'asc' } })
    return staff.map((s) => ({ userId: s.id, name: s.name, role: s.role, branchId: s.branchId, status: s.staffAttendance[0]?.status ?? null, checkIn: s.staffAttendance[0]?.checkIn ?? null, checkOut: s.staffAttendance[0]?.checkOut ?? null }))
  }

  @Permit('staff.attendance') @Post('staff/attendance')
  async mark(@CurrentUser() u: AuthUser, @Body() dto: MarkDto) {
    const staff = await this.prisma.user.findUnique({ where: { id: dto.userId } })
    if (!staff || staff.role === 'MEMBER') throw new NotFoundException('Staff member not found')
    if (!inBranchScope(u, staff.branchId)) throw new ForbiddenException('Staff member is not in your branch')
    const date = dateOnly(dto.date)
    if (date.getTime() > dateOnly(istToday()).getTime()) throw new BadRequestException('Cannot mark a future day')
    const row = await this.prisma.staffAttendance.upsert({
      where: { userId_date: { userId: staff.id, date } },
      create: { userId: staff.id, branchId: staff.branchId, date, status: dto.status, note: dto.note, markedById: u.sub },
      update: { status: dto.status, note: dto.note, markedById: u.sub },
    })
    await this.audit.record(u, 'staff.attendance', 'StaffAttendance', row.id, { userId: staff.id, date: dto.date, status: dto.status })
    return row
  }

  /** Staff clock in (first call) and out (second call) for today at their branch. */
  @Roles('TRAINER', 'FRONT_DESK') @Post('staff/attendance/me')
  async self(@CurrentUser() u: AuthUser) {
    const date = dateOnly(istToday())
    const cur = await this.prisma.staffAttendance.findUnique({ where: { userId_date: { userId: u.sub, date } } })
    if (!cur) return this.prisma.staffAttendance.create({ data: { userId: u.sub, branchId: u.branchId, date, status: 'PRESENT', checkIn: new Date(), markedById: u.sub } })
    return this.prisma.staffAttendance.update({ where: { id: cur.id }, data: { checkOut: new Date(), ...(cur.status === 'ABSENT' ? { status: 'PRESENT' as const } : {}) } })
  }

  @Permit('payroll.manage') @Put('staff/:userId/contract')
  async contract(@CurrentUser() u: AuthUser, @Param('userId') userId: string, @Body() dto: ContractDto) {
    const staff = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!staff || staff.role === 'MEMBER') throw new NotFoundException('Staff member not found')
    if (!inBranchScope(u, staff.branchId)) throw new ForbiddenException('Staff member is not in your branch')
    const data = { designation: dto.designation, basicPaise: dto.basicPaise, allowancesPaise: dto.allowancesPaise ?? 0, ptRatePaise: dto.ptRatePaise ?? 0, pfEnrolled: dto.pfEnrolled ?? true, active: dto.active ?? true, branchId: staff.branchId }
    const row = await this.prisma.staffContract.upsert({ where: { userId }, create: { userId, startsOn: dateOnly(istToday()), ...data }, update: data })
    await this.audit.record(u, 'staff.contract', 'StaffContract', row.id, { userId, basicPaise: dto.basicPaise })
    return row
  }

  /** Computes (or recomputes) a draft payroll run for a branch and month. */
  @Permit('payroll.manage') @Post('payroll/runs')
  async run(@CurrentUser() u: AuthUser, @Body() dto: RunDto) {
    if (!inBranchScope(u, dto.branchId)) throw new ForbiddenException('Branch not in your scope')
    if (dto.month >= istToday().slice(0, 7)) throw new BadRequestException('Run payroll after the month has ended')
    const existing = await this.prisma.payrollRun.findUnique({ where: { branchId_month: { branchId: dto.branchId, month: monthStart(dto.month) } } })
    if (existing && existing.status !== 'DRAFT') throw new ConflictException(`Payroll for ${dto.month} is already ${existing.status.toLowerCase()}`)
    const slips = await this.svc.computePayslips(dto.branchId, dto.month)
    const sum = (k: 'gross' | 'net' | 'employerCost') => slips.reduce((a, s) => a + ps(s[k]), 0)
    const run = await this.prisma.$transaction(async (tx) => {
      const r = existing
        ? await tx.payrollRun.update({ where: { id: existing.id }, data: { grossPaise: sum('gross'), netPaise: sum('net'), employerPaise: sum('employerCost'), createdById: u.sub } })
        : await tx.payrollRun.create({ data: { branchId: dto.branchId, month: monthStart(dto.month), grossPaise: sum('gross'), netPaise: sum('net'), employerPaise: sum('employerCost'), createdById: u.sub } })
      await tx.payslip.deleteMany({ where: { runId: r.id } })
      if (slips.length) {
        await tx.payslip.createMany({ data: slips.map((s) => ({
          runId: r.id, userId: s.userId, payableDays: s.payableDays, lopDays: s.lopDays, ptSessions: s.ptSessions, grossPaise: ps(s.gross), pfPaise: ps(s.pf), esiPaise: ps(s.esi), ptaxPaise: ps(s.professionalTax), netPaise: ps(s.net), employerPaise: ps(s.employerCost),
        })) })
      }
      return r
    })
    await this.audit.record(u, 'payroll.compute', 'PayrollRun', run.id, { branchId: dto.branchId, month: dto.month, staff: slips.length })
    return { ...run, payslips: slips }
  }

  @Permit('payroll.read') @Get('payroll/runs')
  runs(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    return this.prisma.payrollRun.findMany({ where: branchScope(u, branch), orderBy: [{ month: 'desc' }], take: 60 })
  }

  @Permit('payroll.read') @Get('payroll/runs/:id')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const r = await this.prisma.payrollRun.findUnique({ where: { id }, include: { branch: { select: { name: true } }, payslips: { include: { user: { select: { name: true, role: true } } } } } })
    if (!r || !inBranchScope(u, r.branchId)) throw new NotFoundException()
    return r
  }

  @Permit('payroll.manage') @Post('payroll/runs/:id/approve')
  approve(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.transition(u, id, 'DRAFT', 'APPROVED')
  }

  @Permit('payroll.manage') @Post('payroll/runs/:id/paid')
  paid(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.transition(u, id, 'APPROVED', 'PAID')
  }

  private async transition(u: AuthUser, id: string, from: 'DRAFT' | 'APPROVED', to: 'APPROVED' | 'PAID') {
    const r = await this.prisma.payrollRun.findUnique({ where: { id } })
    if (!r || !inBranchScope(u, r.branchId)) throw new NotFoundException()
    if (r.status !== from) throw new ConflictException(`Run is ${r.status.toLowerCase()}, expected ${from.toLowerCase()}`)
    const row = await this.prisma.payrollRun.update({ where: { id }, data: to === 'APPROVED' ? { status: to, approvedById: u.sub, approvedAt: new Date() } : { status: to, paidAt: new Date() } })
    await this.audit.record(u, `payroll.${to.toLowerCase()}`, 'PayrollRun', id, { branchId: r.branchId })
    return row
  }

  /** Payroll register: csv | xlsx | pdf. Audited. */
  @Permit('payroll.read') @ApiProduces('text/csv', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Get('payroll/runs/:id/export')
  async export(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response, @Query('format') format = 'csv') {
    const r = await this.get(u, id)
    const month = isoDay(r.month).slice(0, 7)
    const rows = r.payslips.map((p) => ({ employee: p.user.name, role: p.user.role, days_paid: p.payableDays, lop_days: p.lopDays, pt_sessions: p.ptSessions, gross: rs(p.grossPaise), pf: rs(p.pfPaise), esi: rs(p.esiPaise), professional_tax: rs(p.ptaxPaise), net: rs(p.netPaise), employer_cost: rs(p.employerPaise) }))
    await this.audit.record(u, 'payroll.export', 'PayrollRun', id, { format })
    await sendRows(res, `fitcognix-payroll-${r.branch.name.toLowerCase().replace(/\W+/g, '-')}-${month}`, `Payroll register - ${r.branch.name} - ${month}`, rows, format, [`Status: ${r.status}`, `Net Rs. ${rs(r.netPaise).toLocaleString('en-IN')}`])
  }

  /** One payslip as PDF: the employee themselves, or payroll readers for that branch. */
  @ApiProduces('application/pdf') @Get('payroll/payslips/:id.pdf')
  async payslipPdf(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const p = await this.prisma.payslip.findUnique({ where: { id }, include: { user: true, run: { include: { branch: true } } } })
    if (!p) throw new NotFoundException()
    const mine = p.userId === u.sub
    if (!mine && !(can(u.role, 'payroll.read') && inBranchScope(u, p.run.branchId))) throw new NotFoundException()
    const month = isoDay(p.run.month).slice(0, 7)
    const money = (x: number) => `Rs. ${rs(x).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
    const pdf = pdfDocument({
      title: `Payslip - ${month}`, subtitle: `${p.user.name} - ${p.user.role.toLowerCase().replace('_', ' ')}`,
      meta: [`FitCognix ${p.run.branch.name}, ${p.run.branch.city}`, `GSTIN ${p.run.branch.gstin ?? '-'}`, `Run status: ${p.run.status}`],
      lines: [['Days paid', `${p.payableDays} (loss of pay ${p.lopDays})`], ['PT sessions', String(p.ptSessions)]],
      tables: [{ columns: [{ key: 'k', label: 'Item', width: 3 }, { key: 'v', label: 'Amount', width: 1, align: 'right' }], rows: [
        { k: 'Gross earnings', v: money(p.grossPaise) }, { k: 'PF (employee 12%)', v: `-${money(p.pfPaise)}` }, { k: 'ESI (0.75%)', v: `-${money(p.esiPaise)}` }, { k: 'Professional tax (Karnataka)', v: `-${money(p.ptaxPaise)}` },
      ], totals: { k: 'Net pay', v: money(p.netPaise) } }],
      footer: `Employer cost ${money(p.employerPaise)} including employer PF and ESI. Computer-generated payslip.`,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="payslip-${month}.pdf"`)
    res.send(pdf)
  }
}

@ApiTags('member transfers')
@ApiBearerAuth()
@Controller('transfers')
export class TransfersController {
  constructor(private readonly prisma: PrismaService, private readonly svc: FranchiseService, private readonly audit: AuditService) {}

  private async memberFor(u: AuthUser, memberId?: string) {
    if (u.role === 'MEMBER' || !memberId) {
      if (!u.memberId) throw new BadRequestException('memberId is required')
      return u.memberId
    }
    if (!can(u.role, 'transfers.request')) throw new ForbiddenException('Missing permission: transfers.request')
    const m = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, select: { branchId: true } })
    if (!m || !inBranchScope(u, m.branchId)) throw new NotFoundException('Member not found')
    return memberId
  }

  /** What the move is worth: days carried, top-up to keep every day, fee. */
  @Get('quote')
  async quote(@CurrentUser() u: AuthUser, @Query('to') to: string, @Query('memberId') memberId?: string, @Query('keepAllDays') keep?: string) {
    if (!to) throw new BadRequestException('to is required')
    return this.svc.quote(await this.memberFor(u, memberId), to, keep === 'true')
  }

  @Post()
  async request(@CurrentUser() u: AuthUser, @Body() dto: TransferDto) {
    const memberId = await this.memberFor(u, dto.memberId)
    const q = await this.svc.quote(memberId, dto.toBranchId, dto.keepAllDays)
    if (!q.ok) throw new BadRequestException(q.reason)
    if (await this.prisma.memberTransfer.findFirst({ where: { memberId, status: 'REQUESTED' } })) throw new ConflictException('A transfer is already pending')
    const t = await this.prisma.memberTransfer.create({ data: {
      memberId, membershipId: q.membershipId, fromBranchId: q.fromBranchId, toBranchId: q.toBranchId, reason: dto.reason, daysLeft: q.daysLeft, daysCarried: q.daysCarried, keepAllDays: q.keepAllDays, topUpPaise: ps(q.topUp), feePaise: ps(q.fee), requestedById: u.sub,
    } })
    await this.audit.record(u, 'transfer.request', 'MemberTransfer', t.id, { from: q.fromBranchId, to: q.toBranchId })
    return t
  }

  @Get('mine')
  mine(@CurrentUser() u: AuthUser) {
    if (!u.memberId) return []
    return this.prisma.memberTransfer.findMany({ where: { memberId: u.memberId }, orderBy: { createdAt: 'desc' } })
  }

  /** Transfers into or out of the caller's branches. */
  @Permit('transfers.request') @Get()
  list(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('status') status?: string) {
    const scope = branchScope(u, branch).branchId
    const where: Prisma.MemberTransferWhereInput = {
      ...(scope ? { OR: [{ fromBranchId: scope }, { toBranchId: scope }] } : {}),
      ...(status ? { status: status.toUpperCase() as TransferStatus } : {}),
    }
    return this.prisma.memberTransfer.findMany({ where, include: { member: { select: { memberCode: true, user: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 200 })
  }

  /** The destination branch (or the owner) accepts or declines. Accepting moves the member and their membership at once. */
  @Permit('transfers.decide') @Post(':id/decide')
  async decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: DecideDto) {
    const t = await this.prisma.memberTransfer.findUnique({ where: { id } })
    if (!t) throw new NotFoundException()
    if (!canDecide(u, t.toBranchId)) throw new ForbiddenException('Only the destination branch or the owner can decide')
    if (t.status !== 'REQUESTED') throw new ConflictException(`Transfer is ${t.status.toLowerCase()}`)
    if (!dto.approve) {
      const r = await this.prisma.memberTransfer.update({ where: { id }, data: { status: 'REJECTED', decidedById: u.sub, decidedAt: new Date(), note: dto.note } })
      await this.audit.record(u, 'transfer.reject', 'MemberTransfer', id)
      return r
    }
    const q = await this.svc.quote(t.memberId, t.toBranchId, t.keepAllDays)
    if (!q.ok) throw new BadRequestException(q.reason)
    const done = await this.prisma.$transaction(async (tx) => {
      const m = await tx.memberProfile.update({ where: { id: t.memberId }, data: { branchId: t.toBranchId } })
      await tx.user.update({ where: { id: m.userId }, data: { branchId: t.toBranchId } })
      if (q.membershipId && q.newEndsOn) await tx.membership.update({ where: { id: q.membershipId }, data: { branchId: t.toBranchId, endsOn: dateOnly(q.newEndsOn) } })
      return tx.memberTransfer.update({ where: { id }, data: { status: 'COMPLETED', decidedById: u.sub, decidedAt: new Date(), note: dto.note, daysLeft: q.daysLeft, daysCarried: q.daysCarried, topUpPaise: ps(q.topUp), feePaise: ps(q.fee) } })
    })
    await this.audit.record(u, 'transfer.complete', 'MemberTransfer', id, { from: t.fromBranchId, to: t.toBranchId, days: t.keepAllDays ? q.daysLeft : q.daysCarried })
    return done
  }

  @Post(':id/cancel')
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const t = await this.prisma.memberTransfer.findUnique({ where: { id } })
    if (!t) throw new NotFoundException()
    const allowed = t.memberId === u.memberId || t.requestedById === u.sub || (can(u.role, 'transfers.request') && inBranchScope(u, t.fromBranchId))
    if (!allowed) throw new NotFoundException()
    if (t.status !== 'REQUESTED') throw new ConflictException(`Transfer is ${t.status.toLowerCase()}`)
    return this.prisma.memberTransfer.update({ where: { id }, data: { status: 'CANCELLED', decidedById: u.sub, decidedAt: new Date() } })
  }
}

@ApiTags('branch analytics')
@ApiBearerAuth()
@Controller()
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService, private readonly svc: FranchiseService, private readonly audit: AuditService) {}

  /** Branch P&L for a month (YYYY-MM): collections, GST, payroll, expenses, franchise royalty, EBITDA. */
  @Permit('branch.pnl') @Get('branches/:id/pnl')
  pnl(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('month') month?: string) {
    if (!inBranchScope(u, id)) throw new ForbiddenException('Branch not in your scope')
    const m = month && /^\d{4}-\d{2}$/.test(month) ? month : istToday().slice(0, 7)
    return this.svc.pnl(id, m)
  }

  /**
   * Cross-branch comparison from the warehouse (BranchMonthlyFact). The owner gets every branch,
   * ranked; a branch manager gets the same view with only their own branch in it.
   */
  @Permit('branch.pnl') @Get('analytics/branches')
  async branches(@CurrentUser() u: AuthUser, @Query('branch') branch?: string, @Query('months') months = '6') {
    const n = Math.min(24, Math.max(1, Number(months) || 6))
    const keys = monthKeys(n)
    const facts = await this.prisma.branchMonthlyFact.findMany({ where: { ...branchScope(u, branch), month: { gte: monthStart(keys[0]) } }, include: { branch: { select: { name: true, city: true, model: true, royaltyPct: true } } }, orderBy: [{ month: 'asc' }] })
    const latestKey = keys.length > 1 ? keys[keys.length - 2] : keys[0] // last complete month
    const latest = facts.filter((f) => isoDay(f.month).startsWith(latestKey))
    const scored = scoreBranches(latest.map<BranchFact>((f) => ({
      branchId: f.branchId, members: f.members, active: f.activeMembers, netRevenue: rs(f.netRevenuePaise), ebitda: rs(f.ebitdaPaise), payroll: rs(f.payrollPaise),
      checkinsPerDay: Math.round(f.checkins / daysIn(latestKey)), classFillPct: 0, renewalPct: 0,
    })))
    return {
      month: latestKey,
      branches: scored.map((s) => ({ ...s, ...latest.find((f) => f.branchId === s.branchId)!.branch })),
      trend: facts.map((f) => ({ branchId: f.branchId, month: isoDay(f.month).slice(0, 7), netRevenue: rs(f.netRevenuePaise), ebitda: rs(f.ebitdaPaise), activeMembers: f.activeMembers, checkins: f.checkins, transfersIn: f.transfersIn, transfersOut: f.transfersOut })),
      refreshedAt: facts.reduce<Date | null>((a, f) => (!a || f.refreshedAt > a ? f.refreshedAt : a), null),
    }
  }

  @Permit('analytics.cross') @Post('analytics/branches/rebuild')
  async rebuild(@CurrentUser() u: AuthUser, @Query('months') months = '3') {
    const r = await this.svc.rebuildFacts(Math.min(24, Math.max(1, Number(months) || 3)))
    await this.audit.record(u, 'analytics.rebuild', 'BranchMonthlyFact', undefined, r)
    return r
  }

  /** Warehouse export for BI tools: csv | xlsx | pdf. */
  @Permit('reports.export') @ApiProduces('text/csv', 'application/pdf') @Get('analytics/branches/export')
  async export(@CurrentUser() u: AuthUser, @Res() res: Response, @Query('format') format = 'csv', @Query('branch') branch?: string) {
    const facts = await this.prisma.branchMonthlyFact.findMany({ where: branchScope(u, branch), include: { branch: { select: { name: true } } }, orderBy: [{ month: 'asc' }, { branchId: 'asc' }] })
    const rows = facts.map((f) => ({ month: isoDay(f.month).slice(0, 7), branch: f.branch.name, collections: rs(f.collectionsPaise), net_revenue: rs(f.netRevenuePaise), payroll: rs(f.payrollPaise), expenses: rs(f.expensesPaise), royalty: rs(f.royaltyPaise), ebitda: rs(f.ebitdaPaise), members: f.members, active: f.activeMembers, new: f.newMembers, checkins: f.checkins, transfers_in: f.transfersIn, transfers_out: f.transfersOut }))
    await this.audit.record(u, 'analytics.export', 'BranchMonthlyFact', undefined, { format, rows: rows.length })
    await sendRows(res, `fitcognix-branch-facts-${istToday()}`, 'Branch monthly facts', rows, format)
  }
}

/** Writes rows as csv, xlsx or pdf. */
export async function sendRows(res: Response, name: string, title: string, rows: Record<string, unknown>[], format: string, meta: string[] = []) {
  if (format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`)
    res.send(pdfDocument({ title, subtitle: `Generated ${istToday()} - ${rows.length} rows`, meta, tables: [tableFromRows(rows)] }))
    return
  }
  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook()
    wb.creator = 'FitCognix'
    const ws = wb.addWorksheet(title.slice(0, 31).replace(/[\\/?*[\]:]/g, '-'))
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

@Module({ controllers: [OnboardingController, PayrollController, TransfersController, AnalyticsController], providers: [FranchiseService], exports: [FranchiseService] })
export class FranchiseModule {}
