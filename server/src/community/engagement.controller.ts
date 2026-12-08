import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Equals, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday } from '../common/util'
import { NotificationsService } from '../notifications/notifications.module'
import { rankChallenge, storyPhotosPublic, storyPublic } from './engine'

/** Ready-made challenge library (same ids as the web demo, web/src/data/community.ts). */
export const CHALLENGE_TEMPLATES = [
  { id: 'ch7', days: 7, title: '7-day hydration', metric: '10 glasses a day' },
  { id: 'tpl-sugar7', days: 7, title: '7-day no added sugar', metric: 'No sweets, sugary chai or cool drinks' },
  { id: 'tpl-sleep7', days: 7, title: '7-day sleep reset', metric: 'In bed by 10:30, 7+ hours' },
  { id: 'ch30', days: 30, title: '30-day 10k steps', metric: '10,000 steps daily' },
  { id: 'tpl-plank30', days: 30, title: '30-day plank ladder', metric: 'Plank daily, +5 s each day from 30 s' },
  { id: 'tpl-protein30', days: 30, title: '30-day protein target', metric: 'Hit your protein target every day' },
  { id: 'ch90', days: 90, title: '90-day transformation', metric: 'Train 4× a week, log meals' },
  { id: 'tpl-sunrise90', days: 90, title: '90-day sunrise club', metric: 'Move for 20 min before 7 am' },
] as const

export class StoryDto {
  @IsInt() @Min(1) @Max(260) weeks: number
  @IsNumber() @Min(25) @Max(300) beforeKg: number
  @IsNumber() @Min(25) @Max(300) afterKg: number
  @IsString() @Length(20, 600) quote: string
  @IsOptional() @IsString() beforePhotoId?: string
  @IsOptional() @IsString() afterPhotoId?: string
  /** Consent to publish name, result and quote — required. */
  @Equals(true) consentQuote: boolean
  @IsBoolean() consentPhotos: boolean
}
export class StoryReviewDto {
  @IsIn(['APPROVED', 'REJECTED']) status: 'APPROVED' | 'REJECTED'
  @IsOptional() @IsString() @Length(0, 300) note?: string
}
export class EventDto {
  @IsIn(['run', 'trek', 'yoga', 'cycle', 'social']) kind: string
  @IsString() @Length(3, 100) title: string
  @IsDateString() startsAt: string
  @IsString() @Length(3, 160) place: string
  @IsOptional() @IsString() @Length(0, 160) mapQuery?: string
  @IsInt() @Min(1) @Max(500) capacity: number
  @IsOptional() @IsString() @Length(0, 60) level?: string
  @IsOptional() @IsString() @Length(0, 800) notes?: string
  @IsOptional() @IsString() branchId?: string
}

const shortName = (n: string) => n.replace(/^(\S+)\s+(\S).*$/, '$1 $2.')

