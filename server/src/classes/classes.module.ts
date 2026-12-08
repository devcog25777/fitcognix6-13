import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday } from '../common/util'
import { NotificationsService } from '../notifications/notifications.module'
import { CLASS_MODES, joinUrl, liveAccess, liveConfig, liveRoomName, liveWindow, type ClassMode } from './live'

export class CreateSessionDto {
  @IsString() trainerId: string
  @IsString() @Length(2, 30) type: string
  @IsString() @Length(2, 80) title: string
  @IsString() @Length(1, 40) room: string
  @IsDateString() startsAt: string
  @IsInt() @Min(15) @Max(180) minutes: number
  @IsInt() @Min(1) @Max(100) capacity: number
  @IsOptional() @IsString() branchId?: string
  @IsOptional() @IsIn(CLASS_MODES) mode?: ClassMode
}
export class TemplateDto {
  @IsString() trainerId: string
  @IsString() @Length(2, 30) type: string
  @IsString() @Length(2, 80) title: string
  @IsString() @Length(1, 40) room: string
  /** 0 = Monday … 6 = Sunday */
  @IsInt() @Min(0) @Max(6) weekday: number
  /** HH:mm in Asia/Kolkata */
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) time: string
  @IsInt() @Min(15) @Max(180) minutes: number
  @IsInt() @Min(1) @Max(100) capacity: number
  @IsOptional() @IsString() branchId?: string
  @IsOptional() @IsBoolean() active?: boolean
  @IsOptional() @IsIn(CLASS_MODES) mode?: ClassMode
}
export class MarkDto {
  @IsString() memberId: string
  @IsIn(['ATTENDED', 'NO_SHOW']) status: 'ATTENDED' | 'NO_SHOW'
}
export class MarkManyDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => MarkDto) marks: MarkDto[]
}

const retry = async <T>(fn: () => Promise<T>): Promise<T> => {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') continue
      throw e
    }
  }
}

