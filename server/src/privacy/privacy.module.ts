import { BadRequestException, Body, Controller, Delete, Get, Headers, Ip, Module } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Equals, IsString } from 'class-validator'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../common/prisma.service'
import { StorageService } from '../common/storage.service'
import { AuditService } from '../common/audit.service'
import { RedisService } from '../common/redis.service'
import { revokedKey, tokenTtlSeconds } from '../common/jwt.guard'
import { CurrentUser, type AuthUser } from '../common/auth.decorators'

export class DeleteAccountDto {
  /** Must be the word DELETE — a deliberate, typed confirmation. */
  @IsString() @Equals('DELETE') confirm: string
}

/** Consent kinds shown in the privacy centre, newest record wins. */
export const PRIVACY_CONSENTS = ['HEALTH_DATA', 'PHOTOS', 'AI_PROCESSING', 'MARKETING', 'WHATSAPP', 'GUARDIAN', 'TERMS', 'PRIVACY'] as const

/**
 * Privacy centre (Phase 6, DPDP Act 2023): consent overview, data export (right to access) and account erasure.
 * Consents are changed through POST /api/members/me/consents (recorded with time, IP and user agent).
 */
@ApiTags('privacy')
@ApiBearerAuth()
@Controller('privacy')
export class PrivacyController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly audit: AuditService, private readonly redis: RedisService) {}

  @Get('consents')
  async consents(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.consentRecord.findMany({ where: { userId: u.sub }, orderBy: { createdAt: 'desc' } })
    const out: Record<string, { granted: boolean; at: Date } | null> = {}
    for (const k of PRIVACY_CONSENTS) {
      const r = rows.find((x) => x.kind === k)
      out[k] = r ? { granted: r.granted, at: r.createdAt } : null
    }
    // AI processing defaults to on until withdrawn; marketing to off until given
    return { ...out, AI_PROCESSING: out.AI_PROCESSING ?? { granted: true, at: null }, MARKETING: out.MARKETING ?? { granted: false, at: null } }
  }

  /** Everything we hold about the caller, as JSON (photos as storage keys). */
  @Get('export')
  async export(@CurrentUser() u: AuthUser, @Ip() ip: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub }, select: { id: true, name: true, phone: true, email: true, lang: true, branchId: true, createdAt: true, consents: true, notifications: { where: { channel: 'IN_APP' } } } })
    // A token issued before onboarding has no memberId; look the profile up so nothing is left behind.
    const memberId = u.memberId ?? (await this.prisma.memberProfile.findUnique({ where: { userId: u.sub }, select: { id: true } }))?.id
    const member = memberId ? await this.prisma.memberProfile.findUnique({
      where: { id: memberId },
      include: {
        memberships: true, payments: true, bookings: true, attendance: true, workouts: true, meals: true, body: true, photos: true, aiPlans: true, challenges: true, records: true, mealPlans: true,
        health: true, badges: true, checkins: true, wearables: true, formSessions: true, transfers: true, stories: true, rsvps: true, dietPlans: true,
        threads: { include: { messages: true } },
      },
    }) : null
    const water = memberId ? await this.prisma.waterLog.findMany({ where: { memberId } }) : []
    await this.audit.record(u, 'privacy.export', 'User', u.sub, undefined, ip)
    return { exportedAt: new Date().toISOString(), notice: 'Your FitCognix data (DPDP Act 2023, right to access).', user, member, water }
  }

  /**
   * Erases the account. Health, fitness, photo, message and AI data are deleted; the user row is anonymised and
   * deactivated; payments and invoices stay (GST law, 8 years) with name and phone removed from the profile.
   */
  @Delete('account')
  async remove(@CurrentUser() u: AuthUser, @Body() dto: DeleteAccountDto, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    if (dto.confirm !== 'DELETE') throw new BadRequestException('Type DELETE to confirm')
    // A token issued before onboarding has no memberId; look the profile up so nothing is left behind.
    const memberId = u.memberId ?? (await this.prisma.memberProfile.findUnique({ where: { userId: u.sub }, select: { id: true } }))?.id
    const photos = memberId ? await this.prisma.progressPhoto.findMany({ where: { memberId }, select: { storageKey: true } }) : []
    await this.prisma.$transaction(async (tx) => {
      if (memberId) {
        const m = { memberId }
        await tx.bodyMetric.deleteMany({ where: m })
        await tx.progressPhoto.deleteMany({ where: m })
        await tx.mealLog.deleteMany({ where: m })
        await tx.waterLog.deleteMany({ where: m })
        await tx.workoutLog.deleteMany({ where: m })
        await tx.personalRecord.deleteMany({ where: m })
        await tx.healthQuestionnaire.deleteMany({ where: m })
        await tx.readinessCheckin.deleteMany({ where: m })
        await tx.wearableDaily.deleteMany({ where: m })
        await tx.formSession.deleteMany({ where: m })
        await tx.aiPlan.deleteMany({ where: m })
        await tx.mealPlan.deleteMany({ where: m })
        await tx.successStory.deleteMany({ where: m })
        await tx.eventRsvp.deleteMany({ where: m })
        await tx.challengeEntry.deleteMany({ where: m })
        await tx.messageThread.deleteMany({ where: m })
        await tx.dietitianPlan.deleteMany({ where: m })
        await tx.booking.updateMany({ where: { memberId, status: { in: ['BOOKED', 'WAITLISTED'] } }, data: { status: 'CANCELLED' } })
        await tx.membership.updateMany({ where: { memberId, status: { in: ['ACTIVE', 'FROZEN', 'PENDING'] } }, data: { status: 'CANCELLED' } })
        await tx.memberProfile.update({ where: { id: memberId }, data: { parq: Prisma.DbNull, doctorFlag: false, dob: null, targetKcal: null, targetProtein: null, guardianConsent: false, trainerId: null, dietitianId: null } })
      }
      await tx.deviceToken.deleteMany({ where: { userId: u.sub } })
      await tx.notification.deleteMany({ where: { userId: u.sub } })
      await tx.user.update({ where: { id: u.sub }, data: { name: 'Deleted member', phone: null, email: null, active: false, deletedAt: new Date() } })
    })
    await this.redis.set(revokedKey(u.sub), '1', tokenTtlSeconds())
    for (const p of photos) await this.storage.remove(p.storageKey).catch(() => undefined)
    await this.audit.record(u, 'privacy.delete', 'User', u.sub, { photos: photos.length, ua: ua?.slice(0, 120) }, ip)
    return { deleted: true, kept: 'GST invoices and payment records (8 years, as the law requires)' }
  }
}

@Module({ controllers: [PrivacyController] })
export class PrivacyModule {}
