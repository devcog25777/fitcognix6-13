import { BadRequestException, Body, Controller, Get, HttpException, Injectable, Ip, Logger, Module, Post, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator'
import { createHash, randomInt, timingSafeEqual } from 'crypto'
import { PrismaService } from '../common/prisma.service'
import { RedisService } from '../common/redis.service'
import { AuditService } from '../common/audit.service'
import { CurrentUser, Public, type AuthUser } from '../common/auth.decorators'
import { emailSender, smsSender } from './otp-senders'

const PHONE = /^\+91[6-9]\d{9}$/

export class RequestOtpDto {
  /** Indian mobile in E.164, e.g. +919845012345. Give phone or email. */
  @IsOptional() @Matches(PHONE, { message: 'Use an Indian mobile number like +919845012345' }) phone?: string
  @IsOptional() @IsEmail() email?: string
}

export class VerifyOtpDto extends RequestOtpDto {
  @IsString() @Length(6, 6) code: string
  /** Used only when this login creates a new account. */
  @IsOptional() @IsString() @Length(2, 80) name?: string
  /** Branch code (HBL, HBG, DWD) for a new account; defaults to the first branch. */
  @IsOptional() @IsString() branchCode?: string
}

export class AuthUserDto {
  id: string
  name: string
  role: string
  branchId: string
  phone?: string | null
  email?: string | null
  memberId?: string
  trainerId?: string
  onboarded: boolean
}

export class AuthResultDto {
  token: string
  isNew: boolean
  user: AuthUserDto
}

export class OtpSentDto {
  sent: boolean
  channel: 'sms' | 'email'
  ttlSeconds: number
  /** Only when OTP_DEV_ECHO=true outside production. */
  devCode?: string
}

const TTL = Number(process.env.OTP_TTL_SECONDS ?? 300)
const hash = (id: string, code: string) => createHash('sha256').update(`${id}:${code}:${process.env.JWT_SECRET ?? ''}`).digest()

@Injectable()
export class AuthService {
  private readonly log = new Logger('Auth')
  private readonly sms = smsSender()
  private readonly mail = emailSender()
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly jwt: JwtService, private readonly audit: AuditService) {}

  private identity(dto: RequestOtpDto) {
    if (dto.phone && dto.email) throw new BadRequestException('Send phone or email, not both')
    if (dto.phone) return { id: dto.phone, channel: 'sms' as const }
    if (dto.email) return { id: dto.email.trim().toLowerCase(), channel: 'email' as const }
    throw new BadRequestException('phone or email is required')
  }

  async requestOtp(dto: RequestOtpDto): Promise<OtpSentDto> {
    const { id, channel } = this.identity(dto)
    const sent = await this.redis.incr(`otp:rate:${id}`, 600)
    if (sent > Number(process.env.OTP_MAX_PER_10MIN ?? 5)) throw new HttpException('Too many OTP requests. Try again in 10 minutes.', 429)
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    await this.redis.set(`otp:${id}`, hash(id, code).toString('hex'), TTL)
    await this.redis.del(`otp:tries:${id}`)
    try {
      await (channel === 'sms' ? this.sms : this.mail).send(id, code, Math.round(TTL / 60))
    } catch (e) {
      this.log.error(`OTP delivery failed via ${(channel === 'sms' ? this.sms : this.mail).id}: ${(e as Error).message}`)
      throw new HttpException('Could not send the code right now. Try again shortly.', 502)
    }
    const echo = process.env.OTP_DEV_ECHO === 'true' && process.env.NODE_ENV !== 'production'
    return { sent: true, channel, ttlSeconds: TTL, ...(echo ? { devCode: code } : {}) }
  }

  async verifyOtp(dto: VerifyOtpDto, ip?: string): Promise<AuthResultDto> {
    const { id, channel } = this.identity(dto)
    const stored = await this.redis.get(`otp:${id}`)
    const tries = await this.redis.incr(`otp:tries:${id}`, TTL)
    if (!stored || tries > 5) throw new UnauthorizedException('Code expired. Request a new one.')
    if (!timingSafeEqual(Buffer.from(stored, 'hex'), hash(id, dto.code))) throw new UnauthorizedException('Wrong code')
    await this.redis.del(`otp:${id}`)
    await this.redis.del(`otp:tries:${id}`)

    let user = await this.prisma.user.findUnique({ where: channel === 'sms' ? { phone: id } : { email: id } })
    const isNew = !user
    if (!user) {
      const branch = await this.prisma.branch.findFirst({ where: dto.branchCode ? { code: dto.branchCode } : { active: true }, orderBy: { createdAt: 'asc' } })
      if (!branch) throw new BadRequestException('Unknown branch')
      user = await this.prisma.user.create({ data: { phone: channel === 'sms' ? id : null, email: channel === 'email' ? id : null, name: dto.name?.trim() || 'New member', branchId: branch.id } })
    }
    if (!user.active) throw new UnauthorizedException('This account is disabled. Contact the front desk.')
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    const result = await this.issue(user.id)
    await this.audit.record({ sub: user.id, role: user.role, branchId: user.branchId }, isNew ? 'auth.signup' : 'auth.login', 'User', user.id, { channel }, ip)
    return { ...result, isNew }
  }

  /** Signs a token with the user's current role, branch scope and profile ids. */
  async issue(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { member: true, trainer: true } })
    if (user.deletedAt) throw new UnauthorizedException('This account has been deleted')
    const payload: AuthUser = {
      sub: user.id, role: user.role, branchId: user.branchId, memberId: user.member?.id, trainerId: user.trainer?.id,
      ...(user.extraBranchIds.length ? { branches: user.extraBranchIds } : {}),
    }
    return {
      token: await this.jwt.signAsync(payload),
      user: {
        id: user.id, name: user.name, role: user.role, branchId: user.branchId, phone: user.phone, email: user.email,
        memberId: user.member?.id, trainerId: user.trainer?.id, onboarded: !!user.member?.onboardedAt || user.role !== 'MEMBER',
      },
    }
  }
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Sends a 6-digit code by SMS (phone) or email. */
  @Public() @Throttle({ default: { limit: Number(process.env.OTP_RATE_PER_MIN ?? 5), ttl: 60_000 } }) @Post('otp/request')
  request(@Body() dto: RequestOtpDto): Promise<OtpSentDto> {
    return this.auth.requestOtp(dto)
  }

  /** Verifies the code and returns a JWT. Creates the account on first login. */
  @Public() @Throttle({ default: { limit: Number(process.env.OTP_RATE_PER_MIN ?? 5) * 2, ttl: 60_000 } }) @Post('otp/verify')
  verify(@Body() dto: VerifyOtpDto, @Ip() ip: string): Promise<AuthResultDto> {
    return this.auth.verifyOtp(dto, ip)
  }

  /** Re-issues the token with fresh claims (call after onboarding or a role change). */
  @ApiBearerAuth() @Post('refresh')
  async refresh(@CurrentUser() u: AuthUser): Promise<AuthResultDto> {
    return { ...(await this.auth.issue(u.sub)), isNew: false }
  }

  @ApiBearerAuth() @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user
  }
}

@Module({ controllers: [AuthController], providers: [AuthService], exports: [AuthService] })
export class AuthModule {}