/** IST wall-clock → UTC instant. */
export const istInstant = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+05:30`)

@Injectable()
export class BookingService {
  private readonly log = new Logger('Classes')
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService) {}

  async book(sessionId: string, memberId: string) {
    const requireMembership = process.env.CLASSES_REQUIRE_MEMBERSHIP !== 'false'
    const result = await retry(() =>
      this.prisma.$transaction(async (tx) => {
        const s = await tx.classSession.findUnique({ where: { id: sessionId } })
        if (!s || s.cancelled) throw new NotFoundException('Class not found')
        if (s.startsAt.getTime() < Date.now()) throw new BadRequestException('Class already started')
        const active = await tx.membership.findFirst({ where: { memberId, status: 'ACTIVE', endsOn: { gte: new Date() } }, orderBy: { endsOn: 'desc' } })
        if (requireMembership && !active) throw new ForbiddenException('You need an active membership to book classes')
        const existing = await tx.booking.findUnique({ where: { sessionId_memberId: { sessionId, memberId } } })
        if (existing && existing.status !== 'CANCELLED') return existing
        const booked = await tx.booking.count({ where: { sessionId, status: 'BOOKED' } })
        const waitlisted = await tx.booking.count({ where: { sessionId, status: 'WAITLISTED' } })
        const seat = booked < s.capacity
        if (seat && s.type === 'PT') {
          if (!active || active.ptLeft < 1) throw new ForbiddenException('No PT sessions left — buy a PT pack first')
          await tx.membership.update({ where: { id: active.id }, data: { ptLeft: { decrement: 1 } } })
        }
        const data = seat ? { status: 'BOOKED' as const, waitlistPos: null } : { status: 'WAITLISTED' as const, waitlistPos: waitlisted + 1 }
        return tx.booking.upsert({ where: { sessionId_memberId: { sessionId, memberId } }, create: { sessionId, memberId, ...data }, update: data })
      }, { isolationLevel: 'Serializable' }),
    )
    return result
  }

  /** Cancels and promotes the first waitlisted member into the freed seat (and tells them). */
  async cancel(sessionId: string, memberId: string) {
    const out = await retry(() =>
      this.prisma.$transaction(async (tx) => {
        const b = await tx.booking.findUnique({ where: { sessionId_memberId: { sessionId, memberId } }, include: { session: true } })
        if (!b || b.status === 'CANCELLED') throw new NotFoundException('No booking')
        await tx.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED', waitlistPos: null } })
        if (b.status === 'WAITLISTED') {
          await tx.booking.updateMany({ where: { sessionId, status: 'WAITLISTED', waitlistPos: { gt: b.waitlistPos ?? 0 } }, data: { waitlistPos: { decrement: 1 } } })
          return { cancelled: true, promoted: null as string | null, session: b.session }
        }
        if (b.session.type === 'PT') {
          const m = await tx.membership.findFirst({ where: { memberId, status: { in: ['ACTIVE', 'FROZEN'] } }, orderBy: { endsOn: 'desc' } })
          if (m) await tx.membership.update({ where: { id: m.id }, data: { ptLeft: { increment: 1 } } })
        }
        const next = await tx.booking.findFirst({ where: { sessionId, status: 'WAITLISTED' }, orderBy: { waitlistPos: 'asc' } })
        if (next) {
          await tx.booking.update({ where: { id: next.id }, data: { status: 'BOOKED', waitlistPos: null } })
          await tx.booking.updateMany({ where: { sessionId, status: 'WAITLISTED' }, data: { waitlistPos: { decrement: 1 } } })
        }
        return { cancelled: true, promoted: next?.memberId ?? null, session: b.session }
      }, { isolationLevel: 'Serializable' }),
    )
    if (out.promoted) {
      const m = await this.prisma.memberProfile.findUnique({ where: { id: out.promoted }, select: { userId: true } })
      const when = out.session.startsAt.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
      if (m) await this.notify.notify(m.userId, { template: 'waitlist_promoted', title: 'You got a spot!', body: `A seat opened in ${out.session.title} (${when}). You're booked.`, params: [out.session.title, when], data: { sessionId } })
    }
    return { cancelled: out.cancelled, promoted: out.promoted }
  }

  /** Creates dated sessions from the weekly timetable for the next `days` days (idempotent). */
  async generate(days = 14, branchId?: string) {
    const templates = await this.prisma.classTemplate.findMany({ where: { active: true, ...(branchId ? { branchId } : {}) } })
    let created = 0
    const start = dateOnly(istToday())
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * DAY)
      const day = d.toISOString().slice(0, 10)
      const weekday = (d.getUTCDay() + 6) % 7
      for (const t of templates.filter((x) => x.weekday === weekday)) {
        const startsAt = istInstant(day, t.time)
        const exists = await this.prisma.classSession.findFirst({ where: { templateId: t.id, startsAt } })
        if (exists) continue
        await this.prisma.classSession.create({
          data: { branchId: t.branchId, trainerId: t.trainerId, type: t.type, title: t.title, room: t.room, startsAt, minutes: t.minutes, capacity: t.capacity, templateId: t.id, mode: t.mode },
        })
        created++
      }
    }
    return { created }
  }

  @Cron('0 30 0 * * *', { name: 'class-generation', timeZone: 'Asia/Kolkata', disabled: process.env.JOBS_ENABLED === 'false' })
  async nightly() {
    const r = await this.generate(14)
    this.log.log(`generated ${r.created} class sessions`)
  }
}

@ApiTags('classes')
@ApiBearerAuth()
@Controller('classes')
export class ClassesController {
  constructor(private readonly prisma: PrismaService, private readonly bookings: BookingService, private readonly notify: NotificationsService, private readonly audit: AuditService) {}

