import { Body, Controller, Get, Injectable, Module, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { CurrentUser, requireMember, type AuthUser } from '../common/auth.decorators'
import { dateOnly, istToday } from '../common/util'
import { assertCanAccessMember } from '../members/access'
import { AiModule } from '../ai/ai.module'
import { AiService } from '../ai/ai.service'
import { PLAN_DISCLAIMER, type Lang } from '../ai/safety'
import { buildInsights, reportPrompt, shift, suggestOverload, type GoalKey, type InsightInput, type IWorkout } from './engine'

export class CheckinDto {
  @IsOptional() @IsDateString() date?: string
  @IsNumber() @Min(0) @Max(14) sleepH: number
  @IsInt() @Min(1) @Max(5) soreness: number
  @IsInt() @Min(1) @Max(5) energy: number
  @IsInt() @Min(1) @Max(5) stress: number
  @IsOptional() @IsString() @Length(0, 280) note?: string
}
export class ReportDto {
  @IsOptional() @IsIn(['en', 'hi', 'kn']) lang?: Lang
}

const ds = (d: Date) => d.toISOString().slice(0, 10)

@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Loads 8 weeks of a member's logs into the shape the pure engine expects. */
  async input(memberId: string): Promise<{ inp: InsightInput; level: string; name: string; programme: { days: unknown } | null }> {
    const today = istToday()
    const from = dateOnly(shift(today, -60))
    const [m, workouts, meals, water, body, checkins, exercises, wearables] = await Promise.all([
      this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId }, include: { programme: true, user: { select: { name: true } } } }),
      this.prisma.workoutLog.findMany({ where: { memberId, date: { gte: from } }, orderBy: { date: 'asc' } }),
      this.prisma.mealLog.findMany({ where: { memberId, date: { gte: from } } }),
      this.prisma.waterLog.findMany({ where: { memberId, date: { gte: from } } }),
      this.prisma.bodyMetric.findMany({ where: { memberId, date: { gte: from } }, orderBy: { date: 'asc' } }),
      this.prisma.readinessCheckin.findMany({ where: { memberId, date: { gte: from } }, orderBy: { date: 'asc' } }),
      this.prisma.exercise.findMany({ select: { id: true, muscle: true } }),
      this.prisma.wearableDaily.findMany({ where: { memberId, date: { gte: dateOnly(shift(today, -28)) } }, orderBy: { date: 'asc' } }),
    ])
    const foodIds = [...new Set(meals.map((x) => x.foodId).filter((x): x is string => !!x))]
    const foods = Object.fromEntries((await this.prisma.food.findMany({ where: { id: { in: foodIds } } })).map((f) => [f.id, f]))
    const byDay: Record<string, { kcal: number; protein: number }> = {}
    for (const ml of meals) {
      const f = ml.foodId ? foods[ml.foodId] : null
      const kcal = (f?.kcal ?? ml.kcal ?? 0) * ml.qty
      const protein = (f?.protein ?? ml.protein ?? 0) * ml.qty
      const d = (byDay[ds(ml.date)] ??= { kcal: 0, protein: 0 })
      d.kcal += kcal
      d.protein += protein
    }
    const inp: InsightInput = {
      today,
      goal: m.goal.toLowerCase() as GoalKey,
      plannedPerWeek: m.programme?.perWeek ?? 4,
      targetKcal: m.targetKcal ?? 2000,
      targetProtein: m.targetProtein ?? 100,
      waterGoal: m.waterGoal,
      workouts: workouts.map((w) => ({ date: ds(w.date), minutes: w.minutes, entries: (w.entries as unknown as IWorkout['entries']) ?? [] })),
      nutrition: Object.entries(byDay).map(([date, v]) => ({ date, ...v })),
      water: Object.fromEntries(water.map((w) => [ds(w.date), w.glasses])),
      body: body.map((b) => ({ date: ds(b.date), weightKg: b.weightKg, waistCm: b.waistCm ?? undefined })),
      checkins: checkins.map((c) => ({ date: ds(c.date), sleepH: c.sleepH, soreness: c.soreness, energy: c.energy, stress: c.stress })),
      wearables: wearables.map((w) => ({ date: ds(w.date), steps: w.steps ?? undefined, sleepH: w.sleepMinutes != null ? Math.round(w.sleepMinutes / 6) / 10 : undefined, restingHr: w.restingHr ?? undefined, activeKcal: w.activeKcal ?? undefined, source: w.source })),
      muscleOf: Object.fromEntries(exercises.map((e) => [e.id, e.muscle])),
    }
    return { inp, level: m.level, name: m.user?.name ?? 'Member', programme: m.programme }
  }

  async bundle(memberId: string) {
    const { inp, level } = await this.input(memberId)
    return buildInsights(inp, level as 'beginner' | 'intermediate' | 'advanced')
  }
}

