import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common'
import type { Role } from '@prisma/client'
import type { Permission } from './permissions'

export interface AuthUser {
  sub: string
  role: Role
  branchId: string
  /** Extra branches an ADMIN / FRONT_DESK user covers. */
  branches?: string[]
  memberId?: string
  trainerId?: string
}

export const IS_PUBLIC = 'isPublic'
export const Public = () => SetMetadata(IS_PUBLIC, true)

export const ROLES = 'roles'
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles)

export const PERMS = 'perms'
/** Requires every listed permission (see permissions.ts). */
export const Permit = (...perms: Permission[]) => SetMetadata(PERMS, perms)

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user)

/**
 * Branch filter for queries. OWNER sees every branch (or the one requested); ADMIN / FRONT_DESK see
 * their own plus any extra branches they were given; a branch MANAGER and everyone else is pinned to
 * their own branch — asking for another one is refused rather than silently narrowed.
 */
export const branchScope = (u: AuthUser, requested?: string): { branchId?: string | { in: string[] } } => {
  if (u.role === 'OWNER') return requested && requested !== 'all' ? { branchId: requested } : {}
  if (u.role === 'MANAGER') {
    if (requested && requested !== 'all' && requested !== u.branchId) throw new ForbiddenException('A branch manager only sees their own branch')
    return { branchId: u.branchId }
  }
  const allowed = [u.branchId, ...(u.branches ?? [])]
  if (u.role === 'ADMIN' || u.role === 'FRONT_DESK') {
    if (requested && requested !== 'all') {
      if (!allowed.includes(requested)) throw new ForbiddenException('Branch not in your scope')
      return { branchId: requested }
    }
    return allowed.length > 1 ? { branchId: { in: allowed } } : { branchId: u.branchId }
  }
  return { branchId: u.branchId }
}

/** True when the caller may act on a row that belongs to `branchId`. */
export const inBranchScope = (u: AuthUser, branchId: string) =>
  u.role === 'OWNER' || branchId === u.branchId || ((u.role === 'ADMIN' || u.role === 'FRONT_DESK') && !!u.branches?.includes(branchId))

/** Member-only routes: throws a clear error for staff tokens without a member profile. */
export const requireMember = (u: AuthUser) => {
  if (!u.memberId) throw new ForbiddenException('Complete onboarding first (no member profile on this account)')
  return u.memberId
}
