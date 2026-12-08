import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, MinLength } from 'class-validator'
import type { Diet, Goal, Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { CurrentUser, Permit, type AuthUser } from '../common/auth.decorators'
import { assertCanAccessMember } from '../members/access'
import { NotificationsService } from '../notifications/notifications.module'
import { detectRedFlags, guardOutput } from '../ai/safety'

const GOALS = ['FAT_LOSS', 'WEIGHT_GAIN', 'STRENGTH', 'BODYBUILDING', 'TRANSFORMATION', 'GENERAL'] as const
const DIETS = ['VEGAN', 'VEG', 'EGG', 'NONVEG'] as const
const LEVELS = ['beginner', 'intermediate', 'advanced'] as const
/** Below this a diet plan needs a doctor or registered dietitian, not a library template. */
export const MIN_KCAL = 1200

export class TemplateDto {
  @IsIn(['workout', 'diet']) kind: 'workout' | 'diet'
  @IsString() @Length(4, 120) title: string
  @IsOptional() @IsString() @Length(0, 280) summary?: string
  @IsArray() @ArrayMinSize(1) @IsIn(GOALS, { each: true }) goals: Goal[]
  @IsIn(LEVELS) level: string
  @IsOptional() @IsIn(DIETS) diet?: Diet
  @IsOptional() @IsInt() @Min(MIN_KCAL) @Max(6000) kcal?: number
  @IsOptional() @IsInt() @Min(1) @Max(7) daysPerWeek?: number
  @IsString() @MinLength(40) content: string
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) tags?: string[]
  /** Share with every branch (owner / admin only) */
  @IsOptional() @IsBoolean() allBranches?: boolean
}
export class UpdateTemplateDto {
  @IsOptional() @IsString() @Length(4, 120) title?: string
  @IsOptional() @IsString() @Length(0, 280) summary?: string
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsIn(GOALS, { each: true }) goals?: Goal[]
  @IsOptional() @IsIn(LEVELS) level?: string
  @IsOptional() @IsIn(DIETS) diet?: Diet
  @IsOptional() @IsInt() @Min(MIN_KCAL) @Max(6000) kcal?: number
  @IsOptional() @IsInt() @Min(1) @Max(7) daysPerWeek?: number
  @IsOptional() @IsString() @MinLength(40) content?: string
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) tags?: string[]
}
export class AssignDto {
  @IsString() memberId: string
  @IsOptional() @IsString() @Length(0, 500) note?: string
}
export class FromPlanDto {
  @IsOptional() @IsString() @Length(4, 120) title?: string
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsIn(GOALS, { each: true }) goals?: Goal[]
  @IsOptional() @IsIn(LEVELS) level?: string
}

/** Library content must be safe to hand to any member: no medicine names/doses, no red-flag advice. */
export function screenTemplate(content: string) {
  const { redacted } = guardOutput(content)
  if (redacted) throw new BadRequestException('Library plans cannot name or dose medicines. Remove that part and refer the member to a doctor.')
  return detectRedFlags(content)
}

@Injectable()
export class LibraryService {
  constructor(private readonly prisma: PrismaService) {}

  scope(u: AuthUser): Prisma.PlanTemplateWhereInput {
    if (u.role === 'OWNER') return {}
    return { OR: [{ branchId: null }, { branchId: { in: [u.branchId, ...(u.branches ?? [])] } }] }
  }

  async get(u: AuthUser, id: string) {
    const t = await this.prisma.planTemplate.findFirst({ where: { id, ...this.scope(u) } })
    if (!t) throw new NotFoundException('Plan not found')
    return t
  }

  canEdit(u: AuthUser, t: { authorId: string | null; branchId: string | null }) {
    if (u.role === 'OWNER' || u.role === 'ADMIN' || u.role === 'MANAGER') return true
    return !!u.trainerId && t.authorId === u.trainerId
  }
}

@ApiTags('library')
@ApiBearerAuth()
@Controller('library')
export class LibraryController {
  constructor(private readonly prisma: PrismaService, private readonly svc: LibraryService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  /** Browse the trainer-approved plan library. Staff only; members receive plans by assignment. */
  @Permit('plans.assign') @Get()
  list(@CurrentUser() u: AuthUser, @Query('kind') kind?: string, @Query('goal') goal?: string, @Query('level') level?: string, @Query('diet') diet?: string, @Query('q') q?: string) {
    return this.prisma.planTemplate.findMany({
      where: {
        active: true, ...this.svc.scope(u),
        ...(kind ? { kind } : {}), ...(goal ? { goals: { has: goal.toUpperCase() as Goal } } : {}), ...(level ? { level } : {}), ...(diet ? { diet: diet.toUpperCase() as Diet } : {}),
        ...(q ? { AND: [{ OR: [{ title: { contains: q, mode: 'insensitive' } }, { summary: { contains: q, mode: 'insensitive' } }, { tags: { has: q.toLowerCase() } }] }] } : {}),
      },
      orderBy: [{ uses: 'desc' }, { createdAt: 'desc' }],
      include: { author: { select: { id: true, user: { select: { name: true } } } } },
    })
  }

  @Permit('plans.assign') @Get(':id')
  one(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.get(u, id)
  }

  /** A trainer writes a plan straight into the library. */
  @Permit('plans.review') @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: TemplateDto) {
    if (dto.kind === 'diet' && !dto.diet) throw new BadRequestException('Diet plans need a diet type')
    screenTemplate(dto.content)
    if (dto.allBranches && u.role !== 'OWNER' && u.role !== 'ADMIN') throw new ForbiddenException('Only an admin or owner can share a plan with every branch')
    const { allBranches, ...data } = dto
    const t = await this.prisma.planTemplate.create({ data: { ...data, tags: (dto.tags ?? []).map((x) => x.toLowerCase()), branchId: allBranches ? null : u.branchId, authorId: u.trainerId ?? null } })
    await this.audit.record(u, 'library.create', 'PlanTemplate', t.id)
    return t
  }

