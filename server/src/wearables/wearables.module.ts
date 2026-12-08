import { Body, Controller, Delete, ForbiddenException, Get, Module, Query, Post } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, Max, Min, ValidateNested } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { CurrentUser, requireMember, type AuthUser } from '../common/auth.decorators'
import { dateOnly, isoDay, istToday } from '../common/util'
import { assertCanAccessMember } from '../members/access'
import { shift } from '../insights/engine'

export const SOURCES = ['health_connect', 'apple_health', 'file', 'manual'] as const
export type WearableSource = (typeof SOURCES)[number]

export class WearableDayDto {
  @IsDateString() date: string
  @IsOptional() @IsInt() @Min(0) @Max(100_000) steps?: number
  /** sleep for the night that ended on `date` */
  @IsOptional() @IsInt() @Min(0) @Max(1080) sleepMinutes?: number
  @IsOptional() @IsInt() @Min(30) @Max(220) restingHr?: number
  @IsOptional() @IsInt() @Min(0) @Max(10_000) activeKcal?: number
}
export class SyncDto {
  @IsIn(SOURCES) source: WearableSource
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(90) @ValidateNested({ each: true }) @Type(() => WearableDayDto) days: WearableDayDto[]
}

/** Latest HEALTH_DATA consent wins (members can withdraw any time). */
export async function hasHealthConsent(prisma: PrismaService, userId: string) {
  const c = await prisma.consentRecord.findFirst({ where: { userId, kind: 'HEALTH_DATA' }, orderBy: { createdAt: 'desc' } })
  return !!c?.granted
}

/** Drops future days and days older than 90 days; keeps the last value per date. */
export function cleanDays(days: WearableDayDto[], today = istToday()) {
  const min = shift(today, -90)
  const by = new Map<string, WearableDayDto>()
  for (const d of days) {
    const date = d.date.slice(0, 10)
    if (date > today || date < min) continue
    if (d.steps == null && d.sleepMinutes == null && d.restingHr == null && d.activeKcal == null) continue
    by.set(date, { ...d, date })
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

@ApiTags('wearables')
@ApiBearerAuth()
@Controller('wearables')
export class WearablesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /**
   * Upload daily totals from Health Connect / Apple Health (the app reads them on the device) or a
   * file import. Needs the member's HEALTH_DATA consent; re-sending a day overwrites it.
   */
  @Post('sync')
  async sync(@CurrentUser() u: AuthUser, @Body() dto: SyncDto) {
    const memberId = requireMember(u)
    if (!(await hasHealthConsent(this.prisma, u.sub))) throw new ForbiddenException('Turn on health-data consent in Settings before syncing a device')
    const days = cleanDays(dto.days)
    await this.prisma.$transaction(days.map((d) => {
      const row = { steps: d.steps ?? null, sleepMinutes: d.sleepMinutes ?? null, restingHr: d.restingHr ?? null, activeKcal: d.activeKcal ?? null }
      return this.prisma.wearableDaily.upsert({
        where: { memberId_date_source: { memberId, date: dateOnly(d.date), source: dto.source } },
        create: { memberId, date: dateOnly(d.date), source: dto.source, ...row },
        update: row,
      })
    }))
    // keep the step counter on the Today screen in step with the device
    const todayRow = days.find((d) => d.date === istToday())
    await this.audit.record(u, 'wearables.sync', 'MemberProfile', memberId, { source: dto.source, days: days.length })
    return { saved: days.length, skipped: dto.days.length - days.length, todaySteps: todayRow?.steps ?? null }
  }

  /** Daily device data, newest last. Members see their own; staff their members (same rules as insights). */
  @Get()
  async list(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string, @Query('days') days = '30') {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    const n = Math.min(90, Math.max(1, parseInt(days, 10) || 30))
    const rows = await this.prisma.wearableDaily.findMany({ where: { memberId: id, date: { gte: dateOnly(shift(istToday(), -n + 1)) } }, orderBy: [{ date: 'asc' }, { source: 'asc' }] })
    return rows.map((r) => ({ date: isoDay(r.date), source: r.source, steps: r.steps, sleepMinutes: r.sleepMinutes, restingHr: r.restingHr, activeKcal: r.activeKcal, syncedAt: r.syncedAt }))
  }

  /** Erase device data (all sources, or one). Members only, for themselves. */
  @Delete()
  async erase(@CurrentUser() u: AuthUser, @Query('source') source?: string) {
    const memberId = requireMember(u)
    const { count } = await this.prisma.wearableDaily.deleteMany({ where: { memberId, ...(source ? { source } : {}) } })
    await this.audit.record(u, 'wearables.erase', 'MemberProfile', memberId, { source: source ?? 'all', count })
    return { deleted: count }
  }
}

@Module({ controllers: [WearablesController] })
export class WearablesModule {}
