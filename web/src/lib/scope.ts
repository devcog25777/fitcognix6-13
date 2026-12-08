import { useStore } from './store'
import { allBranches, DEMO_MANAGER } from '../data/franchise'
import { visibleBranches } from './branchOps'

/**
 * Role-based branch scope for the demo. The owner ("admin" role) sees every branch and can pick one
 * in the top bar; the branch manager is pinned to their own branch (Gokul Road in the demo).
 */
export function useScope() {
  const role = useStore((s) => s.role)
  const selected = useStore((s) => s.branchId)
  const franchise = useStore((s) => s.franchise)
  const owner = role === 'admin'
  const all = allBranches(franchise)
  const ids = visibleBranches(owner ? 'owner' : role === 'manager' ? 'manager' : role === 'trainer' || role === 'dietitian' ? 'trainer' : 'member', DEMO_MANAGER.branchId, all.map((b) => b.id))
  const branches = all.filter((b) => ids.includes(b.id))
  const branchId = owner ? (selected === 'all' || ids.includes(selected) ? selected : 'all') : DEMO_MANAGER.branchId
  return { role, owner, manager: role === 'manager', branchId, branches, all, actor: owner ? 'Owner' : DEMO_MANAGER.name, inScope: (id: string) => ids.includes(id) }
}
