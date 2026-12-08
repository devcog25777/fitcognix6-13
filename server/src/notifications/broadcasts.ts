import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, Param, Post, Query } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsOptional, IsString, Length } from 'class-validator'
import type { NotifyChannel, Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday } from '../common/util'
import { NotificationsService } from './notifications.module'

export const SEGMENTS = ['all', 'branch', 'expiring7', 'inactive14', 'classBookers'] as const
export type SegmentId = (typeof SEGMENTS)[number]
const CHANNELS: NotifyChannel[] = ['PUSH', 'WHATSAPP', 'IN_APP']

export class SegmentDto {
  @IsIn(SEGMENTS) segment: SegmentId
  /** Branch id or "all" (owner). Required for the "branch" segment. */
  @IsOptional() @IsString() branch?: string
}
export class BroadcastCreateDto extends SegmentDto {
  @IsString() @Length(2, 80) title: string
  @IsString() @Length(2, 500) body: string
  @IsArray() @ArrayMinSize(1) @IsIn(CHANNELS, { each: true }) channels: NotifyChannel[]
  @IsOptional() @IsBoolean() promo?: boolean
  /** ISO time; omit to send now. */
  @IsOptional() @IsDateString() scheduledFor?: string
}

/**
 * Who a segment reaches (active members, not deleted). Mirrors segmentMembers() in ../community/engine.ts:
 * expiring7 = an ACTIVE membership ending today…+7 days; inactive14 = no check-in for 14 days; classBookers = booked a class in 30 days.
 */
export function segmentWhere(segment: SegmentId, scope: { branchId?: string | { in: string[] } }, now = new Date()): Prisma.UserWhereInput {
  const today = dateOnly(istToday(now))
  const member: Prisma.MemberProfileWhereInput = {}
  if (segment === 'expiring7') member.memberships = { some: { status: 'ACTIVE', endsOn: { gte: today, lt: new Date(today.getTime() + 8 * DAY) } } }
  if (segment === 'inactive14') member.attendance = { none: { checkedIn: { gte: new Date(now.getTime() - 14 * DAY) } } }
  if (segment === 'classBookers') member.bookings = { some: { status: { in: ['BOOKED', 'ATTENDED'] }, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } } }
  return { role: 'MEMBER', active: true, deletedAt: null, ...scope, member: { is: member } }
}

@Injectable()
export class BroadcastsService {
  private readonly log = new Logger('Broadcasts')
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService) {}

  scopeFor(u: AuthUser, segment: SegmentId, branch?: string) {
    if (segment === 'branch' && (!branch || branch === 'all') && u.role === 'OWNER') throw new BadRequestException('Pick a branch for the branch segment')
    return branchScope(u, branch)
  }

  audience(segment: SegmentId, scope: { branchId?: string | { in: string[] } }) {
    return this.prisma.user.findMany({ where: segmentWhere(segment, scope), select: { id: true } })
  }

  /** Sends one broadcast. Claims the row first so two API instances never both send it. */
  async dispatch(id: string) {
    const claimed = await this.prisma.broadcast.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'SENT', sentAt: new Date() } })
    if (!claimed.count) return null
    const b = await this.prisma.broadcast.findUniqueOrThrow({ where: { id } })
    const users = await this.audience(b.segment as SegmentId, b.branchId ? { branchId: b.branchId } : {})
    const delivered: Record<string, number> = { PUSH: 0, WHATSAPP: 0, IN_APP: 0, skipped: 0 }
    for (const x of users) {
      const r = await this.notify.notify(x.id, { template: b.promo ? 'promo' : 'announcement', title: b.title, body: b.body, params: [b.body], channels: b.channels, promo: b.promo, broadcastId: b.id, dedupeKey: `bc:${b.id}:${x.id}` })
      for (const c of r) if (c.status === 'SENT' && c.channel in delivered) delivered[c.channel]++
      if (r.every((c) => c.status !== 'SENT')) delivered.skipped++
    }
    const row = await this.prisma.broadcast.update({ where: { id }, data: { audience: users.length, delivered } })
    this.log.log(`broadcast ${id}: ${users.length} members, ${JSON.stringify(delivered)}`)
    return row
  }

  /** Every 5 minutes: send scheduled broadcasts whose time has come. */
  @Cron('0 */5 * * * *', { name: 'scheduled-broadcasts', disabled: process.env.JOBS_ENABLED === 'false' })
  async runDue(now = new Date()) {
    const due = await this.prisma.broadcast.findMany({ where: { status: 'SCHEDULED', scheduledFor: { lte: now } }, select: { id: true }, take: 20 })
    let sent = 0
    for (const b of due) if (await this.dispatch(b.id)) sent++
    return { sent }
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications/broadcasts')
export class BroadcastsController {
  constructor(private readonly prisma: PrismaService, private readonly svc: BroadcastsService, private readonly audit: AuditService) {}

  /** History (sent, scheduled, cancelled) within the caller's branch scope; network-wide ones for the owner. */
  @Permit('notifications.send') @Get()
  history(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    const scope = branchScope(u, branch)
    const where: Prisma.BroadcastWhereInput = u.role === 'OWNER' && !scope.branchId ? {} : scope
    return this.prisma.broadcast.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 })
  }

  /** Audience size before sending. */
  @Permit('notifications.send') @Post('preview')
  async preview(@CurrentUser() u: AuthUser, @Body() dto: SegmentDto) {
    return { segment: dto.segment, audience: (await this.svc.audience(dto.segment, this.svc.scopeFor(u, dto.segment, dto.branch))).length }
  }

  @Permit('notifications.send') @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: BroadcastCreateDto) {
    const scope = this.svc.scopeFor(u, dto.segment, dto.branch)
    const branchId = typeof scope.branchId === 'string' ? scope.branchId : scope.branchId ? u.branchId : null
    const when = dto.scheduledFor ? new Date(dto.scheduledFor) : null
    if (when && when.getTime() < Date.now() - 60_000) throw new BadRequestException('Schedule a time in the future')
    const row = await this.prisma.broadcast.create({
      data: { branchId, segment: dto.segment, channels: [...new Set(dto.channels)], title: dto.title, body: dto.body, promo: !!dto.promo, scheduledFor: when, createdById: u.sub },
    })
    await this.audit.record(u, when ? 'broadcast.schedule' : 'broadcast.send', 'Broadcast', row.id, { segment: dto.segment, branchId, channels: dto.channels })
    return when ? row : this.svc.dispatch(row.id)
  }

  @Permit('notifications.send') @Delete(':id')
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const b = await this.prisma.broadcast.findUnique({ where: { id } })
    if (!b) throw new NotFoundException()
    if (b.branchId ? !inBranchScope(u, b.branchId) : u.role !== 'OWNER') throw new ForbiddenException('Not in your scope')
    const r = await this.prisma.broadcast.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } })
    if (!r.count) throw new BadRequestException('Only scheduled broadcasts can be cancelled')
    return { cancelled: true }
  }

  @Permit('notifications.send') @Post('run-due')
  runDue() {
    return this.svc.runDue()
  }
}

@Module({ controllers: [BroadcastsController], providers: [BroadcastsService], exports: [BroadcastsService] })
export class BroadcastsModule {}
