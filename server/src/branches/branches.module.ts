import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator'
import type { Role } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { AuditService } from '../common/audit.service'
import { branchScope, CurrentUser, Permit, Public, type AuthUser } from '../common/auth.decorators'
import { ROLE_PERMISSIONS } from '../common/permissions'

export class CreateBranchDto {
  @IsString() @Matches(/^[A-Z0-9]{2,6}$/) code: string
  @IsString() @Length(2, 60) name: string
  @IsString() @Length(2, 60) city: string
  @IsString() @Length(5, 200) address: string
  @IsOptional() @IsString() @Matches(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, { message: 'Invalid GSTIN' }) gstin?: string
  @IsOptional() @IsString() phone?: string
}
export class UpdateBranchDto {
  @IsOptional() @IsString() @Length(2, 60) name?: string
  @IsOptional() @IsString() @Length(5, 200) address?: string
  @IsOptional() @IsString() phone?: string
  @IsOptional() @IsBoolean() active?: boolean
}
export class StaffDto {
  @Matches(/^\+91[6-9]\d{9}$/) phone: string
  @IsString() @Length(2, 80) name: string
  @IsIn(['TRAINER', 'FRONT_DESK', 'MANAGER', 'ADMIN', 'MEMBER']) role: Role
  @IsString() branchId: string
  @IsOptional() @IsArray() @IsString({ each: true }) extraBranchIds?: string[]
  /** Trainer only */
  @IsOptional() @IsString() speciality?: string
}

@ApiTags('branches & staff')
@Controller()
export class BranchesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Public() @Get('branches')
  list() {
    return this.prisma.branch.findMany({ where: { active: true }, select: { id: true, code: true, name: true, city: true, address: true, phone: true }, orderBy: { name: 'asc' } })
  }

  @ApiBearerAuth() @Permit('branches.manage') @Post('branches')
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreateBranchDto) {
    const b = await this.prisma.branch.create({ data: dto })
    await this.audit.record(u, 'branch.create', 'Branch', b.id, { code: b.code })
    return b
  }

  @ApiBearerAuth() @Permit('branches.manage') @Patch('branches/:id')
  update(@Param('id') id: string, @Body() dto: UpdateBranchDto) {
    return this.prisma.branch.update({ where: { id }, data: dto })
  }

  /** The permission matrix (for staff UIs). */
  @ApiBearerAuth() @Get('roles')
  roles() {
    return Object.fromEntries(Object.entries(ROLE_PERMISSIONS).map(([r, s]) => [r, [...s]]))
  }

  @ApiBearerAuth() @Permit('staff.manage') @Get('staff')
  staff(@CurrentUser() u: AuthUser, @Query('branch') branch?: string) {
    return this.prisma.user.findMany({ where: { role: { not: 'MEMBER' }, ...branchScope(u, branch) }, select: { id: true, name: true, phone: true, role: true, branchId: true, extraBranchIds: true, active: true, trainer: true }, orderBy: { name: 'asc' } })
  }

  /** Add or change a staff member. Only the owner can create admins. Audited. */
  @ApiBearerAuth() @Permit('staff.manage') @Post('staff')
  async upsertStaff(@CurrentUser() u: AuthUser, @Body() dto: StaffDto) {
    if ((dto.role === 'ADMIN' || dto.role === 'MANAGER') && u.role !== 'OWNER') throw new BadRequestException('Only the owner can add admins and branch managers')
    if (u.role === 'MANAGER' && dto.branchId !== u.branchId) throw new ForbiddenException('A branch manager only manages staff at their own branch')
    if (dto.role === 'MANAGER' && dto.extraBranchIds?.length) throw new BadRequestException('A branch manager runs exactly one branch')
    const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId } })
    if (!branch) throw new NotFoundException('Branch not found')
    const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } })
    if (existing?.role === 'OWNER') throw new BadRequestException('Cannot change the owner')
    const user = await this.prisma.user.upsert({
      where: { phone: dto.phone },
      create: { phone: dto.phone, name: dto.name, role: dto.role, branchId: dto.branchId, extraBranchIds: dto.extraBranchIds ?? [] },
      update: { name: dto.name, role: dto.role, branchId: dto.branchId, extraBranchIds: dto.extraBranchIds ?? [] },
    })
    if (dto.role === 'TRAINER') {
      await this.prisma.trainerProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, branchId: dto.branchId, speciality: dto.speciality ?? 'General fitness' }, update: { branchId: dto.branchId, ...(dto.speciality ? { speciality: dto.speciality } : {}) } })
    }
    await this.audit.record(u, 'staff.upsert', 'User', user.id, { role: dto.role, previousRole: existing?.role ?? null, branchId: dto.branchId })
    return user
  }

  @ApiBearerAuth() @Permit('audit.read') @Get('audit')
  auditLog(@CurrentUser() u: AuthUser, @Query('action') action?: string, @Query('limit') limit = '100') {
    return this.prisma.auditLog.findMany({ where: { ...(action ? { action: { startsWith: action } } : {}), ...(u.role === 'OWNER' ? {} : { branchId: u.branchId }) }, orderBy: { createdAt: 'desc' }, take: Math.min(1000, Number(limit) || 100) })
  }
}

@Module({ controllers: [BranchesController] })
export class BranchesModule {}