  /** Sessions in a window (default: next 7 days) with seats left and your booking status. */
  @Get()
  async week(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('days') days = '7', @Query('branch') branch?: string, @Query('type') type?: string) {
    const start = from ? new Date(from) : new Date(Date.now() - 2 * 3600_000)
    const end = new Date(start.getTime() + Math.min(31, Number(days) || 7) * DAY)
    const scope = u.role === 'MEMBER' ? { branchId: branch && branch !== 'all' ? branch : u.branchId } : branchScope(u, branch)
    const rows = await this.prisma.classSession.findMany({
      where: { ...scope, startsAt: { gte: start, lt: end }, cancelled: false, ...(type ? { type } : {}) },
      include: {
        trainer: { include: { user: { select: { name: true } } } },
        bookings: { where: { status: { in: ['BOOKED', 'WAITLISTED', 'ATTENDED'] } }, select: { memberId: true, status: true, waitlistPos: true } },
      },
      orderBy: { startsAt: 'asc' },
    })
    return rows.map(({ bookings, trainer, ...s }) => {
      const booked = bookings.filter((b) => b.status !== 'WAITLISTED').length
      const mine = bookings.find((b) => b.memberId === u.memberId)
      return {
        ...s, trainerName: trainer.user.name, booked, waitlisted: bookings.length - booked, seatsLeft: Math.max(0, s.capacity - booked),
        myStatus: mine?.status ?? null, myWaitlistPos: mine?.waitlistPos ?? null,
      }
    })
  }

  @Get('mine')
  mine(@CurrentUser() u: AuthUser, @Query('upcoming') upcoming = 'true') {
    return this.prisma.booking.findMany({
      where: { memberId: requireMember(u), status: { not: 'CANCELLED' }, ...(upcoming === 'true' ? { session: { startsAt: { gte: new Date() } } } : {}) },
      include: { session: { include: { trainer: { include: { user: { select: { name: true } } } } } } },
      orderBy: { session: { startsAt: 'asc' } },
    })
  }

