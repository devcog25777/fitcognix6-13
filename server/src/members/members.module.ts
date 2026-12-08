import { BadRequestException, Body, Controller, Get, Headers, Injectable, Ip, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator'
import type { ConsentKind, Goal, Diet, Lang, Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, Permit, requireMember, type AuthUser } from '../common/auth.decorators'
import { ageOn, bmi, dateOnly, DAY, istToday, isMinor, PROGRAMME_FOR, targets } from '../common/util'
import { AuthModule, AuthService } from '../auth/auth.module'
import { assertCanAccessMember } from './access'

const GOALS = ['FAT_LOSS', 'WEIGHT_GAIN', 'STRENGTH', 'BODYBUILDING', 'TRANSFORMATION', 'GENERAL'] as const
const DIETS = ['VEGAN', 'VEG', 'EGG', 'NONVEG'] as const
const LANGS = ['EN', 'HI', 'KN'] as const
const LEVELS = ['beginner', 'intermediate', 'advanced'] as const
const CONSENTS = ['TERMS', 'PRIVACY', 'HEALTH_DATA', 'PARQ', 'PHOTOS', 'GUARDIAN', 'WHATSAPP', 'AI_PROCESSING', 'MARKETING'] as const

export class GuardianDto {
  @IsString() @Length(2, 80) name: string
  @Matches(/^\+91[6-9]\d{9}$/) phone: string
  @IsString() @Length(2, 30) relation: string
}

export class ConsentsDto {
  @IsBoolean() terms: boolean
  @IsBoolean() privacy: boolean
  /** Consent to process health data (DPDP Act 2023: sensitive personal data). */
  @IsBoolean() healthData: boolean
  @IsOptional() @IsBoolean() photos?: boolean
  @IsOptional() @IsBoolean() whatsapp?: boolean
}

export class OnboardDto {
  @IsString() @Length(2, 80) name: string
  @IsIn(['male', 'female', 'other']) gender: 'male' | 'female' | 'other'
  @IsDateString() dob: string
  @IsNumber() @Min(100) @Max(230) heightCm: number
  @IsNumber() @Min(25) @Max(300) weightKg: number
  @IsIn(GOALS) goal: Goal
  @IsIn(LEVELS) level: string
  @IsIn(DIETS) diet: Diet
  @IsOptional() @IsIn(LANGS) lang?: Lang
  @IsOptional() @IsString() branchCode?: string
  /** PAR-Q style answers, e.g. { heart: false, chestPain: false, … }. Any true sets doctorFlag. */
  @IsObject() parq: Record<string, boolean>
  @ValidateNested() @Type(() => ConsentsDto) consents: ConsentsDto
  /** Required for members under 18 before they can pay or get AI plans. */
  @IsOptional() @ValidateNested() @Type(() => GuardianDto) guardian?: GuardianDto
  @IsOptional() @IsString() @Length(4, 20) referralCode?: string
}

export class UpdateSelfDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string
  @IsOptional() @IsIn(['male', 'female', 'other']) gender?: string
  @IsOptional() @IsDateString() dob?: string
  @IsOptional() @IsNumber() @Min(100) @Max(230) heightCm?: number
  @IsOptional() @IsIn(GOALS) goal?: Goal
  @IsOptional() @IsIn(LEVELS) level?: string
  @IsOptional() @IsIn(DIETS) diet?: Diet
  @IsOptional() @IsIn(LANGS) lang?: Lang
  @IsOptional() @IsInt() @Min(4) @Max(20) waterGoal?: number
  @IsOptional() @IsInt() @Min(1200) @Max(5000) targetKcal?: number
  @IsOptional() @IsInt() @Min(30) @Max(300) targetProtein?: number
  @IsOptional() @IsString() programmeId?: string
}

export class HealthDto {
  @IsObject() answers: Record<string, boolean>
  @IsOptional() @IsString() @Length(0, 1000) notes?: string
}

export class ConsentDto {
  @IsIn(CONSENTS) kind: ConsentKind
  @IsBoolean() granted: boolean
  @IsOptional() @ValidateNested() @Type(() => GuardianDto) guardian?: GuardianDto
}

export class StaffUpdateMemberDto {
  @IsOptional() @IsIn(GOALS) goal?: Goal
  @IsOptional() @IsInt() @Min(1200) @Max(5000) targetKcal?: number
  @IsOptional() @IsInt() @Min(30) @Max(300) targetProtein?: number
  @IsOptional() @IsString() programmeId?: string
  @IsOptional() @IsIn(LEVELS) level?: string
}

