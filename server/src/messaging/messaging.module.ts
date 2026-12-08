import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsOptional, IsString, Length } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { CurrentUser, inBranchScope, type AuthUser } from '../common/auth.decorators'
import { NotificationsService } from '../notifications/notifications.module'
import { detectRedFlags } from '../ai/safety'

export class OpenThreadDto {
  /** Member side: the staff user (their trainer or dietitian). */
  @IsOptional() @IsString() staffUserId?: string
  /** Staff side: the member profile id. */
  @IsOptional() @IsString() memberId?: string
}
export class SendDto {
  @IsString() @Length(1, 2000) body: string
}

type ThreadRow = { id: string; memberId: string; staffUserId: string; memberUnread: number; staffUnread: number }

/**
 * Trainer–member and dietitian–member messaging (Phase 6). One thread per pair, unread counters on both sides.
 * A member may only talk to their assigned trainer or dietitian; staff only to members assigned to them
 * (front desk / managers / owner are not participants). Member messages run through the safety red-flag detector
 * so the trainer sees chest pain, fainting, injury etc. at a glance.
 */
@ApiTags('messages')
@ApiBearerAuth()
@Controller('messages')
export class MessagingController {
  constructor(private readonly prisma: PrismaService, private readonly notify: NotificationsService) {}

  private side(u: AuthUser, t: ThreadRow): 'member' | 'staff' {
    if (u.memberId && t.memberId === u.memberId) return 'member'
    if (t.staffUserId === u.sub) return 'staff'
    throw new ForbiddenException('Not your conversation')
  }

  /** Is this staff user assigned to the member (their trainer, or their dietitian)? */
  private async assigned(memberId: string, staffUserId: string) {
    const m = await this.prisma.memberProfile.findUnique({ where: { id: memberId }, select: { branchId: true, dietitianId: true, trainer: { select: { userId: true } } } })
    if (!m) throw new NotFoundException('Member not found')
    return m.trainer?.userId === staffUserId || m.dietitianId === staffUserId
  }

  @Get('threads')
  async threads(@CurrentUser() u: AuthUser) {
    const where = u.role === 'MEMBER' ? { memberId: u.memberId ?? '-' } : { staffUserId: u.sub }
    const rows = await this.prisma.messageThread.findMany({
      where, orderBy: { lastMessageAt: 'desc' }, take: 200,
      include: { staff: { select: { id: true, name: true, role: true } }, member: { select: { id: true, memberCode: true, user: { select: { name: true } } } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
    })
    return rows.map(({ messages, ...t }) => ({ ...t, unread: u.role === 'MEMBER' ? t.memberUnread : t.staffUnread, last: messages[0] ?? null }))
  }

  @Get('unread')
  async unread(@CurrentUser() u: AuthUser) {
    const agg = u.role === 'MEMBER'
      ? await this.prisma.messageThread.aggregate({ where: { memberId: u.memberId ?? '-' }, _sum: { memberUnread: true } })
      : await this.prisma.messageThread.aggregate({ where: { staffUserId: u.sub }, _sum: { staffUnread: true } })
    const s = agg._sum as { memberUnread?: number | null; staffUnread?: number | null }
    return { unread: (u.role === 'MEMBER' ? s.memberUnread : s.staffUnread) ?? 0 }
  }

  /** Opens (or returns) the thread for a member–staff pair. */
  @Post('threads')
  async open(@CurrentUser() u: AuthUser, @Body() dto: OpenThreadDto) {
    let memberId: string, staffUserId: string
    if (u.role === 'MEMBER') {
      if (!u.memberId || !dto.staffUserId) throw new BadRequestException('staffUserId is required')
      memberId = u.memberId
      staffUserId = dto.staffUserId
    } else {
      if (!dto.memberId) throw new BadRequestException('memberId is required')
      memberId = dto.memberId
      staffUserId = u.sub
    }
    if (!(await this.assigned(memberId, staffUserId))) throw new ForbiddenException('You can message only your own trainer or dietitian')
    return this.prisma.messageThread.upsert({ where: { memberId_staffUserId: { memberId, staffUserId } }, create: { memberId, staffUserId }, update: {} })
  }

  /** Reads a thread (newest last) and marks the other side's messages read for the caller. */
  @Get('threads/:id')
  async read(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('before') before?: string) {
    const t = await this.prisma.messageThread.findUnique({ where: { id } })
    if (!t) throw new NotFoundException()
    const side = this.side(u, t)
    const [messages] = await Promise.all([
      this.prisma.message.findMany({ where: { threadId: id, ...(before ? { createdAt: { lt: new Date(before) } } : {}) }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.message.updateMany({ where: { threadId: id, fromMember: side === 'staff', readAt: null }, data: { readAt: new Date() } }),
      this.prisma.messageThread.update({ where: { id }, data: side === 'member' ? { memberUnread: 0 } : { staffUnread: 0 } }),
    ])
    return { thread: { ...t, memberUnread: side === 'member' ? 0 : t.memberUnread, staffUnread: side === 'staff' ? 0 : t.staffUnread }, side, messages: messages.reverse() }
  }

  @Post('threads/:id')
  async send(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SendDto) {
    const t = await this.prisma.messageThread.findUnique({ where: { id } })
    if (!t) throw new NotFoundException()
    const side = this.side(u, t)
    // staff must still be assigned (a reassigned trainer loses access to the conversation)
    if (side === 'staff' && !(await this.assigned(t.memberId, u.sub))) throw new ForbiddenException('This member is no longer assigned to you')
    const body = dto.body.trim()
    if (!body) throw new BadRequestException('Empty message')
    const flags = side === 'member' ? detectRedFlags(body) : []
    const [msg] = await this.prisma.$transaction([
      this.prisma.message.create({ data: { threadId: id, fromMember: side === 'member', senderUserId: u.sub, body, flags } }),
      this.prisma.messageThread.update({ where: { id }, data: { lastMessageAt: new Date(), ...(side === 'member' ? { staffUnread: { increment: 1 } } : { memberUnread: { increment: 1 } }) } }),
    ])
    const to = side === 'member' ? t.staffUserId : (await this.prisma.memberProfile.findUnique({ where: { id: t.memberId }, select: { userId: true } }))?.userId
    const from = await this.prisma.user.findUnique({ where: { id: u.sub }, select: { name: true } })
    if (to) await this.notify.notify(to, { template: 'message', title: `${from?.name ?? 'FitCognix'} sent a message`, body: body.slice(0, 140), data: { threadId: id, ...(flags.length ? { flags: flags.join(',') } : {}) }, channels: ['IN_APP', 'PUSH'] })
    return msg
  }
}

/** Owner / branch admins can see which conversations exist (not their content) for safeguarding audits. */
@ApiTags('messages')
@ApiBearerAuth()
@Controller('messages/admin')
export class MessagingAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('threads')
  async list(@CurrentUser() u: AuthUser) {
    if (!['OWNER', 'ADMIN', 'MANAGER'].includes(u.role)) throw new ForbiddenException()
    const rows = await this.prisma.messageThread.findMany({ include: { member: { select: { branchId: true } } }, orderBy: { lastMessageAt: 'desc' }, take: 500 })
    return rows.filter((r) => inBranchScope(u, r.member.branchId) || u.role === 'OWNER').map(({ member, ...r }) => ({ ...r, branchId: member.branchId }))
  }
}

@Module({ controllers: [MessagingController, MessagingAdminController] })
export class MessagingModule {}
