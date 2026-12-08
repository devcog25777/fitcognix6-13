import type { Role } from '@prisma/client'

/**
 * Fine-grained permissions on top of the role ladder. A route marked
 * `@Permit('reports.read')` passes when the caller's role holds that permission.
 */
export type Permission =
  | 'members.read' | 'members.write' | 'members.assign'
  | 'plans.assign' | 'plans.review'
  | 'trainer.sessions'
  | 'classes.manage' | 'classes.attendance'
  | 'attendance.checkin' | 'attendance.read'
  | 'payments.offline' | 'payments.refund' | 'memberships.manage'
  | 'coupons.manage'
  | 'reports.read' | 'reports.export'
  | 'notifications.send'
  | 'ai.admin'
  | 'branches.manage' | 'staff.manage'
  | 'audit.read'
  // Phase 5 — multi-branch
  | 'staff.attendance' | 'payroll.read' | 'payroll.manage'
  | 'transfers.request' | 'transfers.decide'
  | 'branch.pnl' | 'analytics.cross' | 'franchise.onboard'
  // Phase 6 — community and trust
  | 'stories.review' | 'events.manage' | 'diet.write' | 'messages.staff'

const TRAINER: Permission[] = ['members.read', 'members.write', 'plans.assign', 'plans.review', 'trainer.sessions', 'classes.attendance', 'attendance.checkin', 'stories.review', 'events.manage', 'messages.staff']
/** Dietitian: their assigned members' food logs and diet plans, and messages with those members — nothing else. */
const DIETITIAN: Permission[] = ['diet.write', 'messages.staff']
const FRONT_DESK: Permission[] = ['members.read', 'attendance.checkin', 'attendance.read', 'classes.attendance', 'payments.offline', 'memberships.manage', 'transfers.request']
const ADMIN: Permission[] = [
  ...new Set<Permission>([...TRAINER, ...FRONT_DESK]),
  'members.assign', 'classes.manage', 'coupons.manage', 'reports.read', 'reports.export', 'notifications.send', 'ai.admin', 'staff.manage', 'audit.read',
  'staff.attendance', 'payroll.read', 'transfers.decide', 'branch.pnl', 'diet.write',
]
/** Branch manager: everything an admin does, plus running payroll — but only ever for their own branch (see branchScope). */
const MANAGER: Permission[] = [...ADMIN, 'payroll.manage']
/** Only the owner sees across branches, onboards franchises and refunds. */
const OWNER: Permission[] = [...MANAGER, 'payments.refund', 'branches.manage', 'analytics.cross', 'franchise.onboard']

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  MEMBER: new Set(),
  TRAINER: new Set(TRAINER),
  DIETITIAN: new Set(DIETITIAN),
  FRONT_DESK: new Set(FRONT_DESK),
  MANAGER: new Set(MANAGER),
  ADMIN: new Set(ADMIN),
  OWNER: new Set(OWNER),
}

export const can = (role: Role, p: Permission) => ROLE_PERMISSIONS[role]?.has(p) ?? false

/** Role ladder used by @Roles(): FRONT_DESK sits beside TRAINER. */
export const RANK: Record<Role, number> = { MEMBER: 0, TRAINER: 1, FRONT_DESK: 1, DIETITIAN: 1, MANAGER: 2, ADMIN: 2, OWNER: 3 }
