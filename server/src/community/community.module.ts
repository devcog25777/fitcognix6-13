import { BadRequestException, Body, Controller, Get, Global, Injectable, Logger, Module, NotFoundException, Param, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsDateString, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { branchScope, CurrentUser, Permit, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday, isoDay } from '../common/util'
import { EngagementController } from './engagement.controller'

export class CreateChallengeDto {
  @IsString() @Length(3, 80) title: string
  @IsOptional() @IsString() @Length(0, 400) description?: string
  @IsInt() @Min(3) @Max(365) days: number
  @IsString() @Length(3, 80) metric: string
  @IsDateString() startsOn: string
  /** Leave empty for every branch. */
  @IsOptional() @IsString() branchId?: string
}

/** Badge rules, checked after workouts, check-ins, PRs and challenge days. */
export const BADGES: { code: string; name: string; description: string; icon: string }[] = [
  { code: 'first-workout', name: 'First rep', description: 'Logged your first workout', icon: 'dumbbell' },
  { code: 'workouts-10', name: 'Ten down', description: '10 workouts logged', icon: 'flame' },
  { code: 'workouts-50', name: 'Half century', description: '50 workouts logged', icon: 'trophy' },
  { code: 'first-pr', name: 'New PR', description: 'Set a personal record', icon: 'trending-up' },
  { code: 'checkins-30', name: 'Regular', description: '30 check-ins at the studio', icon: 'calendar-check' },
  { code: 'streak-7', name: 'Week streak', description: 'Trained or checked in 7 days in a row', icon: 'zap' },
  { code: 'challenge-done', name: 'Finisher', description: 'Completed a challenge', icon: 'medal' },
  { code: 'referral', name: 'Squad builder', description: 'Referred a friend who joined', icon: 'users' },
]

@Injectable()
export class BadgesService {
  private readonly log = new Logger('Badges')
  constructor(private readonly prisma: PrismaService) {}

  /** Activity days (workouts or check-ins) counting back from today; today may be empty. */
  async streak(memberId: string) {
    const since = new Date(Date.now() - 120 * DAY)
    const [w, a] = await Promise.all([
      this.prisma.workoutLog.findMany({ where: { memberId, date: { gte: since } }, select: { date: true } }),
      this.prisma.attendance.findMany({ where: { memberId, checkedIn: { gte: since } }, select: { checkedIn: true } }),
    ])
    const days = new Set([...w.map((x) => isoDay(x.date)), ...a.map((x) => istToday(x.checkedIn))])
    let n = 0
    let t = dateOnly(istToday()).getTime()
    if (!days.has(isoDay(new Date(t)))) t -= DAY
    while (days.has(isoDay(new Date(t)))) {
      n++
      t -= DAY
    }
    return n
  }

  async award(memberId: string, code: string) {
    const badge = await this.prisma.badge.findUnique({ where: { code } })
    if (!badge) return false
    const r = await this.prisma.memberBadge.upsert({ where: { memberId_badgeId: { memberId, badgeId: badge.id } }, create: { memberId, badgeId: badge.id }, update: {} })
    return Date.now() - r.awardedAt.getTime() < 5000
  }

  /** Returns codes newly awarded. Never throws: badges must not break a workout log. */
  async evaluate(memberId: string): Promise<string[]> {
    try {
      const [workouts, checkins, prs, finished, referrals, streak] = await Promise.all([
        this.prisma.workoutLog.count({ where: { memberId } }),
        this.prisma.attendance.count({ where: { memberId } }),
        this.prisma.personalRecord.count({ where: { memberId } }),
        this.prisma.challengeEntry.findMany({ where: { memberId }, include: { challenge: { select: { days: true } } } }).then((es) => es.some((e) => e.doneDays >= e.challenge.days)),
        this.prisma.referral.count({ where: { referrerId: memberId, status: 'REWARDED' } }),
        this.streak(memberId),
      ])
      const earned = [
        workouts >= 1 && 'first-workout', workouts >= 10 && 'workouts-10', workouts >= 50 && 'workouts-50', prs >= 1 && 'first-pr',
        checkins >= 30 && 'checkins-30', streak >= 7 && 'streak-7', finished && 'challenge-done', referrals >= 1 && 'referral',
      ].filter(Boolean) as string[]
      const fresh: string[] = []
      for (const c of earned) if (await this.award(memberId, c)) fresh.push(c)
      return fresh
    } catch (e) {
      this.log.warn(`badge check failed: ${(e as Error).message}`)
      return []
    }
  }
}

@ApiTags('community')
@ApiBearerAuth()
@Controller()
export class CommunityController {
  constructor(private readonly prisma: PrismaService, private readonly badges: BadgesService) {}

  @Get('challenges')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.challenge.findMany({
      where: { active: true, OR: [{ branchId: null }, { branchId: u.branchId }] },
      include: { entries: u.memberId ? { where: { memberId: u.memberId } } : false, _count: { select: { entries: true } } },
      orderBy: { days: 'asc' },
    })
    return rows.map(({ entries, ...c }) => ({ ...c, mine: entries?.[0] ?? null }))
  }

  @Permit('classes.manage') @Post('challenges')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateChallengeDto) {
    return this.prisma.challenge.create({ data: { ...dto, startsOn: new Date(dto.startsOn), branchId: dto.branchId ?? null } })
  }

  @Post('challenges/:id/join')
  join(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const memberId = requireMember(u)
    return this.prisma.challengeEntry.upsert({ where: { challengeId_memberId: { challengeId: id, memberId } }, create: { challengeId: id, memberId }, update: {} })
  }

  /** Mark today done (once per day). */
  @Post('challenges/:id/check')
  async check(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const memberId = requireMember(u)
    const e = await this.prisma.challengeEntry.findUnique({ where: { challengeId_memberId: { challengeId: id, memberId } }, include: { challenge: true } })
    if (!e) throw new NotFoundException('Join the challenge first')
    const today = dateOnly(istToday())
    if (e.lastCheck && e.lastCheck.getTime() === today.getTime()) throw new BadRequestException('Already marked for today')
    const row = await this.prisma.challengeEntry.update({ where: { challengeId_memberId: { challengeId: id, memberId } }, data: { doneDays: Math.min(e.challenge.days, e.doneDays + 1), lastCheck: today, log: { push: today } } })
    const newBadges = await this.badges.evaluate(memberId)
    return { ...row, completed: row.doneDays >= e.challenge.days, newBadges }
  }

  /** Branch leaderboard by workouts + check-ins in the last N days (default 30). */
  @Get('leaderboard')
  async leaderboard(@CurrentUser() u: AuthUser, @Query('days') days = '30', @Query('branch') branch?: string) {
    const since = new Date(Date.now() - Math.min(365, Number(days) || 30) * DAY)
    const scope = u.role === 'MEMBER' ? { branchId: u.branchId } : branchScope(u, branch)
    const [w, a] = await Promise.all([
      this.prisma.workoutLog.groupBy({ by: ['memberId'], where: { ...scope, date: { gte: since } }, _count: { _all: true } }),
      this.prisma.attendance.groupBy({ by: ['memberId'], where: { ...scope, checkedIn: { gte: since } }, _count: { _all: true } }),
    ])
    const score = new Map<string, { workouts: number; checkins: number }>()
    for (const r of w) score.set(r.memberId, { workouts: r._count._all, checkins: 0 })
    for (const r of a) score.set(r.memberId, { workouts: score.get(r.memberId)?.workouts ?? 0, checkins: r._count._all })
    const ids = [...score.keys()]
    const people = await this.prisma.memberProfile.findMany({ where: { id: { in: ids } }, select: { id: true, user: { select: { name: true } } } })
    const name = new Map(people.map((p) => [p.id, p.user.name]))
    return [...score.entries()]
      .map(([id, s]) => ({ memberId: id, name: (name.get(id) ?? 'Member').replace(/^(\S+)\s+(\S).*$/, '$1 $2.'), ...s, points: s.workouts * 10 + s.checkins * 5, me: id === u.memberId }))
      .sort((x, y) => y.points - x.points)
      .slice(0, 50)
      .map((r, i) => ({ rank: i + 1, ...r }))
  }

  @Get('badges')
  async mine(@CurrentUser() u: AuthUser) {
    const all = await this.prisma.badge.findMany({ orderBy: { code: 'asc' } })
    const got = u.memberId ? await this.prisma.memberBadge.findMany({ where: { memberId: u.memberId } }) : []
    const at = new Map(got.map((g) => [g.badgeId, g.awardedAt]))
    return { streak: u.memberId ? await this.badges.streak(u.memberId) : 0, badges: all.map((b) => ({ ...b, awardedAt: at.get(b.id) ?? null })) }
  }
}

@Global()
@Module({ controllers: [CommunityController, EngagementController], providers: [BadgesService], exports: [BadgesService] })
export class CommunityModule {}
