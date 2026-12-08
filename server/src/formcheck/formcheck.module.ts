import { BadRequestException, Body, Controller, Get, Module, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { CurrentUser, requireMember, type AuthUser } from '../common/auth.decorators'
import { dateOnly, isoDay, istToday } from '../common/util'
import { assertCanAccessMember } from '../members/access'

/** Same ids as web/src/lib/formEngine.ts and mobile/lib/domain/form_engine.dart. */
export const FORM_EXERCISES = ['squat', 'pushup', 'lunge', 'rdl', 'press', 'curl', 'lateral', 'bridge', 'plank'] as const
export const FORM_FAULTS = ['depth', 'tempo', 'chest', 'hips', 'torso', 'knees', 'arch', 'lockout', 'swing', 'high', 'pause', 'sag', 'pike'] as const

export class FormSessionDto {
  @IsOptional() @IsDateString() date?: string
  @IsIn(FORM_EXERCISES) exercise: (typeof FORM_EXERCISES)[number]
  @IsInt() @Min(0) @Max(500) reps: number
  @IsInt() @Min(0) @Max(500) goodReps: number
  @IsOptional() @IsNumber() @Min(0) @Max(60) avgTempoS?: number
  @IsOptional() @IsInt() @Min(0) @Max(3600) holdS?: number
  @IsOptional() @IsString() @MaxLength(20) @IsIn(FORM_FAULTS) topFault?: string
}

export function checkSession(d: FormSessionDto) {
  if (d.goodReps > d.reps) throw new BadRequestException('goodReps cannot exceed reps')
  if (d.exercise === 'plank' ? !(d.holdS && d.holdS > 0) : d.reps < 1) throw new BadRequestException('Empty session')
  const date = (d.date ?? istToday()).slice(0, 10)
  if (date > istToday()) throw new BadRequestException('Date is in the future')
  return date
}

@ApiTags('form-check')
@ApiBearerAuth()
@Controller('form-sessions')
export class FormCheckController {
  constructor(private readonly prisma: PrismaService) {}

  /** Save a camera form-check summary (counts and the main fault only — no video or images). */
  @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: FormSessionDto) {
    const memberId = requireMember(u)
    const date = checkSession(dto)
    return this.prisma.formSession.create({
      data: { memberId, date: dateOnly(date), exercise: dto.exercise, reps: dto.reps, goodReps: dto.goodReps, avgTempoS: dto.avgTempoS ?? null, holdS: dto.holdS ?? 0, topFault: dto.topFault ?? null },
    })
  }

  /** Recent sessions, newest first. Members see their own; trainers their members; admins their branch. */
  @Get()
  async list(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string, @Query('limit') limit = '30') {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    const rows = await this.prisma.formSession.findMany({ where: { memberId: id }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: Math.min(100, Math.max(1, parseInt(limit, 10) || 30)) })
    return rows.map((r) => ({ ...r, date: isoDay(r.date) }))
  }
}

@Module({ controllers: [FormCheckController] })
export class FormCheckModule {}