@ApiTags('community')
@ApiBearerAuth()
@Controller()
export class EngagementController {
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService, private readonly audit: AuditService) {}

  // ---------------------------------------------------------------- challenge templates
  @Get('challenges/templates')
  templates() {
    return CHALLENGE_TEMPLATES
  }

  /** Joins a ready-made challenge; the network-wide challenge row is created on first join. */
  @Post('challenges/templates/:id/join')
  async joinTemplate(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const memberId = requireMember(u)
    const t = CHALLENGE_TEMPLATES.find((x) => x.id === id)
    if (!t) throw new NotFoundException('Unknown challenge')
    const ch = await this.prisma.challenge.upsert({
      where: { code: t.id }, update: {},
      create: { code: t.id, template: t.id, title: t.title, metric: t.metric, days: t.days, startsOn: dateOnly(istToday()), branchId: null },
    })
    return this.prisma.challengeEntry.upsert({ where: { challengeId_memberId: { challengeId: ch.id, memberId } }, create: { challengeId: ch.id, memberId }, update: {} })
  }

  /** Per-challenge leaderboard in the member's branch: most days done, then the earliest joiner. */
  @Get('challenges/:id/leaderboard')
  async challengeBoard(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const ch = await this.prisma.challenge.findUnique({ where: { id } })
    if (!ch) throw new NotFoundException()
    const entries = await this.prisma.challengeEntry.findMany({
      where: { challengeId: id, member: u.role === 'MEMBER' ? { branchId: u.branchId } : branchScope(u) },
      include: { member: { select: { user: { select: { name: true } } } } }, take: 500,
    })
    return rankChallenge(entries.map((e) => ({ memberId: e.memberId, name: shortName(e.member.user.name), doneDays: e.doneDays, joinedOn: e.joinedOn.toISOString(), me: e.memberId === u.memberId })))
      .slice(0, 50).map((r) => ({ ...r, days: ch.days }))
  }

  // ---------------------------------------------------------------- success stories
  /** Public wall: trainer-approved stories with quote consent; photos only with photo consent. */
  @Get('stories')
  async stories(@Query('branch') branch?: string) {
    const rows = await this.prisma.successStory.findMany({ where: { status: 'APPROVED', consentQuote: true, ...(branch && branch !== 'all' ? { branchId: branch } : {}) }, orderBy: { createdAt: 'desc' }, take: 60 })
    return rows
      .map((s) => ({ ...s, consent: { quote: s.consentQuote, photos: s.consentPhotos }, status: s.status.toLowerCase() as 'approved' }))
      .filter(storyPublic)
      .map(({ beforePhotoId, afterPhotoId, ...s }) => ({ ...s, ...(storyPhotosPublic(s) ? { beforePhotoId, afterPhotoId } : {}) }))
  }

  @Get('stories/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.prisma.successStory.findMany({ where: { memberId: requireMember(u) }, orderBy: { createdAt: 'desc' } })
  }

  @Post('stories')
  async submit(@CurrentUser() u: AuthUser, @Body() dto: StoryDto) {
    const memberId = requireMember(u)
    const m = await this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId }, include: { user: { select: { name: true, consents: { where: { kind: 'PHOTOS' }, orderBy: { createdAt: 'desc' }, take: 1 } } } } })
    const photoOk = dto.consentPhotos && m.user.consents[0]?.granted !== false
    for (const pid of [dto.beforePhotoId, dto.afterPhotoId].filter(Boolean) as string[]) {
      const ph = await this.prisma.progressPhoto.findUnique({ where: { id: pid } })
      if (!ph || ph.memberId !== memberId) throw new BadRequestException('Use your own progress photos')
    }
    const row = await this.prisma.successStory.create({
      data: {
        memberId, branchId: m.branchId, displayName: shortName(m.user.name), goal: m.goal, weeks: dto.weeks, beforeKg: dto.beforeKg, afterKg: dto.afterKg, quote: dto.quote.trim(),
        beforePhotoId: photoOk ? dto.beforePhotoId : null, afterPhotoId: photoOk ? dto.afterPhotoId : null, consentQuote: true, consentPhotos: photoOk, consentAt: new Date(),
      },
    })
    await this.audit.record(u, 'story.submit', 'SuccessStory', row.id, { photos: photoOk })
    return row
  }

  /** Stories waiting for approval: a trainer sees their own members', admins their branch scope. */
  @Permit('stories.review') @Get('stories/pending')
  pending(@CurrentUser() u: AuthUser) {
    return this.prisma.successStory.findMany({ where: { status: 'PENDING', member: u.role === 'TRAINER' ? { trainerId: u.trainerId } : branchScope(u) }, orderBy: { createdAt: 'asc' } })
  }

  @Permit('stories.review') @Patch('stories/:id/review')
  async review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: StoryReviewDto) {
    const s = await this.prisma.successStory.findUnique({ where: { id }, include: { member: { select: { trainerId: true, branchId: true, userId: true } } } })
    if (!s) throw new NotFoundException()
    if (u.role === 'TRAINER' ? s.member.trainerId !== u.trainerId : !inBranchScope(u, s.member.branchId)) throw new ForbiddenException('Not your member')
    const row = await this.prisma.successStory.update({ where: { id }, data: { status: dto.status, reviewNote: dto.note, reviewerId: u.sub, reviewedAt: new Date() } })
    const ok = dto.status === 'APPROVED'
    await this.notify.notify(s.member.userId, { template: ok ? 'story_published' : 'story_changes', title: ok ? 'Your story is live' : 'Your story needs a change', body: ok ? 'Thank you for inspiring other members.' : dto.note ?? 'Your trainer sent it back.', channels: ['IN_APP', 'PUSH'] })
    await this.audit.record(u, 'story.review', 'SuccessStory', id, { status: dto.status })
    return row
  }

  @Post('stories/:id/cheer')
  cheer(@Param('id') id: string) {
    return this.prisma.successStory.updateMany({ where: { id, status: 'APPROVED' }, data: { cheers: { increment: 1 } } })
  }

  @Delete('stories/:id')
  async withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const r = await this.prisma.successStory.deleteMany({ where: { id, memberId: requireMember(u) } })
    if (!r.count) throw new NotFoundException()
    return { deleted: true }
  }

  // ---------------------------------------------------------------- group activities
  @Get('events')
  async events(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    const where = { active: true, startsAt: { gte: new Date(Date.now() - DAY) }, ...(branch && branch !== 'all' ? { branchId: branch } : {}) }
    const rows = await this.prisma.groupEvent.findMany({ where, orderBy: { startsAt: 'asc' }, include: { rsvps: { select: { memberId: true, status: true, createdAt: true } } }, take: 100 })
    return rows.map(({ rsvps, ...e }) => {
      const going = rsvps.filter((r) => r.status === 'GOING')
      const waiting = rsvps.filter((r) => r.status === 'WAITLIST').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      const mine = rsvps.find((r) => r.memberId === u.memberId)
      return { ...e, going: going.length, waitlist: waiting.length, placesLeft: Math.max(0, e.capacity - going.length), mine: mine ? { status: mine.status, position: mine.status === 'WAITLIST' ? waiting.findIndex((w) => w.memberId === u.memberId) + 1 : null } : null }
    })
  }

  @Permit('events.manage') @Post('events')
  async createEvent(@CurrentUser() u: AuthUser, @Body() dto: EventDto) {
    const branchId = dto.branchId ?? u.branchId
    if (!inBranchScope(u, branchId) && u.role !== 'TRAINER') throw new ForbiddenException('Branch not in your scope')
    if (u.role === 'TRAINER' && branchId !== u.branchId) throw new ForbiddenException('Trainers add activities for their own branch')
    if (new Date(dto.startsAt).getTime() < Date.now()) throw new BadRequestException('Pick a time in the future')
    const row = await this.prisma.groupEvent.create({ data: { ...dto, branchId, startsAt: new Date(dto.startsAt), hostId: u.sub } })
    await this.audit.record(u, 'event.create', 'GroupEvent', row.id)
    return row
  }

  /** RSVP: a place while there is room, otherwise the waitlist (serializable so two last-seat RSVPs can't both win). */
  @Post('events/:id/rsvp')
  async rsvp(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const memberId = requireMember(u)
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.groupEvent.findUnique({ where: { id } })
      if (!e || !e.active) throw new NotFoundException('Activity not found')
      if (e.startsAt.getTime() < Date.now()) throw new BadRequestException('This activity has already started')
      const existing = await tx.eventRsvp.findUnique({ where: { eventId_memberId: { eventId: id, memberId } } })
      if (existing) return { status: existing.status, already: true }
      const going = await tx.eventRsvp.count({ where: { eventId: id, status: 'GOING' } })
      const status = going < e.capacity ? 'GOING' : 'WAITLIST'
      await tx.eventRsvp.create({ data: { eventId: id, memberId, status } })
      return { status, already: false }
    }, { isolationLevel: 'Serializable' })
  }

  /** Cancels an RSVP; the first member on the waitlist takes the freed place and is notified. */
  @Delete('events/:id/rsvp')
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const memberId = requireMember(u)
    const r = await this.prisma.$transaction(async (tx) => {
      const mine = await tx.eventRsvp.findUnique({ where: { eventId_memberId: { eventId: id, memberId } } })
      if (!mine) throw new NotFoundException('No RSVP')
      await tx.eventRsvp.delete({ where: { eventId_memberId: { eventId: id, memberId } } })
      if (mine.status !== 'GOING') return { promoted: null as string | null }
      const next = await tx.eventRsvp.findFirst({ where: { eventId: id, status: 'WAITLIST' }, orderBy: { createdAt: 'asc' } })
      if (!next) return { promoted: null }
      await tx.eventRsvp.update({ where: { eventId_memberId: { eventId: id, memberId: next.memberId } }, data: { status: 'GOING' } })
      return { promoted: next.memberId }
    }, { isolationLevel: 'Serializable' })
    if (r.promoted) {
      const [m, e] = await Promise.all([this.prisma.memberProfile.findUnique({ where: { id: r.promoted }, select: { userId: true } }), this.prisma.groupEvent.findUnique({ where: { id } })])
      if (m && e) await this.notify.notify(m.userId, { template: 'event_promoted', title: 'You’re in!', body: `A place opened up for ${e.title}. See you there.`, params: [e.title], channels: ['IN_APP', 'PUSH', 'WHATSAPP'] })
    }
    return { cancelled: true, promoted: !!r.promoted }
  }
}
