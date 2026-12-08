import { Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Put, Query, Req } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import type { Request } from 'express'
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, MinLength } from 'class-validator'
import type { Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, Permit, Public, requireMember, type AuthUser } from '../common/auth.decorators'
import { isMinor } from '../common/util'
import { NotificationsService } from '../notifications/notifications.module'
import { AiService, type Msg } from './ai.service'
import { PLAN_DISCLAIMER, type Lang } from './safety'

export class CompleteDto {
  @IsIn(['chat', 'plan', 'vision']) task: 'chat' | 'plan' | 'vision'
  /** OpenAI-style messages; content may be a string or [{type:'text'},{type:'image_url'}] parts. */
  @IsArray() @ArrayMaxSize(40) messages: Msg[]
  @IsOptional() @IsInt() @Min(16) @Max(4000) maxTokens?: number
  @IsOptional() @IsNumber() @Min(0) @Max(1.5) temperature?: number
  @IsOptional() @IsIn(['en', 'hi', 'kn']) lang?: Lang
}
export class SavePlanDto {
  @IsIn(['workout', 'diet']) kind: 'workout' | 'diet'
  @IsString() @Length(3, 120) title: string
  @IsString() @MinLength(20) content: string
  @IsString() provider: string
  @IsString() model: string
}
export class GeneratePlanDto {
  @IsIn(['workout', 'diet']) kind: 'workout' | 'diet'
  /** Extra wishes, e.g. "home workouts, 30 min, no jumping" */
  @IsOptional() @IsString() @Length(0, 500) notes?: string
  @IsOptional() @IsIn(['en', 'hi', 'kn']) lang?: Lang
}
export class ReviewDto {
  @IsIn(['APPROVED', 'CHANGES_REQUESTED']) review: 'APPROVED' | 'CHANGES_REQUESTED'
  @IsOptional() @IsString() @Length(0, 1000) note?: string
  /** Optional trainer-edited content that replaces the AI draft. */
  @IsOptional() @IsString() @MinLength(20) content?: string
}
export class OrderDto {
  @IsArray() @IsString({ each: true }) order: string[]
  @IsOptional() @IsArray() @IsString({ each: true }) disabled?: string[]
}

/** Phase 6: a member who withdrew AI_PROCESSING consent gets no AI processing (default on until withdrawn). */
export async function assertAiConsent(prisma: PrismaService, userId: string) {
  const c = await prisma.consentRecord.findFirst({ where: { userId, kind: 'AI_PROCESSING' }, orderBy: { createdAt: 'desc' } })
  if (c && !c.granted) throw new ForbiddenException('AI processing is switched off in your privacy settings')
}

const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'Hindi (Devanagari)', kn: 'Kannada (Kannada script)' }

