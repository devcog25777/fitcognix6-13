import { useMemo, useState } from 'react'
import { Area, AreaChart, Bar as RBar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CalendarClock, CalendarPlus, Download, FileSpreadsheet, FileText, IndianRupee, MessageCircle, UserPlus, Users } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { useScope } from '../lib/scope'
import { useT } from '../lib/i18n'
import { CrossBranchTable, RevenueTrendChart } from '../components/CrossBranch'
import { CouponsCard } from '../components/Coupons'
import { Bar, ChartTip, PageHead, Seg, toast } from '../components/ui'
import { PLAN_BY_ID, TRAINERS } from '../data/seed'
import { addDays, compactINR, daysBetween, downloadExcel, downloadText, fmtDate, initials, iso, printDocument, reportHtml, rng, rupees, sum, toCSV, today } from '../lib/util'

const BRANCH_FACTOR: Record<string, number> = { 'hbl-vid': 1, 'hbl-gok': 0.62, 'dwd-sap': 0.41 }
const EXPENSES = [
  ['Rent & maintenance', 0.31], ['Trainer salaries', 0.38], ['Electricity & water', 0.09], ['Equipment servicing', 0.06], ['Marketing', 0.07], ['Housekeeping & misc', 0.09],
] as const

export default function Admin() {
  const roster = useStore((s) => s.roster)
  const classes = useStore((s) => s.classes)
  const scope = useScope()
  const tr = useT()
  const branchId = scope.branchId
  const visible = scope.branches.map((b) => b.id)
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly')
  const t = today()

  const members = useMemo(() => roster.filter((m) => (branchId === 'all' ? visible.includes(m.branchId) : m.branchId === branchId)), [roster, branchId, visible.join()])
  const factor = branchId === 'all' ? sum(visible.map((b) => BRANCH_FACTOR[b] ?? 0.2)) : BRANCH_FACTOR[branchId] ?? 0.2
  const active = members.filter((m) => m.expires >= t)
  const newRegs = members.filter((m) => daysBetween(m.joined, t) <= 30)
  const expiring = members.filter((m) => m.expires >= t && daysBetween(t, m.expires) <= 14).sort((a, b) => a.expires.localeCompare(b.expires))
  const inactive = active.filter((m) => daysBetween(m.lastVisit, t) > 13).sort((a, b) => a.lastVisit.localeCompare(b.lastVisit))
  const dues = members.filter((m) => m.due > 0)
  const monthly = useMemo(() => {
    const r = rng(9 + Math.round(factor * 100))
    const base = active.length * 1550 + factor * 38000
    return Array.from({ length: 12 }, (_, n) => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (11 - n))
      const season = [1.18, 1.05, 0.92, 0.86, 0.8, 0.84, 0.9, 0.95, 1.0, 1.02, 1.08, 1.14][d.getMonth()]
      const revenue = Math.round((base * (0.82 + n * 0.018)) * season * (0.94 + r() * 0.12) / 100) * 100
      const expenses = Math.round((base * 0.62 + factor * 9000 * r()) / 100) * 100
      return { m: d.toLocaleDateString('en-IN', { month: 'short' }), revenue, expenses, profit: revenue - expenses }
    })
  }, [factor, active.length])
  const yearly = [
    { m: 'FY 23-24', revenue: Math.round(sum(monthly.map((x) => x.revenue)) * 0.71), expenses: Math.round(sum(monthly.map((x) => x.expenses)) * 0.74) },
    { m: 'FY 24-25', revenue: Math.round(sum(monthly.map((x) => x.revenue)) * 0.86), expenses: Math.round(sum(monthly.map((x) => x.expenses)) * 0.87) },
    { m: 'Last 12 mo', revenue: sum(monthly.map((x) => x.revenue)), expenses: sum(monthly.map((x) => x.expenses)) },
  ].map((y) => ({ ...y, profit: y.revenue - y.expenses }))
  const thisMonth = monthly[11]
  const lastMonth = monthly[10]

  const attendance = useMemo(() => {
    const r = rng(31 + Math.round(factor * 10))
    return Array.from({ length: 30 }, (_, n) => {
      const d = addDays(new Date(), -(29 - n))
      const sunday = d.getDay() === 0
      return { d: fmtDate(iso(d)), checkins: Math.round(active.length * (sunday ? 0.22 : 0.48) * (0.88 + r() * 0.24)) }
    })
  }, [active.length, factor])
  const peak = [['5a', 0.34], ['6a', 0.92], ['7a', 1], ['8a', 0.66], ['9a', 0.38], ['10a', 0.22], ['11a', 0.14], ['4p', 0.2], ['5p', 0.48], ['6p', 0.88], ['7p', 0.97], ['8p', 0.71], ['9p', 0.29]].map(([h, v]) => ({ h, load: Math.round((v as number) * 100) }))

  const occupancy = useMemo(() => {
    const by: Record<string, { cap: number; booked: number }> = {}
    classes.filter((c) => c.type !== 'PT').forEach((c) => { by[c.type] = by[c.type] ?? { cap: 0, booked: 0 }; by[c.type].cap += c.capacity; by[c.type].booked += c.booked.length })
    return Object.entries(by).map(([type, v]) => ({ type, pct: Math.round((v.booked / v.cap) * 100) })).sort((a, b) => b.pct - a.pct)
  }, [classes])

  const retention = [100, 91, 84, 79, 74, 71, 68, 66, 64, 63, 61, 60].map((v, n) => ({ m: `M${n}`, studio: v, industry: Math.round(100 - n * 6.2 - (n > 3 ? 4 : 0)) }))

  const trainerPerf = TRAINERS.filter((tr) => branchId === 'all' || tr.branchId === branchId).map((tr) => {
    const ms = members.filter((m) => m.trainerId === tr.id)
    const retained = ms.filter((m) => m.expires >= t).length
    return { tr, members: ms.length, avgVisits: ms.length ? Math.round(sum(ms.map((m) => m.visits30)) / ms.length) : 0, retention: ms.length ? Math.round((retained / ms.length) * 100) : 0, pt: Math.round(ms.length * 1.7 + tr.years), revenue: ms.length * 3150 + tr.years * 4200 }
  })

  const exportRows = () => members.map((m) => ({
    member_id: m.id, name: m.name, phone: m.phone, branch: scope.all.find((b) => b.id === m.branchId)?.name, plan: PLAN_BY_ID[m.planId].name,
    joined: m.joined, expires: m.expires, last_visit: m.lastVisit, visits_30d: m.visits30, due_inr: m.due,
  }))
  const exportExcel = () => downloadExcel(`fitcognix-members-${t}.xls`, exportRows(), 'Members')
  /** One-page owner report: KPIs, revenue vs expenses, renewals due and dues — printed to PDF. */
  const exportPdf = () => {
    const kpis = [
      { metric: 'Members', value: members.length }, { metric: 'Active memberships', value: active.length }, { metric: 'New in last 30 days', value: newRegs.length },
      { metric: 'Revenue this month', value: rupees(thisMonth.revenue) }, { metric: 'Expenses this month', value: rupees(thisMonth.expenses) }, { metric: 'Profit this month', value: rupees(thisMonth.profit) },
      { metric: 'Outstanding dues', value: rupees(sum(dues.map((m) => m.due))) }, { metric: 'Expiring in 14 days', value: expiring.length }, { metric: 'Inactive 14+ days', value: inactive.length },
    ]
    const rev = monthly.map((x) => ({ month: x.m, revenue: rupees(x.revenue), expenses: rupees(x.expenses), profit: rupees(x.profit) }))
    const due = [...expiring, ...dues.filter((d) => !expiring.includes(d))].slice(0, 40).map((m) => ({ member: m.name, phone: m.phone, plan: PLAN_BY_ID[m.planId].name, expires: m.expires, due: m.due ? rupees(m.due) : '' }))
    printDocument(`FitCognix report ${t}`, reportHtml('Studio report', `${branchName} · ${fmtDate(t, { day: 'numeric', month: 'long', year: 'numeric' })}`, kpis, ['value'])
      + '<h2>Revenue vs expenses · 12 months</h2>' + reportHtml('', '', rev, ['revenue', 'expenses', 'profit']).replace(/^[\s\S]*?<table>/, '<table>')
      + '<h2>Renewals and dues</h2>' + reportHtml('', '', due, ['due']).replace(/^[\s\S]*?<table>/, '<table>'))
  }
  const extend = (id: string, days: number) => {
    update((s) => {
      const m = s.roster.find((x) => x.id === id)
      if (!m) return
      m.expires = iso(addDays(m.expires, days))
      if (id === 'me') s.membership = { ...s.membership, end: m.expires, extendedDays: (s.membership.extendedDays ?? 0) + days }
    })
    toast(`Extended by ${days} days`)
  }

  const revData = period === 'monthly' ? monthly : yearly
  const branchName = branchId === 'all' ? 'All branches' : scope.all.find((b) => b.id === branchId)?.name ?? branchId

  return (
    <div>
      <PageHead eyebrow={`${scope.owner ? 'Owner dashboard' : `${tr('br.eyebrowManager')} · ${scope.actor}`} · ${branchName}`} title="Studio overview">
        <button className="btn" onClick={() => { downloadText(`fitcognix-members-${t}.csv`, toCSV(exportRows()), 'text/csv'); toast('CSV exported') }}><Download /> CSV</button>
        <button className="btn" onClick={() => { exportExcel(); toast('Excel exported') }}><FileSpreadsheet /> Excel</button>
        <button className="btn" onClick={exportPdf}><FileText /> PDF</button>
      </PageHead>

      <div className="grid g12 mb">
        {[
          { label: 'Members', v: members.length.toString(), d: `${active.length} active`, icon: Users },
          { label: 'Active', v: `${Math.round((active.length / Math.max(1, members.length)) * 100)}%`, d: 'valid membership today', icon: Users },
          { label: 'New · 30d', v: newRegs.length.toString(), d: 'registrations', icon: UserPlus },
          { label: `Revenue · ${new Date().toLocaleDateString('en-IN', { month: 'short' })}`, v: compactINR(thisMonth.revenue), d: `${thisMonth.revenue >= lastMonth.revenue ? '+' : ''}${Math.round(((thisMonth.revenue - lastMonth.revenue) / lastMonth.revenue) * 100)}% vs last month`, icon: IndianRupee, tone: thisMonth.revenue >= lastMonth.revenue ? 'up' : 'down' },
          { label: 'Dues', v: compactINR(sum(dues.map((m) => m.due))), d: `${dues.length} members`, icon: AlertTriangle, tone: 'down' },
          { label: 'Expiring · 14d', v: expiring.length.toString(), d: 'renewal calls due', icon: CalendarClock },
        ].map((k) => (
          <div key={k.label} className="card kpi span-2">
            <span className="eyebrow row" style={{ gap: 6 }}><k.icon size={13} />{k.label}</span>
            <span className="v">{k.v}</span>
            <span className={`d ${k.tone ?? 'muted'}`}>{k.d}</span>
          </div>
        ))}
      </div>

      <div className="grid g12">
        {scope.owner && branchId === 'all' && visible.length > 1 && (
          <>
            <div className="card flush span-8">
              <div className="card-head" style={{ padding: '16px 18px 0' }}>
                <div className="card-title">{tr('br.crossTitle')}</div>
                <Link className="btn ghost sm" to="/branches">{tr('nav.branches')} <ArrowRight /></Link>
              </div>
              <CrossBranchTable branchIds={visible} />
            </div>
            <div className="card span-4">
              <div className="card-head"><div className="card-title">{tr('br.trend')}</div></div>
              <RevenueTrendChart branchIds={visible} height={250} />
            </div>
          </>
        )}
        <div className="card span-8">
          <div className="card-head">
            <div className="card-title">Revenue vs expenses</div>
            <Seg value={period} onChange={setPeriod} options={[{ v: 'monthly', label: 'Monthly' }, { v: 'yearly', label: 'Yearly' }]} />
          </div>
          <div style={{ height: 280 }}>
            <ResponsiveContainer>
              <ComposedChart data={revData} margin={{ left: 0, right: 4, top: 6 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="m" tickLine={false} axisLine={false} />
                <YAxis tickFormatter={(v: number) => (v >= 1e5 ? `${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)}L` : `${Math.round(v / 1000)}k`)} tickLine={false} axisLine={false} width={40} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={(v) => rupees(v)} />} />
                <RBar dataKey="revenue" name="Revenue" fill="var(--accent)" radius={[3, 3, 0, 0]} barSize={period === 'monthly' ? 22 : 56} />
                <RBar dataKey="expenses" name="Expenses" fill="var(--line-strong)" radius={[3, 3, 0, 0]} barSize={period === 'monthly' ? 22 : 56} />
                <Line dataKey="profit" name="Profit" stroke="var(--text)" strokeWidth={2} dot={false} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card span-4">
          <div className="card-head"><div className="card-title">Expenses · this month</div><span className="num" style={{ fontSize: 20 }}>{compactINR(thisMonth.expenses)}</span></div>
          <div className="stack">
            {EXPENSES.map(([k, f]) => (
              <div key={k}>
                <div className="row between small"><span className="muted">{k}</span><b>{rupees(thisMonth.expenses * f)}</b></div>
                <Bar value={f} max={0.4} />
              </div>
            ))}
          </div>
          <div className="divider" />
          <div className="row between"><span className="muted">Margin</span><span className="num" style={{ fontSize: 24 }}>{Math.round((thisMonth.profit / thisMonth.revenue) * 100)}%</span></div>
        </div>

        <div className="card span-5">
          <div className="card-head"><div className="card-title">Daily check-ins · 30 days</div><span className="small faint">QR scans</span></div>
          <div style={{ height: 200 }}>
            <ResponsiveContainer>
              <AreaChart data={attendance} margin={{ left: 0, right: 6, top: 6 }}>
                <XAxis dataKey="d" tickLine={false} axisLine={false} interval={6} />
                <YAxis tickLine={false} axisLine={false} width={32} />
                <Tooltip content={<ChartTip />} />
                <Area dataKey="checkins" name="Check-ins" type="monotone" stroke="var(--text)" fill="var(--surface-2)" strokeWidth={1.8} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card span-3">
          <div className="card-head"><div className="card-title">Peak hours</div></div>
          <div style={{ height: 200 }}>
            <ResponsiveContainer>
              <BarChart data={peak} margin={{ left: 0, right: 0, top: 6 }}>
                <XAxis dataKey="h" tickLine={false} axisLine={false} interval={1} />
                <YAxis tickLine={false} axisLine={false} hide />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip unit="% of peak" />} />
                <RBar dataKey="load" name="Floor load" fill="var(--accent)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card span-4">
          <div className="card-head"><div className="card-title">Class occupancy · this week</div></div>
          <div className="stack">
            {occupancy.map((o) => (
              <div key={o.type}>
                <div className="row between small"><span>{o.type}</span><b>{o.pct}%</b></div>
                <Bar value={o.pct} max={100} tone={o.pct < 50 ? 'warn' : undefined} />
              </div>
            ))}
          </div>
        </div>

        <div className="card flush span-8">
          <div className="card-head" style={{ padding: '16px 18px 0' }}><div className="card-title">Trainer performance</div></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Trainer</th><th className="r">Members</th><th className="r">Visits/30d</th><th className="r">Retention</th><th className="r">PT sess.</th><th className="r">Rating</th><th className="r">PT revenue</th></tr></thead>
              <tbody>
                {trainerPerf.map(({ tr, members: n, avgVisits, retention: ret, pt, revenue }) => (
                  <tr key={tr.id}>
                    <td><span className="row"><span className="avatar">{initials(tr.name)}</span><span><b style={{ fontWeight: 600 }}>{tr.name}</b><div className="small faint">{tr.speciality}</div></span></span></td>
                    <td className="r">{n}</td><td className="r">{avgVisits}</td>
                    <td className="r"><span className={ret >= 75 ? 'up' : ret < 60 ? 'down' : ''}>{ret}%</span></td>
                    <td className="r">{pt}</td><td className="r">{tr.rating}</td><td className="r">{rupees(revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card span-4">
          <div className="card-head"><div className="card-title">Retention by month since joining</div></div>
          <div style={{ height: 300 }}>
            <ResponsiveContainer>
              <LineChart data={retention} margin={{ left: 0, right: 6, top: 6 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="m" tickLine={false} axisLine={false} interval={2} />
                <YAxis domain={[20, 100]} tickLine={false} axisLine={false} width={32} />
                <Tooltip content={<ChartTip unit="%" />} />
                <Line dataKey="studio" name="FitCognix" stroke="var(--accent)" strokeWidth={2.4} dot={false} />
                <Line dataKey="industry" name="Typical gym" stroke="var(--text-3)" strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card span-6">
          <div className="card-head"><div className="card-title"><AlertTriangle /> Inactive 14+ days</div><span className="faint small">{inactive.length} members</span></div>
          {inactive.slice(0, 7).map((m) => (
            <div key={m.id} className="list-item">
              <span className="avatar">{initials(m.name)}</span>
              <div className="grow"><div className="h3">{m.name}</div><div className="small faint">{m.phone} · {scope.all.find((b) => b.id === m.branchId)?.name}</div></div>
              <span className="tag bad">{daysBetween(m.lastVisit, t)} days</span>
              <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(`Namaskara ${m.name.split(' ')[0]}! We miss you at FitCognix. Your next session is on us — reply to book a slot with your coach.`); toast('Nudge message copied') }}><MessageCircle /> Nudge</button>
            </div>
          ))}
        </div>
        <div className="card span-6">
          <div className="card-head"><div className="card-title"><CalendarClock /> Expiring soon & dues</div></div>
          {[...expiring.slice(0, 4), ...dues.filter((d) => !expiring.includes(d)).slice(0, 3)].map((m) => (
            <div key={m.id} className="list-item">
              <span className="avatar">{initials(m.name)}</span>
              <div className="grow"><div className="h3">{m.name}</div><div className="small faint">{PLAN_BY_ID[m.planId].name} · expires {fmtDate(m.expires)}</div></div>
              {m.due > 0 ? <span className="tag bad">Due {rupees(m.due)}</span> : <span className="tag warn">{daysBetween(t, m.expires) === 0 ? 'Expires today' : `${daysBetween(t, m.expires)} days left`}</span>}
              {m.due === 0 && <button className="btn ghost sm" title="Goodwill / medical extension" onClick={() => extend(m.id, 7)}><CalendarPlus /> +7d</button>}
            </div>
          ))}
        </div>
        <CouponsCard />
      </div>
    </div>
  )
}
