import { ForbiddenException, NotFoundException } from '@nestjs/common'
import type { PrismaService } from '../common/prisma.service'
import { inBranchScope, type AuthUser } from '../common/auth.decorators'

/**
 * Who may read or change a member's data:
 *  - the member themself
 *  - their assigned trainer
 *  - front desk / admin / owner within branch scope
 */
export async function assertCanAccessMember(prisma: PrismaService, u: AuthUser, memberId: string, opts: { write?: boolean } = {}) {
  const m = await prisma.memberProfile.findUnique({ where: { id: memberId }, select: { id: true, branchId: true, trainerId: true, userId: true, dietitianId: true } })
  if (!m) throw new NotFoundException('Member not found')
  if (u.memberId === m.id && !opts.write) return m
  if (u.memberId === m.id) return m
  if (u.role === 'MEMBER') throw new ForbiddenException()
  if (u.role === 'TRAINER') {
    if (m.trainerId !== u.trainerId) throw new ForbiddenException('Not your member')
    return m
  }
  if (u.role === 'DIETITIAN') {
    if (m.dietitianId !== u.sub || opts.write) throw new ForbiddenException('Not your member')
    return m
  }
  if (!inBranchScope(u, m.branchId)) throw new ForbiddenException('Member is in another branch')
  return m
}