const memberInclude = {
  user: { select: { id: true, name: true, phone: true, email: true, lang: true, branchId: true } },
  memberships: { include: { plan: true }, orderBy: { endsOn: 'desc' as const }, take: 3 },
  trainer: { include: { user: { select: { name: true } } } },
} satisfies Prisma.MemberProfileInclude

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly auth: AuthService) {}

  async profile(memberId: string) {
    const m = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, include: { ...memberInclude, body: { orderBy: { date: 'desc' }, take: 1 } } })
    if (!m) throw new NotFoundException()
    const consents = await this.prisma.consentRecord.findMany({ where: { userId: m.userId }, orderBy: { createdAt: 'desc' } })
    const latest: Record<string, boolean> = {}
    for (const c of consents) if (!(c.kind in latest)) latest[c.kind] = c.granted
    const current = m.memberships.find((x) => x.status === 'ACTIVE' || x.status === 'FROZEN') ?? m.memberships[0] ?? null
    const minor = m.dob ? isMinor(m.dob) : m.isMinor
    return {
      ...m,
      age: m.dob ? ageOn(m.dob) : null,
      isMinor: minor,
      needsGuardianConsent: minor && !m.guardianConsent,
      latestWeightKg: m.body[0]?.weightKg ?? null,
      bmi: m.body[0] ? bmi(m.body[0].weightKg, m.heightCm) : null,
      consents: latest,
      membership: current,
      qr: current ? `FCX:${m.memberCode}:${current.endsOn.toISOString().slice(0, 10)}` : null,
    }
  }

  private async nextMemberCode(branchCode: string) {
    const n = await this.prisma.memberProfile.count()
    for (let i = 0; i < 20; i++) {
      const code = `${branchCode}-${10001 + n + i}`
      if (!(await this.prisma.memberProfile.findUnique({ where: { memberCode: code } }))) return code
    }
    return `${branchCode}-${Date.now().toString(36).toUpperCase()}`
  }

  async onboard(u: AuthUser, dto: OnboardDto, ip?: string, ua?: string) {
    if (!dto.consents.terms || !dto.consents.privacy || !dto.consents.healthData) throw new BadRequestException('Terms, privacy and health-data consent are required to create a profile')
    const dob = dateOnly(dto.dob)
    const age = ageOn(dob)
    if (age < 10 || age > 100) throw new BadRequestException('Check the date of birth')
    const minor = age < 18
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub }, include: { member: true, branch: true } })
    const branch = dto.branchCode ? await this.prisma.branch.findUnique({ where: { code: dto.branchCode } }) : user.branch
    if (!branch) throw new BadRequestException('Unknown branch')
    const doctorFlag = Object.values(dto.parq).some(Boolean)
    const t = targets(dto.gender, dto.weightKg, dto.heightCm, age, dto.goal)
    const programmeId = PROGRAMME_FOR[dto.goal]?.[dto.level]
    const programme = programmeId ? await this.prisma.programme.findUnique({ where: { id: programmeId } }) : null
    const guardianOk = !minor || !!dto.guardian

    const referrer = dto.referralCode ? await this.prisma.memberProfile.findUnique({ where: { referralCode: dto.referralCode.toUpperCase() } }) : null
    if (dto.referralCode && !referrer) throw new BadRequestException('Referral code not found')

    const data = {
      branchId: branch.id, gender: dto.gender, dob, heightCm: dto.heightCm, goal: dto.goal, level: dto.level, diet: dto.diet,
      targetKcal: t.targetKcal, targetProtein: t.targetProtein, doctorFlag, parq: dto.parq, isMinor: minor, guardianConsent: guardianOk && minor,
      programmeId: programme?.id ?? null, onboardedAt: new Date(),
    }
    const member = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.sub }, data: { name: dto.name.trim(), branchId: branch.id, ...(dto.lang ? { lang: dto.lang } : {}) } })
      const m = user.member
        ? await tx.memberProfile.update({ where: { id: user.member.id }, data })
        : await tx.memberProfile.create({
            data: { ...data, userId: u.sub, memberCode: await this.nextMemberCode(branch.code), referralCode: `FCX${Math.random().toString(36).slice(2, 8).toUpperCase()}`, referredById: referrer?.id },
          })
      await tx.healthQuestionnaire.create({ data: { memberId: m.id, answers: dto.parq, doctorFlag } })
      const today = dateOnly(istToday())
      await tx.bodyMetric.upsert({
        where: { memberId_date: { memberId: m.id, date: today } },
        create: { memberId: m.id, date: today, weightKg: dto.weightKg, bmi: bmi(dto.weightKg, dto.heightCm) },
        update: { weightKg: dto.weightKg, bmi: bmi(dto.weightKg, dto.heightCm) },
      })
      const c = dto.consents
      const consentRows: { kind: ConsentKind; granted: boolean }[] = [
        { kind: 'TERMS', granted: c.terms }, { kind: 'PRIVACY', granted: c.privacy }, { kind: 'HEALTH_DATA', granted: c.healthData }, { kind: 'PARQ', granted: true },
        ...(c.photos !== undefined ? [{ kind: 'PHOTOS' as const, granted: c.photos }] : []),
        ...(c.whatsapp !== undefined ? [{ kind: 'WHATSAPP' as const, granted: c.whatsapp }] : []),
      ]
      await tx.consentRecord.createMany({ data: consentRows.map((r) => ({ ...r, userId: u.sub, ip, userAgent: ua?.slice(0, 200) })) })
      if (minor && dto.guardian) {
        await tx.consentRecord.create({ data: { userId: u.sub, kind: 'GUARDIAN', granted: true, guardianName: dto.guardian.name, guardianPhone: dto.guardian.phone, relation: dto.guardian.relation, ip, userAgent: ua?.slice(0, 200) } })
      }
      if (referrer && referrer.id !== m.id && !user.member) await tx.referral.create({ data: { referrerId: referrer.id, refereeId: m.id } })
      return m
    })
    await this.audit.record(u, 'member.onboard', 'MemberProfile', member.id, { doctorFlag, minor, guardian: !!dto.guardian }, ip)
    const auth = await this.auth.issue(u.sub)
    return { token: auth.token, user: auth.user, profile: await this.profile(member.id) }
  }

  async updateSelf(u: AuthUser, dto: UpdateSelfDto) {
    const memberId = requireMember(u)
    const { name, lang, dob, ...rest } = dto
    if (name || lang) await this.prisma.user.update({ where: { id: u.sub }, data: { ...(name ? { name } : {}), ...(lang ? { lang } : {}) } })
    const extra: Prisma.MemberProfileUncheckedUpdateInput = {}
    if (dob) {
      extra.dob = dateOnly(dob)
      extra.isMinor = isMinor(dateOnly(dob))
    }
    await this.prisma.memberProfile.update({ where: { id: memberId }, data: { ...rest, ...extra } })
    return this.profile(memberId)
  }

  async health(u: AuthUser, dto: HealthDto, ip?: string) {
    const memberId = requireMember(u)
    const doctorFlag = Object.values(dto.answers).some(Boolean)
    await this.prisma.$transaction([
      this.prisma.healthQuestionnaire.create({ data: { memberId, answers: dto.answers, doctorFlag, notes: dto.notes } }),
      this.prisma.memberProfile.update({ where: { id: memberId }, data: { parq: dto.answers, doctorFlag } }),
      this.prisma.consentRecord.create({ data: { userId: u.sub, kind: 'PARQ', granted: true, ip } }),
    ])
    await this.audit.record(u, 'member.health', 'MemberProfile', memberId, { doctorFlag }, ip)
    return { doctorFlag, message: doctorFlag ? 'Please check with your doctor before training hard. Your trainer has been told.' : 'All clear. Train well!' }
  }

  async consent(u: AuthUser, dto: ConsentDto, ip?: string, ua?: string) {
    if (dto.kind === 'GUARDIAN' && dto.granted && !dto.guardian) throw new BadRequestException('Guardian name, phone and relation are required')
    const row = await this.prisma.consentRecord.create({
      data: { userId: u.sub, kind: dto.kind, granted: dto.granted, guardianName: dto.guardian?.name, guardianPhone: dto.guardian?.phone, relation: dto.guardian?.relation, ip, userAgent: ua?.slice(0, 200) },
    })
    // Withdrawing health-data consent erases synced device data (DPDP: stop processing, delete on withdrawal).
    if (dto.kind === 'HEALTH_DATA' && !dto.granted && u.memberId) await this.prisma.wearableDaily.deleteMany({ where: { memberId: u.memberId } })
    if (dto.kind === 'GUARDIAN' && u.memberId) await this.prisma.memberProfile.update({ where: { id: u.memberId }, data: { guardianConsent: dto.granted } })
    // Withdrawing photo consent takes story photos down (Phase 6).
    if (dto.kind === 'PHOTOS' && !dto.granted && u.memberId) await this.prisma.successStory.updateMany({ where: { memberId: u.memberId }, data: { consentPhotos: false } })
    await this.audit.record(u, 'consent.' + dto.kind.toLowerCase(), 'ConsentRecord', row.id, { granted: dto.granted }, ip)
    return row
  }
}