@ApiTags('insights')
@ApiBearerAuth()
@Controller('insights')
export class InsightsController {
  constructor(private readonly prisma: PrismaService, private readonly svc: InsightsService, private readonly ai: AiService) {}

  private async target(u: AuthUser, memberId?: string) {
    return memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
  }

  /**
   * Progress intelligence: 8-week series, consistency score, training load (acute:chronic),
   * readiness and recovery tips, automatic difficulty advice, weekly sets per muscle, body trend vs goal.
   * Members see their own; trainers see their assigned members; admins their branch.
   */
  @Get()
  async get(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    return this.svc.bundle(await this.target(u, memberId))
  }

  /** Next weight × reps for every exercise in the member's programme (double progression, no AI). */
  @Get('overload')
  async overload(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = await this.target(u, memberId)
    const { inp, programme } = await this.svc.input(id)
    const days = (programme?.days as { name: string; items: { ex: string; sets: number; reps: string }[] }[] | undefined) ?? []
    const ex = Object.fromEntries((await this.prisma.exercise.findMany({ select: { id: true, muscle: true, equipment: true } })).map((e) => [e.id, e]))
    return days.map((d) => ({ day: d.name, items: d.items.map((it) => ({ ex: it.ex, target: `${it.sets}×${it.reps}`, hint: suggestOverload(it, inp.workouts, ex[it.ex]) })) }))
  }

  /** Daily readiness check-in; one per day (upsert). */
  @Post('checkin')
  checkin(@CurrentUser() u: AuthUser, @Body() dto: CheckinDto) {
    const memberId = requireMember(u)
    const date = dateOnly(dto.date ?? istToday())
    const data = { sleepH: dto.sleepH, soreness: dto.soreness, energy: dto.energy, stress: dto.stress, note: dto.note }
    return this.prisma.readinessCheckin.upsert({ where: { memberId_date: { memberId, date } }, create: { memberId, date, ...data }, update: data })
  }

  @Get('checkins')
  async checkins(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = await this.target(u, memberId)
    return this.prisma.readinessCheckin.findMany({ where: { memberId: id }, orderBy: { date: 'desc' }, take: 60 })
  }

  /**
   * AI-written progress report. The model only narrates the computed numbers (the prompt forbids
   * inventing figures), the safety layer screens the output, and it is saved as an AiPlan of kind
   * "report" that stays PENDING until the trainer signs it off.
   */
  @Post('report')
  async report(@CurrentUser() u: AuthUser, @Body() dto: ReportDto) {
    const memberId = requireMember(u)
    const { inp, level, name } = await this.svc.input(memberId)
    const b = buildInsights(inp, level as 'beginner' | 'intermediate' | 'advanced')
    const lang = dto.lang ?? 'en'
    const r = await this.ai.complete('plan', [{ role: 'user', content: reportPrompt(name.split(' ')[0], inp.goal, b, { kcal: inp.targetKcal, protein: inp.targetProtein }, lang) }],
      { maxTokens: 900, temperature: 0.4, userId: u.sub, branchId: u.branchId, lang })
    const plan = await this.prisma.aiPlan.create({
      data: { memberId, kind: 'report', title: `Progress report · ${inp.today}`, content: `> ${PLAN_DISCLAIMER}\n\n${r.text}`, provider: r.provider, model: r.model, review: 'PENDING', flags: r.flags },
    })
    return { report: plan, insights: b, safetyNote: r.safetyNote, attempts: r.attempts }
  }
}

@Module({ imports: [AiModule], controllers: [InsightsController], providers: [InsightsService], exports: [InsightsService] })
export class InsightsModule {}