  /** Turn an APPROVED AI plan into a reusable template. */
  @Permit('plans.review') @Post('from-plan/:aiPlanId')
  async fromPlan(@CurrentUser() u: AuthUser, @Param('aiPlanId') aiPlanId: string, @Body() dto: FromPlanDto) {
    const p = await this.prisma.aiPlan.findUnique({ where: { id: aiPlanId }, include: { member: { select: { id: true, goal: true, level: true } } } })
    if (!p) throw new NotFoundException('Plan not found')
    await assertCanAccessMember(this.prisma, u, p.memberId, { write: true })
    if (p.review !== 'APPROVED') throw new BadRequestException('Approve the plan before adding it to the library')
    if (p.kind !== 'workout' && p.kind !== 'diet') throw new BadRequestException('Only workout and diet plans can go in the library')
    const content = p.content.replace(/^> .*\n\n/, '')
    screenTemplate(content)
    const t = await this.prisma.planTemplate.create({
      data: {
        kind: p.kind, title: dto.title ?? p.title, summary: 'Approved from an AI draft.', goals: dto.goals ?? [p.member.goal], level: dto.level ?? p.member.level,
        content, tags: ['ai draft', 'approved'], branchId: u.branchId, authorId: u.trainerId ?? p.reviewerId, sourcePlanId: p.id, uses: 1,
      },
    })
    await this.audit.record(u, 'library.from_plan', 'PlanTemplate', t.id, { aiPlanId })
    return t
  }

  @Permit('plans.review') @Patch(':id')
  async edit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateTemplateDto) {
    const t = await this.svc.get(u, id)
    if (!this.svc.canEdit(u, t)) throw new ForbiddenException('Only the author or an admin can edit this plan')
    if (dto.content) screenTemplate(dto.content)
    const row = await this.prisma.planTemplate.update({ where: { id }, data: { ...dto, ...(dto.tags ? { tags: dto.tags.map((x) => x.toLowerCase()) } : {}) } })
    await this.audit.record(u, 'library.edit', 'PlanTemplate', id)
    return row
  }

  /** Archive (soft delete) — members who already have the plan keep it. */
  @Permit('plans.review') @Delete(':id')
  async archive(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const t = await this.svc.get(u, id)
    if (!this.svc.canEdit(u, t)) throw new ForbiddenException('Only the author or an admin can archive this plan')
    await this.audit.record(u, 'library.archive', 'PlanTemplate', id)
    return this.prisma.planTemplate.update({ where: { id }, data: { active: false } })
  }

  /**
   * Assign to a member. Creates an AiPlan already APPROVED by the assigning trainer (provider
   * "library"), activates it as the member's meal plan for diet templates, and notifies the member.
   */
  @Permit('plans.assign') @Post(':id/assign')
  async assign(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AssignDto) {
    const t = await this.svc.get(u, id)
    if (!t.active) throw new BadRequestException('This plan is archived')
    const m = await assertCanAccessMember(this.prisma, u, dto.memberId, { write: true })
    const header = '> From the FitCognix plan library — approved by your trainer.'
    const plan = await this.prisma.$transaction(async (tx) => {
      const p = await tx.aiPlan.create({
        data: {
          memberId: m.id, kind: t.kind, title: t.title, content: `${header}\n\n${t.content}${dto.note ? `\n\nTrainer note: ${dto.note}` : ''}`,
          provider: 'library', model: t.id, review: 'APPROVED', reviewerId: u.trainerId ?? t.authorId, reviewedAt: new Date(), reviewNote: dto.note,
        },
      })
      if (t.kind === 'diet') {
        await tx.mealPlan.updateMany({ where: { memberId: m.id, active: true }, data: { active: false } })
        await tx.mealPlan.create({ data: { memberId: m.id, title: t.title, days: { text: t.content } as Prisma.InputJsonValue, source: 'library', aiPlanId: p.id, createdById: u.sub } })
      }
      await tx.planTemplate.update({ where: { id: t.id }, data: { uses: { increment: 1 } } })
      return p
    })
    await this.notify.notify(m.userId, { template: 'plan_assigned', title: 'New plan from your trainer', body: `Your trainer assigned "${t.title}". Open the app to start.`, params: [t.title] })
    await this.audit.record(u, 'library.assign', 'PlanTemplate', t.id, { memberId: m.id, aiPlanId: plan.id })
    return plan
  }
}

@Module({ controllers: [LibraryController], providers: [LibraryService], exports: [LibraryService] })
export class LibraryModule {}