@ApiTags('ai')
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService, private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  /** Coach gateway. Requires a token unless AI_GATEWAY_PUBLIC=true (demo). Returns text + safety flags + localised safety note. */
  @Public() @Throttle({ default: { limit: Number(process.env.AI_RATE_PER_MIN ?? 20), ttl: 60_000 } }) @Post('complete')
  async complete(@Req() req: Request, @Body() dto: CompleteDto) {
    let user: AuthUser | undefined
    const token = String(req.headers.authorization ?? '').replace(/^Bearer /, '')
    if (token) user = await this.jwt.verifyAsync<AuthUser>(token).catch(() => undefined)
    if (!user && process.env.AI_GATEWAY_PUBLIC !== 'true') throw new ForbiddenException('Sign in required')
    if (user) await assertAiConsent(this.prisma, user.sub)
    return this.ai.complete(dto.task, dto.messages, { maxTokens: dto.maxTokens, temperature: dto.temperature, userId: user?.sub, branchId: user?.branchId, lang: dto.lang })
  }

  /** Writes a workout or diet plan draft from the member's profile. Saved as review=PENDING for the trainer. */
  @ApiBearerAuth() @Post('plans/generate')
  async generate(@CurrentUser() u: AuthUser, @Body() dto: GeneratePlanDto) {
    const memberId = requireMember(u)
    const m = await this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId }, include: { user: true, body: { orderBy: { date: 'desc' }, take: 1 }, programme: true } })
    const minor = m.dob ? isMinor(m.dob) : m.isMinor
    if (minor && !m.guardianConsent) throw new ForbiddenException('AI plans for members under 18 need a parent or guardian’s consent first')
    // Phase 6: under-18 diet plans come only from a trainer or dietitian (trainer-approved), never an AI draft
    if (minor && dto.kind === 'diet') throw new ForbiddenException('Diet plans for members under 18 come from your trainer or dietitian — AI diet drafts are switched off')
    await assertAiConsent(this.prisma, u.sub)
    const lang = dto.lang ?? (m.user.lang.toLowerCase() as Lang)
    const ctx = [
      `Gender ${m.gender}, height ${m.heightCm} cm, weight ${m.body[0]?.weightKg ?? '?'} kg, goal ${m.goal}, level ${m.level}, diet ${m.diet}.`,
      `Targets ${m.targetKcal ?? '?'} kcal, ${m.targetProtein ?? '?'} g protein.`,
      m.doctorFlag ? 'Health questionnaire flagged: keep intensity moderate and say to get doctor clearance first.' : '',
      m.programme ? `Current programme: ${m.programme.name}.` : '',
      dto.notes ? `Member wishes: ${dto.notes}` : '',
    ].filter(Boolean).join('\n')
    const ask = dto.kind === 'workout'
      ? 'Write a 4-week workout plan: days per week, exercises with sets × reps and rest, progression each week, warm-up and cool-down. Use markdown headings and lists.'
      : 'Write a 7-day Indian meal plan (breakfast, lunch, snack, dinner) using local foods, with approximate kcal and protein per day, hitting the targets. Use markdown.'
    const r = await this.ai.complete('plan', [
      { role: 'system', content: `Answer in ${LANG_NAME[lang]}. Member profile:\n${ctx}` },
      { role: 'user', content: ask },
    ], { userId: u.sub, branchId: u.branchId, maxTokens: 2000, lang })
    const title = `${dto.kind === 'workout' ? '4-week workout plan' : '7-day meal plan'} · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
    const plan = await this.prisma.aiPlan.create({
      data: { memberId, kind: dto.kind, title, content: `> ${PLAN_DISCLAIMER}\n\n${r.text}`, provider: r.provider, model: r.model, review: 'PENDING', flags: r.flags },
    })
    return { plan, provider: r.providerName, safetyNote: r.safetyNote }
  }

  /** Saves a plan the client generated (web coach). Always PENDING until a trainer approves. */
  @ApiBearerAuth() @Post('plans')
  save(@CurrentUser() u: AuthUser, @Body() dto: SavePlanDto) {
    return this.prisma.aiPlan.create({ data: { ...dto, memberId: requireMember(u), review: 'PENDING' } })
  }

  @ApiBearerAuth() @Get('plans')
  async plans(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    if (u.role === 'MEMBER' || !memberId) return this.prisma.aiPlan.findMany({ where: { memberId: requireMember(u) }, orderBy: { createdAt: 'desc' } })
    return this.prisma.aiPlan.findMany({ where: { memberId, member: u.role === 'TRAINER' ? { trainerId: u.trainerId } : branchScope(u) }, orderBy: { createdAt: 'desc' } })
  }

  /** Trainer approves or sends back an AI plan. An approved diet plan becomes the member's active meal plan. */
  @ApiBearerAuth() @Permit('plans.review') @Patch('plans/:id/review')
  async review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ReviewDto) {
    const plan = await this.prisma.aiPlan.findUnique({ where: { id }, include: { member: true } })
    if (!plan) throw new NotFoundException()
    if (u.role === 'TRAINER' && plan.member.trainerId !== u.trainerId) throw new ForbiddenException('Not your member')
    const content = dto.content ?? plan.content
    const approved = dto.review === 'APPROVED'
    const row = await this.prisma.aiPlan.update({
      where: { id },
      data: { review: dto.review, reviewNote: dto.note, reviewerId: u.trainerId, reviewedAt: new Date(), content: approved ? content.replace(/^> .*Reviewed by trainer: pending.*\n\n/, '> Reviewed and approved by your FitCognix trainer.\n\n') : content },
    })
    if (approved && plan.kind === 'diet') {
      await this.prisma.mealPlan.updateMany({ where: { memberId: plan.memberId, active: true }, data: { active: false } })
      await this.prisma.mealPlan.create({ data: { memberId: plan.memberId, title: plan.title, days: { text: row.content } as Prisma.InputJsonValue, source: 'ai', aiPlanId: plan.id, createdById: u.sub } })
    }
    await this.notify.notify(plan.member.userId, {
      template: approved ? 'plan_approved' : 'plan_changes', title: approved ? 'Plan approved' : 'Plan needs changes',
      body: approved ? `Your trainer approved "${plan.title}". You're good to start.` : `Your trainer sent back "${plan.title}"${dto.note ? `: ${dto.note}` : '.'}`, params: [plan.title],
    })
    await this.audit.record(u, 'ai.plan.review', 'AiPlan', id, { review: dto.review })
    return row
  }

  @ApiBearerAuth() @Permit('ai.admin') @Get('providers')
  providers() {
    return this.ai.status()
  }

  /** Admin: set failover order and disabled providers without a redeploy. */
  @ApiBearerAuth() @Permit('ai.admin') @Put('providers/order')
  async order(@CurrentUser() u: AuthUser, @Body() dto: OrderDto) {
    const r = await this.ai.setOrder(dto.order, dto.disabled ?? [], u.sub)
    await this.audit.record(u, 'ai.order', 'AppSetting', 'ai.order', { order: dto.order, disabled: dto.disabled })
    return r
  }

  /** Admin: set the vision (food photo) chain separately from the text chain. */
  @ApiBearerAuth() @Permit('ai.admin') @Put('providers/vision-order')
  async visionOrder(@CurrentUser() u: AuthUser, @Body() dto: OrderDto) {
    const r = await this.ai.setOrder(dto.order, dto.disabled ?? [], u.sub, 'vision')
    await this.audit.record(u, 'ai.visionOrder', 'AppSetting', 'ai.visionOrder', { order: dto.order, disabled: dto.disabled })
    return r
  }

  /** Admin: send a short test prompt to one provider (ignores cool-down). */
  @ApiBearerAuth() @Permit('ai.admin') @Post('providers/:id/test')
  async test(@Param('id') id: string) {
    try {
      const r = await this.ai.complete('chat', [{ role: 'user', content: 'Reply with the single word: ready' }], { maxTokens: 20, only: id })
      await this.ai.clearCooldown(id)
      return { ok: true, text: r.text.slice(0, 80), ms: r.attempts[0]?.ms }
    } catch (e) {
      const resp = (e as { getResponse?: () => { attempts?: unknown[] } }).getResponse?.()
      return { ok: false, attempts: resp?.attempts ?? [], error: (e as Error).message }
    }
  }

  @ApiBearerAuth() @Permit('ai.admin') @Post('providers/cooldowns/clear')
  async clear() {
    await this.ai.clearCooldown()
    return this.ai.status()
  }
}

@Module({ controllers: [AiController], providers: [AiService], exports: [AiService] })
export class AiModule {}
