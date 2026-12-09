import { Controller, Get, Module } from '@nestjs/common'
import { API_VERSION } from './common/version'
import { ConfigModule } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ScheduleModule } from '@nestjs/schedule'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { ApiTags } from '@nestjs/swagger'
import { CommonModule } from './common/common.module'
import { JwtAuthGuard } from './common/jwt.guard'
import { RolesGuard } from './common/roles.guard'
import { Public } from './common/auth.decorators'
import { PrismaService } from './common/prisma.service'
import { AuthModule } from './auth/auth.module'
import { BranchesModule } from './branches/branches.module'
import { MembersModule } from './members/members.module'
import { TrainersModule } from './trainers/trainers.module'
import { ClassesModule } from './classes/classes.module'
import { PaymentsModule } from './payments/payments.module'
import { AttendanceModule } from './attendance/attendance.module'
import { WorkoutsModule } from './workouts/workouts.module'
import { NutritionModule } from './nutrition/nutrition.module'
import { ProgressModule } from './progress/progress.module'
import { AiModule } from './ai/ai.module'
import { NotificationsModule } from './notifications/notifications.module'
import { CommunityModule } from './community/community.module'
import { ReportsModule } from './reports/reports.module'
import { InsightsModule } from './insights/insights.module'
import { LibraryModule } from './library/library.module'
import { WearablesModule } from './wearables/wearables.module'
import { FormCheckModule } from './formcheck/formcheck.module'
import { FranchiseModule } from './franchise/franchise.module'
import { MessagingModule } from './messaging/messaging.module'
import { PrivacyModule } from './privacy/privacy.module'
import { DietitianModule } from './dietitian/dietitian.module'
import { BroadcastsModule } from './notifications/broadcasts'
import { razorpayConfigured } from './payments/razorpay'

@ApiTags('health')
@Controller()
class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness + which optional integrations are switched on (no secrets). */
  @Public() @Get('health')
  async health() {
    let db = false
    try {
      await this.prisma.$queryRaw`SELECT 1`
      db = true
    } catch {
      db = false
    }
    return {
      ok: true, db, version: API_VERSION, time: new Date().toISOString(),
      features: {
        razorpay: razorpayConfigured() ? 'live' : 'test-stub', sms: process.env.SMS_PROVIDER || 'console', email: process.env.EMAIL_PROVIDER || 'console',
        storage: process.env.STORAGE_DRIVER || 'local', notify: process.env.NOTIFY_CHANNELS || 'console', aiGatewayPublic: process.env.AI_GATEWAY_PUBLIC === 'true',
      },
    }
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN ?? 120) }]),
    CommonModule,
    NotificationsModule,
    CommunityModule,
    AuthModule,
    BranchesModule,
    MembersModule,
    TrainersModule,
    ClassesModule,
    PaymentsModule,
    AttendanceModule,
    WorkoutsModule,
    NutritionModule,
    ProgressModule,
    AiModule,
    ReportsModule,
    InsightsModule,
    LibraryModule,
    WearablesModule,
    FormCheckModule,
    FranchiseModule,
    MessagingModule,
    PrivacyModule,
    DietitianModule,
    BroadcastsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
