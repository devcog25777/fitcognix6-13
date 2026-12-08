import { useMemo } from 'react'
import { Bar as RBar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../lib/store'
import { useT } from '../lib/i18n'
import { factsFor, monthOf, pnlFor, prevMonth } from '../data/franchise'
import { scoreBranches } from '../lib/branchOps'
import { compactINR, rupees, today } from '../lib/util'
import { ChartTip } from './ui'

const COLORS = ['var(--accent)', 'var(--text)', 'var(--text-3)', 'var(--warn)', 'var(--ok)']

/** Branch × KPI comparison (the "analytics warehouse" view). Owner only: callers pass branch ids already in scope. */
export function useBranchScores(branchIds: string[]) {
  const roster = useStore((s) => s.roster)
  const classes = useStore((s) => s.classes)
  const f = useStore((s) => s.franchise)!
  const month = prevMonth(monthOf(new Date()))
  return useMemo(() => scoreBranches(factsFor(roster, classes, f, month, today()).filter((x) => branchIds.includes(x.branchId))), [roster, classes, f, month, branchIds.join()])
}

export function useRevenueTrend(branchIds: string[], months = 6) {
  const roster = useStore((s) => s.roster)
  const f = useStore((s) => s.franchise)!
  return useMemo(() => {
    const cur = monthOf(new Date())
    return Array.from({ length: months }, (_, n) => {
      const m = prevMonth(cur, months - n)
      const row: Record<string, string | number> = { m: new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' }) }
      for (const id of branchIds) row[id] = Math.round(pnlFor(roster, f, id, m)?.netRevenue ?? 0)
      return row
    })
  }, [roster, f, months, branchIds.join()])
}

export function CrossBranchTable({ branchIds }: { branchIds: string[] }) {
  const t = useT()
  const f = useStore((s) => s.franchise)!
  const rows = useBranchScores(branchIds)
  const name = (id: string) => f.profiles.find((p) => p.id === id)?.name ?? id
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>
          <th>{t('br.rank')}</th><th>{t('br.branch')}</th><th className="r">{t('br.members')}</th><th className="r">{t('br.netRevenue')}</th><th className="r">{t('br.share')}</th>
          <th className="r">{t('br.revPerMember')}</th><th className="r">{t('br.margin')}</th><th className="r">{t('br.staffCost')}</th><th className="r">{t('br.checkinsDay')}</th><th className="r">{t('br.classFill')}</th><th className="r">{t('br.renewal')}</th>
        </tr></thead>
        <tbody>
          {[...rows].sort((a, b) => a.rank - b.rank).map((r) => {
            const p = f.profiles.find((x) => x.id === r.branchId)
            return (
              <tr key={r.branchId}>
                <td><span className={`tag ${r.rank === 1 ? 'volt' : ''}`}>#{r.rank}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}><b style={{ fontWeight: 600 }}>{name(r.branchId)}</b><div className="small faint">{p?.city} · {p?.model === 'franchise' ? `${t('br.franchise')} ${p.royaltyPct}%` : t('br.company')}</div></td>
                <td className="r">{r.active}<span className="faint small"> / {r.members}</span></td>
                <td className="r"><b>{compactINR(r.netRevenue)}</b></td>
                <td className="r">{r.share}%</td>
                <td className="r">{rupees(r.revenuePerMember)}</td>
                <td className="r"><span className={r.marginPct >= 20 ? 'up' : r.marginPct < 5 ? 'down' : ''}>{r.marginPct}%</span></td>
                <td className="r">{r.staffCostPct}%</td>
                <td className="r">{r.checkinsPerDay}</td>
                <td className="r">{r.classFillPct ? `${r.classFillPct}%` : '—'}</td>
                <td className="r">{r.renewalPct}%</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function RevenueTrendChart({ branchIds, height = 240 }: { branchIds: string[]; height?: number }) {
  const f = useStore((s) => s.franchise)!
  const data = useRevenueTrend(branchIds)
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: 0, right: 4, top: 6 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="m" tickLine={false} axisLine={false} />
          <YAxis tickFormatter={(v: number) => (v === 0 ? '0' : `${(v / 1e5).toFixed(1)}L`)} tickLine={false} axisLine={false} width={40} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={(v) => rupees(v)} />} />
          {branchIds.map((id, n) => (
            <RBar key={id} dataKey={id} stackId="rev" name={f.profiles.find((p) => p.id === id)?.name ?? id} fill={COLORS[n % COLORS.length]} radius={n === branchIds.length - 1 ? [3, 3, 0, 0] : [0, 0, 0, 0]} barSize={34} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