  @Permit('classes.manage') @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSessionDto) {
    const branchId = dto.branchId ?? u.branchId
    if (!inBranchScope(u, branchId)) throw new ForbiddenException()
    return this.prisma.classSession.create({ data: { ...dto, startsAt: new Date(dto.startsAt), branchId } })
  }

  /** Cancels a whole session and tells everyone booked. */
  @Permit('classes.manage') @Delete(':id')
  async cancelSession(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const s = await this.prisma.classSession.findUnique({ where: { id }, include: { bookings: { where: { status: { in: ['BOOKED', 'WAITLISTED'] } }, include: { member: { select: { userId: true } } } } } })
    if (!s || !inBranchScope(u, s.branchId)) throw new NotFoundException()
    await this.prisma.classSession.update({ where: { id }, data: { cancelled: true } })
    await this.prisma.booking.updateMany({ where: { sessionId: id, status: { in: ['BOOKED', 'WAITLISTED'] } }, data: { status: 'CANCELLED' } })
    const when = s.startsAt.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
    for (const b of s.bookings) await this.notify.notify(b.member.userId, { template: 'class_cancelled', title: 'Class cancelled', body: `${s.title} on ${when} is cancelled. Sorry! Pick another slot in the app.`, params: [s.title, when] })
    await this.audit.record(u, 'class.cancel', 'ClassSession', id, { notified: s.bookings.length })
    return { cancelled: true, notified: s.bookings.length }
  }

  @Post(':id/book')
  book(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.bookings.book(id, requireMember(u))
  }

  @Delete(':id/book')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.bookings.cancel(id, requireMember(u))
  }

  /**
   * Live video link for an online/hybrid class: booked members (participant) and the class trainer or
   * branch staff (host), from 15 min before start to 15 min after the end. A member joining is marked
   * ATTENDED (source: online) so attendance and streaks count it.
   */
  @Get(':id/live')
  async live(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const s = await this.prisma.classSession.findUnique({ where: { id }, include: { trainer: { select: { userId: true } } } })
    if (!s) throw new NotFoundException('Class not found')
    const booking = u.memberId ? await this.prisma.booking.findUnique({ where: { sessionId_memberId: { sessionId: id, memberId: u.memberId } } }) : null
    const staff = u.role !== 'MEMBER' && inBranchScope(u, s.branchId) && (u.role === 'ADMIN' || u.role === 'MANAGER' || u.role === 'OWNER')
    const access = liveAccess({ mode: s.mode, cancelled: s.cancelled, isClassTrainer: s.trainer.userId === u.sub, isStaffInBranch: staff, bookingStatus: booking?.status ?? null })
    if (!access.ok) throw new ForbiddenException(access.reason)
    const w = liveWindow(s.startsAt, s.minutes)
    if (w.state !== 'open') throw new BadRequestException(w.state === 'early' ? `The room opens at ${w.opensAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}.` : 'This class has ended.')
    if (access.role === 'participant' && booking?.status === 'BOOKED') {
      await this.prisma.booking.update({ where: { id: booking.id }, data: { status: 'ATTENDED' } })
      await this.prisma.attendance.create({ data: { branchId: s.branchId, memberId: booking.memberId, source: 'online' } })
    }
    const cfg = liveConfig()
    const room = liveRoomName(s.id, cfg.secret)
    const me = await this.prisma.user.findUnique({ where: { id: u.sub }, select: { name: true } })
    const displayName = `${me?.name ?? 'Member'}${access.role === 'host' ? ' (coach)' : ''}`
    return { provider: cfg.provider, domain: cfg.domain, room, role: access.role, displayName, opensAt: w.opensAt, closesAt: w.closesAt, url: joinUrl(cfg.domain, room, { displayName, host: access.role === 'host', subject: s.title }) }
  }

  /** Roster for the trainer / front desk. */
  @Permit('classes.attendance') @Get(':id/roster')
  roster(@Param('id') id: string) {
    return this.prisma.booking.findMany({ where: { sessionId: id, status: { not: 'CANCELLED' } }, include: { member: { include: { user: { select: { name: true, phone: true } } } } }, orderBy: [{ status: 'asc' }, { waitlistPos: 'asc' }] })
  }

  @Permit('classes.attendance') @Post(':id/attendance')
  async mark(@Param('id') id: string, @Body() dto: MarkManyDto) {
    for (const m of dto.marks) await this.prisma.booking.updateMany({ where: { sessionId: id, memberId: m.memberId, status: { in: ['BOOKED', 'ATTENDED', 'NO_SHOW'] } }, data: { status: m.status } })
    return { updated: dto.marks.length }
  }

  // --- weekly timetable ---
  @Get('templates/all')
  templates(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    return this.prisma.classTemplate.findMany({ where: u.role === 'MEMBER' ? { branchId: u.branchId } : branchScope(u, branch), orderBy: [{ weekday: 'asc' }, { time: 'asc' }] })
  }

  @Permit('classes.manage') @Post('templates')
  addTemplate(@CurrentUser() u: AuthUser, @Body() dto: TemplateDto) {
    const branchId = dto.branchId ?? u.branchId
    if (!inBranchScope(u, branchId)) throw new ForbiddenException()
    return this.prisma.classTemplate.create({ data: { ...dto, branchId } })
  }

  @Permit('classes.manage') @Patch('templates/:id')
  editTemplate(@Param('id') id: string, @Body() dto: TemplateDto) {
    return this.prisma.classTemplate.update({ where: { id }, data: dto })
  }

  /** Materialise sessions from the timetable (also runs nightly at 00:30 IST). */
  @Permit('classes.manage') @Post('generate')
  generate(@CurrentUser() u: AuthUser, @Query('days') days = '14', @Query('branch') branch?: string) {
    const scope = branchScope(u, branch)
    return this.bookings.generate(Math.min(60, Number(days) || 14), typeof scope.branchId === 'string' ? scope.branchId : undefined)
  }
}

@Module({ controllers: [ClassesController], providers: [BookingService], exports: [BookingService] })
export class ClassesModule {}
