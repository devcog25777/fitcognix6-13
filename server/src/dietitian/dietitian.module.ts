import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import type { Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, inBranchScope, Permit, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY } from '../common/util'
import { NotificationsService } from '../notifications/notifications.module'
import { dietPlanProblems } from '../community/engine'

export class DietPlanDto {
  @IsString() memberId: string
  @IsString() @Length(3, 120) title: string
  @IsInt() @Min(800) @Max(5000) kcal: number
  @IsInt() @Min(20) @Max(400) protein: number
  @IsString() @Length(20, 8000) content: string
}
export class AssignDietitianDto {
  @IsString() memberId: string
  /** User id of a DIETITIAN, or empty to unassign. */
  @IsOptional() @IsString() dietitianUserId?: string
}
export class ActiveDto {
  @IsBoolean() active: boolean
}

/**
 * Dietitian role (Phase 6): sees the food logs of members assigned to them and writes diet plans that members
 * see as "Dietitian plan". Plans must be ≥ 1,200 kcal and food-only (no medicines or dosages).
 * Owners / admins / managers may also write plans and assign dietitians within their branch scope.
 */
@ApiTags('dietitian')
@ApiBearerAuth()
@Controller('dietitian')
export class DietitianController {
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService, private readonly audit: AuditService) {}

  private memberWhere(u: AuthUser): Prisma.MemberProfileWhereInput {
    return u.role === 'DIETITIAN' ? { dietitianId: u.sub } : branchScope(u)
  }

  private async assertMember(u: AuthUser, memberId: string) {
    const m = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, select: { id: true, userId: true, branchId: true, dietitianId: true, dob: true, isMinor: true } })
    if (!m) throw new NotFoundException('Member not found')
    if (u.role === 'DIETITIAN' ? m.dietitianId !== u.sub : !inBranchScope(u, m.branchId)) throw new ForbiddenException('Not your member')
    return m
  }

  /** Assigned members with 7-day food-log averages. */
  @Permit('diet.write') @Get('members')
  async members(@CurrentUser() u: AuthUser) {
    const since = new Date(Date.now() - 7 * DAY)
    const rows = await this.prisma.memberProfile.findMany({
      where: this.memberWhere(u), take: 300, orderBy: { user: { name: 'asc' } },
      select: { id: true, memberCode: true, branchId: true, targetKcal: true, targetProtein: true, diet: true, isMinor: true, user: { select: { name: true } }, meals: { where: { date: { gte: since } }, select: { date: true, foodId: true, qty: true, kcal: true, protein: true } }, dietPlans: { where: { active: true }, select: { id: true, title: true } } },
    })
    const ids = [...new Set(rows.flatMap((r) => r.meals.map((x) => x.foodId)).filter(Boolean) as string[])]
    const foods = new Map((ids.length ? await this.prisma.food.findMany({ where: { id: { in: ids } }, select: { id: true, kcal: true, protein: true } }) : []).map((f) => [f.id, f]))
    const per = (x: { foodId: string | null; qty: number; kcal: number | null; protein: number | null }, k: 'kcal' | 'protein') => ((x.foodId ? foods.get(x.foodId)?.[k] : x[k]) ?? 0) * x.qty
    return rows.map(({ meals, ...m }) => {
      const days = new Set(meals.map((x) => x.date.toISOString().slice(0, 10))).size
      const kcal = meals.reduce((a, x) => a + per(x, 'kcal'), 0)
      const protein = meals.reduce((a, x) => a + per(x, 'protein'), 0)
      return { ...m, loggedDays7: days, avgKcal: days ? Math.round(kcal / days) : null, avgProtein: days ? Math.round(protein / days) : null }
    })
  }

  @Permit('diet.write') @Get('members/:id/meals')
  async meals(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('days') days = '7') {
    await this.assertMember(u, id)
    const since = new Date(Date.now() - Math.min(60, Number(days) || 7) * DAY)
    return this.prisma.mealLog.findMany({ where: { memberId: id, date: { gte: since } }, orderBy: [{ date: 'desc' }, { slot: 'asc' }] })
  }

  @Permit('diet.write') @Post('plans')
  async write(@CurrentUser() u: AuthUser, @Body() dto: DietPlanDto) {
    const m = await this.assertMember(u, dto.memberId)
    const problems = dietPlanProblems(dto.kcal, dto.content)
    if (problems.length) throw new BadRequestException(problems.join(' '))
    const [, plan] = await this.prisma.$transaction([
      this.prisma.dietitianPlan.updateMany({ where: { memberId: m.id, active: true }, data: { active: false } }),
      this.prisma.dietitianPlan.create({ data: { memberId: m.id, dietitianId: u.sub, title: dto.title.trim(), kcal: dto.kcal, protein: dto.protein, content: dto.content.trim() } }),
    ])
    await this.notify.notify(m.userId, { template: 'diet_plan', title: 'New dietitian plan', body: `Your dietitian wrote “${plan.title}”. Open Nutrition → Weekly plan.`, params: [plan.title], channels: ['IN_APP', 'PUSH'] })
    await this.audit.record(u, 'diet.plan', 'DietitianPlan', plan.id, { memberId: m.id, kcal: dto.kcal })
    return plan
  }

  @Permit('diet.write') @Patch('plans/:id')
  async toggle(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ActiveDto) {
    const p = await this.prisma.dietitianPlan.findUnique({ where: { id } })
    if (!p) throw new NotFoundException()
    await this.assertMember(u, p.memberId)
    if (dto.active) await this.prisma.dietitianPlan.updateMany({ where: { memberId: p.memberId, active: true }, data: { active: false } })
    return this.prisma.dietitianPlan.update({ where: { id }, data: { active: dto.active } })
  }

  /** Staff: a member's plans. Member: their own (GET /dietitian/plans/me). */
  @Permit('diet.write') @Get('plans')
  async plans(@CurrentUser() u: AuthUser, @Query('memberId') memberId: string) {
    if (!memberId) throw new BadRequestException('memberId is required')
    await this.assertMember(u, memberId)
    return this.prisma.dietitianPlan.findMany({ where: { memberId }, orderBy: { createdAt: 'desc' } })
  }

  /** The member's active "Dietitian plan" (null when none). */
  @Get('plans/me')
  async mine(@CurrentUser() u: AuthUser) {
    return this.prisma.dietitianPlan.findFirst({ where: { memberId: requireMember(u), active: true }, orderBy: { createdAt: 'desc' }, include: { dietitian: { select: { name: true } } } })
  }

  /** Branch admins assign (or unassign) a member's dietitian. */
  @Permit('members.assign') @Post('assign')
  async assign(@CurrentUser() u: AuthUser, @Body() dto: AssignDietitianDto) {
    const m = await this.prisma.memberProfile.findUnique({ where: { id: dto.memberId }, select: { id: true, branchId: true } })
    if (!m) throw new NotFoundException('Member not found')
    if (!inBranchScope(u, m.branchId)) throw new ForbiddenException('Member is in another branch')
    if (dto.dietitianUserId) {
      const d = await this.prisma.user.findUnique({ where: { id: dto.dietitianUserId }, select: { role: true, active: true } })
      if (!d || d.role !== 'DIETITIAN' || !d.active) throw new BadRequestException('Not an active dietitian')
    }
    return this.prisma.memberProfile.update({ where: { id: m.id }, data: { dietitianId: dto.dietitianUserId || null }, select: { id: true, dietitianId: true } })
  }
}

@Module({ controllers: [DietitianController] })
export class DietitianModule {}