@ApiTags('members')
@ApiBearerAuth()
@Controller('members')
export class MembersController {
  constructor(private readonly prisma: PrismaService, private readonly svc: MembersService, private readonly audit: AuditService) {}

  /** Staff list. Trainers see their own members; front desk/admin see their branch scope. */
  @Permit('members.read') @Get()
  async list(
    @CurrentUser() u: AuthUser,
    @Query('branch') branch?: string,
    @Query('q') q?: string,
    @Query('trainerId') trainerId?: string,
    @Query('inactiveDays') inactiveDays?: string,
    @Query('expiringDays') expiringDays?: string,
  ) {
    const where: Prisma.MemberProfileWhereInput = { ...branchScope(u, branch) }
    if (u.role === 'TRAINER') where.trainerId = u.trainerId
    else if (trainerId) where.trainerId = trainerId
    if (q) where.OR = [{ user: { name: { contains: q, mode: 'insensitive' } } }, { user: { phone: { contains: q } } }, { memberCode: { contains: q.toUpperCase() } }]
    if (expiringDays) where.memberships = { some: { status: 'ACTIVE', endsOn: { gte: new Date(), lte: new Date(Date.now() + Number(expiringDays) * DAY) } } }
    const members = await this.prisma.memberProfile.findMany({
      where,
      include: { user: { select: { name: true, phone: true } }, memberships: { orderBy: { endsOn: 'desc' }, take: 1, include: { plan: { select: { name: true } } } }, attendance: { orderBy: { checkedIn: 'desc' }, take: 1 } },
      orderBy: { user: { name: 'asc' } },
      take: 2000,
    })
    if (!inactiveDays) return members
    const cutoff = Date.now() - Number(inactiveDays) * DAY
    return members.filter((m) => !m.attendance[0] || m.attendance[0].checkedIn.getTime() < cutoff)
  }

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.svc.profile(requireMember(u))
  }

  /** First-run profile + PAR-Q + consents. Returns a fresh token that carries memberId. */
  @Post('me/onboard')
  onboard(@CurrentUser() u: AuthUser, @Body() dto: OnboardDto, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.svc.onboard(u, dto, ip, ua)
  }

  @Patch('me')
  update(@CurrentUser() u: AuthUser, @Body() dto: UpdateSelfDto) {
    return this.svc.updateSelf(u, dto)
  }

  /** Re-take the health questionnaire. */
  @Post('me/health')
  health(@CurrentUser() u: AuthUser, @Body() dto: HealthDto, @Ip() ip: string) {
    return this.svc.health(u, dto, ip)
  }

  @Get('me/consents')
  consents(@CurrentUser() u: AuthUser) {
    return this.prisma.consentRecord.findMany({ where: { userId: u.sub }, orderBy: { createdAt: 'desc' } })
  }

  /** Grant or withdraw a consent. kind=GUARDIAN with guardian details records parental consent for under-18 members. */
  @Post('me/consents')
  consent(@CurrentUser() u: AuthUser, @Body() dto: ConsentDto, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.svc.consent(u, dto, ip, ua)
  }

  @Get('me/referrals')
  async referrals(@CurrentUser() u: AuthUser) {
    const m = await this.prisma.memberProfile.findUniqueOrThrow({ where: { id: requireMember(u) }, select: { referralCode: true } })
    const list = await this.prisma.referral.findMany({ where: { referrerId: u.memberId }, orderBy: { createdAt: 'desc' } })
    return { code: m.referralCode, rewardDays: Number(process.env.REFERRAL_REWARD_DAYS ?? 15), referrals: list }
  }

  @Get(':id')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await assertCanAccessMember(this.prisma, u, id)
    const p = await this.svc.profile(id)
    const health = await this.prisma.healthQuestionnaire.findFirst({ where: { memberId: id }, orderBy: { createdAt: 'desc' } })
    return { ...p, latestHealth: health }
  }

  /** Trainer/admin: change goal, targets, programme, level. */
  @Permit('members.write') @Patch(':id')
  async staffUpdate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: StaffUpdateMemberDto) {
    await assertCanAccessMember(this.prisma, u, id, { write: true })
    const row = await this.prisma.memberProfile.update({ where: { id }, data: dto })
    await this.audit.record(u, 'member.update', 'MemberProfile', id, dto as Record<string, unknown>)
    return row
  }
}

@Module({ imports: [AuthModule], controllers: [MembersController], providers: [MembersService], exports: [MembersService] })
export class MembersModule {}
