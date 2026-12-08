import { useMemo, useState } from 'react'
import { ArrowRightLeft, Building2, Check, CheckCircle2, Circle, Download, FileSpreadsheet, FileText, IndianRupee, Lock, Plus, Rocket, UserCheck, Users, X } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { useT, type TKey } from '../lib/i18n'
import { useScope } from '../lib/scope'
import { Bar, Modal, PageHead, Seg, toast } from '../components/ui'
import { CrossBranchTable, RevenueTrendChart, useBranchScores } from '../components/CrossBranch'
import { DEMO_MANAGER, monthOf, payslipFor, pnlFor, prevMonth, quoteFor, type BranchProfile, type FranchiseApplication, type StaffMember, type Transfer } from '../data/franchise'
import { PLAN_BY_ID } from '../data/seed'
import { canDecideTransfer, gstinValid, onboardingProgress, ONBOARDING_STEPS, STEP_LABEL, type AttendanceMark, type StaffRole } from '../lib/branchOps'
import { addDays, compactINR, downloadExcel, downloadText, escHtml, fmtDate, initials, iso, printDocument, reportHtml, rupees, sum, toCSV, today, uid } from '../lib/util'

type Tab = 'overview' | 'pnl' | 'staff' | 'transfers' | 'onboarding'
const monthLabel = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

export default function Branches() {
  const t = useT()
  const scope = useScope()
  const [tab, setTab] = useState<Tab>('overview')
  const ids = scope.branchId === 'all' ? scope.branches.map((b) => b.id) : [scope.branchId]
  const tabs: { v: Tab; label: string }[] = [
    { v: 'overview', label: t('br.tab.overview') }, { v: 'pnl', label: t('br.tab.pnl') }, { v: 'staff', label: t('br.tab.staff') }, { v: 'transfers', label: t('br.tab.transfers') },
    ...(scope.owner ? [{ v: 'onboarding' as Tab, label: t('br.tab.onboarding') }] : []),
  ]
  if (!scope.owner && !scope.manager) {
    return <div className="empty"><Lock /><div className="mt-s">{t('br.scopeNote')}</div></div>
  }
  const current = tabs.some((x) => x.v === tab) ? tab : 'overview'
  return (
    <div>
      <PageHead eyebrow={scope.owner ? t('br.eyebrowOwner') : `${t('br.eyebrowManager')} · ${scope.actor}`} title={t('br.title')}>
        <Seg value={current} onChange={setTab} options={tabs} />
      </PageHead>
      {scope.manager && <div className="note mb"><Lock /><div>{t('br.scopeNote')}</div></div>}
      {current === 'overview' && <Overview ids={ids} />}
      {current === 'pnl' && <PnL ids={ids} />}
      {current === 'staff' && <Staff ids={ids} />}
      {current === 'transfers' && <Transfers ids={ids} />}
      {current === 'onboarding' && scope.owner && <Onboarding />}
    </div>
  )
}

/* ───────────── Overview ───────────── */

function Overview({ ids }: { ids: string[] }) {
  const t = useT()
  const scope = useScope()
  const f = useStore((s) => s.franchise)!
  const scores = useBranchScores(ids)
  const day = today()
  const staff = f.staff.filter((s) => ids.includes(s.branchId))
  const rostered = staff.filter((s) => f.attendance[s.id]?.[day] !== 'O')
  const present = rostered.filter((s) => ['P', 'H'].includes(f.attendance[s.id]?.[day] ?? '')).length
  const pending = f.transfers.filter((x) => x.status === 'requested' && (ids.includes(x.from) || ids.includes(x.to))).length
  const net = sum(scores.map((s) => s.netRevenue))
  const ebitda = sum(scores.map((s) => s.ebitda))
  const lastMonth = prevMonth(monthOf(new Date()))
  return (
    <div className="grid g12">
      {[
        { label: t('br.liveBranches'), v: String(ids.length), d: scope.owner ? `${f.applications.filter((a) => !a.liveBranchId).length} in onboarding` : f.profiles.find((p) => p.id === ids[0])?.city ?? '', icon: Building2 },
        { label: t('br.members'), v: String(sum(scores.map((s) => s.active))), d: `${sum(scores.map((s) => s.members))} on roster`, icon: Users },
        { label: `${t('br.netRevenue')} · ${monthLabel(lastMonth).split(' ')[0].slice(0, 3)}`, v: compactINR(net).replace(' ', ''), d: 'excl. 18% GST', icon: IndianRupee },
        { label: t('br.margin'), v: `${net ? Math.round((ebitda / net) * 1000) / 10 : 0}%`, d: `${t('br.ebitda')} ${compactINR(ebitda)}`, icon: IndianRupee, tone: ebitda >= 0 ? 'up' : 'down' },
        { label: t('br.staffToday'), v: `${present}/${rostered.length}`, d: t('br.rollCall'), icon: UserCheck },
        { label: t('br.pendingTransfers'), v: String(pending), d: t('br.tab.transfers'), icon: ArrowRightLeft },
      ].map((k) => (
        <div key={k.label} className="card kpi span-2">
          <span className="eyebrow row" style={{ gap: 6 }}><k.icon size={13} />{k.label}</span>
          <span className="v">{k.v}</span>
          <span className={`d ${k.tone ?? 'muted'}`}>{k.d}</span>
        </div>
      ))}
      <div className="card flush span-12">
        <div className="card-head" style={{ padding: '16px 18px 0' }}><div className="card-title">{t('br.crossTitle')}</div><span className="small faint">{monthLabel(lastMonth)}</span></div>
        <CrossBranchTable branchIds={ids} />
      </div>
      <div className="card span-7">
        <div className="card-head"><div className="card-title">{t('br.trend')}</div></div>
        <RevenueTrendChart branchIds={ids} />
      </div>
      <div className="card span-5">
        <div className="card-head"><div className="card-title">{t('br.branch')}</div></div>
        {f.profiles.filter((p) => ids.includes(p.id)).map((p) => <ProfileRow key={p.id} p={p} manager={f.staff.find((s) => s.branchId === p.id && s.role === 'manager')} />)}
      </div>
    </div>
  )
}

function ProfileRow({ p, manager }: { p: BranchProfile; manager?: StaffMember }) {
  const t = useT()
  return (
    <div className="list-item">
      <span className="avatar"><Building2 size={16} /></span>
      <div className="grow">
        <div className="h3">{p.name}, {p.city}</div>
        <div className="small faint">{manager?.name ?? '—'} · {p.sqft.toLocaleString('en-IN')} sq ft · since {fmtDate(p.openedOn, { month: 'short', year: 'numeric' })}</div>
        <div className="small faint">GSTIN {p.gstin}{p.partner ? ` · partner ${p.partner}` : ''}</div>
      </div>
      <span className={`tag ${p.model === 'franchise' ? 'warn' : 'ok'}`}>{p.model === 'franchise' ? `${t('br.franchise')} · ${p.royaltyPct}%` : t('br.company')}</span>
    </div>
  )
}

/* ───────────── P&L ───────────── */

function PnL({ ids }: { ids: string[] }) {
  const t = useT()
  const roster = useStore((s) => s.roster)
  const f = useStore((s) => s.franchise)!
  const months = Array.from({ length: 6 }, (_, n) => prevMonth(monthOf(new Date()), n + 1))
  const [month, setMonth] = useState(months[0])
  const per = ids.map((id) => ({ id, name: f.profiles.find((p) => p.id === id)?.name ?? id, pnl: pnlFor(roster, f, id, month)! })).filter((x) => x.pnl)
  const labels = [...new Set(per.flatMap((x) => x.pnl.lines.map((l) => l.label)))]
  const kindOf = (label: string) => per.flatMap((x) => x.pnl.lines).find((l) => l.label === label)!.kind
  const amount = (x: (typeof per)[number], label: string) => x.pnl.lines.find((l) => l.label === label)?.amount ?? 0
  // EBITDA always last.
  const ordered = [...labels.filter((l) => l !== 'EBITDA'), 'EBITDA']
  const showTotal = per.length > 1
  const rows = ordered.map((label) => {
    const r: Record<string, string | number> = { line: label }
    per.forEach((x) => { r[x.name] = Math.round(amount(x, label)) })
    if (showTotal) r[t('br.consolidated')] = Math.round(sum(per.map((x) => amount(x, label))))
    return r
  })
  const title = `Branch P&L · ${monthLabel(month)}`
  const numeric = [...per.map((x) => x.name), t('br.consolidated')]
  return (
    <div className="grid g12">
      <div className="card flush span-12">
        <div className="card-head" style={{ padding: '16px 18px 0' }}>
          <div className="card-title">{title}</div>
          <div className="row wrap">
            <select className="select" style={{ width: 180, height: 32 }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t('br.month')}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
            <button className="btn sm" onClick={() => { downloadText(`fitcognix-pnl-${month}.csv`, toCSV(rows), 'text/csv'); toast('CSV exported') }}><Download /> CSV</button>
            <button className="btn sm" onClick={() => { downloadExcel(`fitcognix-pnl-${month}.xls`, rows, 'P&L'); toast('Excel exported') }}><FileSpreadsheet /> Excel</button>
            <button className="btn sm" onClick={() => printDocument(title, reportHtml(title, `${per.map((x) => x.name).join(', ')} · ₹, GST-inclusive collections`, rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? rupees(v) : v]))), numeric))}><FileText /> PDF</button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th /> {per.map((x) => <th key={x.id} className="r">{x.name}</th>)}{showTotal && <th className="r">{t('br.consolidated')}</th>}</tr></thead>
            <tbody>
              {ordered.map((label) => {
                const kind = kindOf(label)
                const strong = kind === 'result'
                const vals = per.map((x) => amount(x, label))
                return (
                  <tr key={label}>
                    <td className={kind === 'cost' || kind === 'tax' ? 'muted' : ''}>{strong ? <b>{label}</b> : label}</td>
                    {vals.map((v, n) => <td key={n} className={`r ${strong ? (v >= 0 ? 'up' : 'down') : ''}`}>{strong ? <b>{rupees(v)}</b> : rupees(v)}</td>)}
                    {showTotal && <td className={`r ${strong ? (sum(vals) >= 0 ? 'up' : 'down') : ''}`}><b>{rupees(sum(vals))}</b></td>}
                  </tr>
                )
              })}
              <tr>
                <td className="faint">{t('br.margin')}</td>
                {per.map((x) => <td key={x.id} className="r faint">{x.pnl.marginPct}%</td>)}
                {showTotal && <td className="r faint">{(() => { const n = sum(per.map((x) => x.pnl.netRevenue)); return n ? Math.round((sum(per.map((x) => x.pnl.ebitda)) / n) * 1000) / 10 : 0 })()}%</td>}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="small faint" style={{ padding: '0 18px 16px' }}>Collections are GST-inclusive; GST is passed through. Payroll is the employer cost from the payroll run (PF and ESI employer share included). Franchise branches pay royalty on net revenue.</div>
      </div>
    </div>
  )
}

/* ───────────── Staff, attendance and payroll ───────────── */

const MARKS: AttendanceMark[] = ['P', 'H', 'L', 'A']

function Staff({ ids }: { ids: string[] }) {
  const t = useT()
  const scope = useScope()
  const f = useStore((s) => s.franchise)!
  const [slip, setSlip] = useState<StaffMember | null>(null)
  const [adding, setAdding] = useState(false)
  const day = today()
  const sunday = new Date().getDay() === 0
  const payMonth = prevMonth(monthOf(new Date()))
  const staff = f.staff.filter((s) => ids.includes(s.branchId))
  const bname = (id: string) => f.profiles.find((p) => p.id === id)?.name ?? id
  const slips = staff.map((st) => ({ st, p: payslipFor(f, st, payMonth) }))

  const mark = (id: string, m: AttendanceMark) => update((s) => { const a = s.franchise!.attendance; a[id] = { ...(a[id] ?? {}), [day]: m } })
  const setRun = (branchId: string, status: 'approved' | 'paid') => update((s) => {
    const runs = s.franchise!.payroll
    const r = runs.find((x) => x.branchId === branchId && x.month === payMonth)
    const patch = status === 'approved' ? { approvedOn: day } : { paidOn: day }
    if (r) Object.assign(r, { status, ...patch })
    else runs.push({ branchId, month: payMonth, status, ...patch })
  })
  const rows = slips.map(({ st, p }) => ({
    employee: st.name, role: st.role, branch: bname(st.branchId), days_paid: p.payableDays, lop_days: p.lopDays, fixed: p.earnedFixed, pt_commission: p.commission,
    gross: p.gross, pf: p.pf, esi: p.esi, professional_tax: p.professionalTax, net: p.net, employer_cost: p.employerCost,
  }))
  const title = `Payroll · ${monthLabel(payMonth)}`

  return (
    <div className="grid g12">
      <div className="card span-5">
        <div className="card-head"><div className="card-title"><UserCheck /> {t('br.rollCall')}</div><span className="small faint">{fmtDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
        {sunday && <div className="note mb">{t('att.O')}</div>}
        {staff.map((st) => {
          const cur = f.attendance[st.id]?.[day]
          return (
            <div key={st.id} className="list-item">
              <span className="avatar">{initials(st.name)}</span>
              <div className="grow"><div className="h3">{st.name}</div><div className="small faint">{t(`staff.${st.role}` as TKey)}{ids.length > 1 ? ` · ${bname(st.branchId)}` : ''}</div></div>
              <div className="seg" aria-label={`Attendance for ${st.name}`}>
                {MARKS.map((m) => <button key={m} className={cur === m ? 'on' : ''} title={t(`att.${m}` as TKey)} onClick={() => mark(st.id, m)}>{m}</button>)}
              </div>
            </div>
          )
        })}
        <div className="small faint mt-s">P {t('att.P')} · H {t('att.H')} · L {t('att.L')} · A {t('att.A')}</div>
        <button className="btn block mt" onClick={() => setAdding(true)}><Plus /> {t('br.addStaff')}</button>
      </div>

      <div className="card flush span-7">
        <div className="card-head" style={{ padding: '16px 18px 0' }}>
          <div className="card-title"><IndianRupee /> {title}</div>
          <div className="row wrap">
            <button className="btn sm" onClick={() => { downloadText(`fitcognix-payroll-${payMonth}.csv`, toCSV(rows), 'text/csv'); toast('CSV exported') }}><Download /> CSV</button>
            <button className="btn sm" onClick={() => { downloadExcel(`fitcognix-payroll-${payMonth}.xls`, rows, 'Payroll'); toast('Excel exported') }}><FileSpreadsheet /> Excel</button>
            <button className="btn sm" onClick={() => printDocument(title, reportHtml(title, ids.map(bname).join(', '), rows.map((r) => ({ ...r, gross: rupees(r.gross), net: rupees(r.net), employer_cost: rupees(r.employer_cost) })), ['days_paid', 'lop_days', 'fixed', 'pt_commission', 'gross', 'pf', 'esi', 'professional_tax', 'net', 'employer_cost']))}><FileText /> PDF</button>
          </div>
        </div>
        <div style={{ padding: '10px 18px 0' }} className="row wrap">
          {ids.map((id) => {
            const run = f.payroll.find((r) => r.branchId === id && r.month === payMonth)
            const status = run?.status ?? 'draft'
            return (
              <span key={id} className="row" style={{ gap: 6 }}>
                <span className="small">{bname(id)}</span>
                <span className={`tag ${status === 'paid' ? 'ok' : status === 'approved' ? 'volt' : 'warn'}`}>{t(`br.status.${status}` as TKey)}</span>
                {status === 'draft' && <button className="btn ghost sm" onClick={() => { setRun(id, 'approved'); toast(`${bname(id)} payroll approved`) }}><Check /> {t('br.approve')}</button>}
                {status === 'approved' && <button className="btn ghost sm" onClick={() => { setRun(id, 'paid'); toast(`${bname(id)} salaries marked paid`) }}><IndianRupee /> {t('br.markPaid')}</button>}
              </span>
            )
          })}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Employee</th><th className="r">{t('br.daysPaid')}</th><th className="r">{t('br.gross')}</th><th className="r">{t('br.deductions')}</th><th className="r">{t('br.net')}</th><th /></tr></thead>
            <tbody>
              {slips.map(({ st, p }) => (
                <tr key={st.id}>
                  <td><b style={{ fontWeight: 600 }}>{st.name}</b><div className="small faint">{t(`staff.${st.role}` as TKey)}{ids.length > 1 ? ` · ${bname(st.branchId)}` : ''}{p.commission ? ` · ${st.ptLastMonth} PT` : ''}</div></td>
                  <td className="r">{p.payableDays}<span className="faint small"> / {p.payableDays + p.lopDays}</span></td>
                  <td className="r">{rupees(p.gross)}</td>
                  <td className="r muted">{rupees(p.deductions)}</td>
                  <td className="r"><b>{rupees(p.net)}</b></td>
                  <td className="r"><button className="btn ghost sm" onClick={() => setSlip(st)}><FileText /> {t('br.payslip')}</button></td>
                </tr>
              ))}
              <tr><td><b>Total</b></td><td /><td className="r"><b>{rupees(sum(slips.map((x) => x.p.gross)))}</b></td><td className="r muted">{rupees(sum(slips.map((x) => x.p.deductions)))}</td><td className="r"><b>{rupees(sum(slips.map((x) => x.p.net)))}</b></td><td /></tr>
            </tbody>
          </table>
        </div>
        <div className="small faint" style={{ padding: '0 18px 16px' }}>PF 12% of basic (₹15,000 ceiling) · ESI 0.75% when gross ≤ ₹21,000 · Karnataka professional tax ₹200 from ₹25,000 · absences are loss of pay; weekly offs and paid leave are paid.</div>
      </div>

      <PayslipModal st={slip} month={payMonth} onClose={() => setSlip(null)} />
      <AddStaff open={adding} onClose={() => setAdding(false)} branches={scope.branches.filter((b) => ids.includes(b.id))} />
    </div>
  )
}

function PayslipModal({ st, month, onClose }: { st: StaffMember | null; month: string; onClose: () => void }) {
  const t = useT()
  const f = useStore((s) => s.franchise)!
  if (!st) return null
  const p = payslipFor(f, st, month)
  const branch = f.profiles.find((b) => b.id === st.branchId)
  const lines: [string, number][] = [['Basic + allowances (earned)', p.earnedFixed], ['PT commission', p.commission], ['Gross', p.gross], ['PF (employee 12%)', -p.pf], ['ESI (0.75%)', -p.esi], ['Professional tax', -p.professionalTax], ['Net pay', p.net]]
  const html = `<div class="row"><div><div class="brand">FitCognix</div><div class="muted">${escHtml(branch?.name)}, ${escHtml(branch?.city)} · GSTIN ${escHtml(branch?.gstin)}</div></div><div class="r"><h1>Payslip</h1><div class="muted">${escHtml(monthLabel(month))}</div></div></div>
<h2>${escHtml(st.name)}</h2><div class="muted">${escHtml(st.role.replace('_', ' '))} · joined ${escHtml(st.joined)} · ${p.payableDays} days paid, ${p.lopDays} loss of pay</div>
<table><tbody>${lines.map(([k, v]) => `<tr class="${k === 'Net pay' ? 'tot' : ''}"><td>${escHtml(k)}</td><td class="r">${escHtml(rupees(v))}</td></tr>`).join('')}</tbody></table>
<p class="muted">Employer cost ${escHtml(rupees(p.employerCost))} (incl. employer PF and ESI). Computer-generated payslip.</p>`
  return (
    <Modal open onClose={onClose} title={`${t('br.payslip')} · ${monthLabel(month)}`}>
      <div className="h3">{st.name}</div>
      <div className="small faint">{t(`staff.${st.role}` as TKey)} · {branch?.name} · {p.payableDays} {t('br.daysPaid').toLowerCase()}</div>
      <table className="table mt">
        <tbody>{lines.map(([k, v]) => <tr key={k}><td className={v < 0 ? 'muted' : ''}>{k === 'Net pay' || k === 'Gross' ? <b>{k}</b> : k}</td><td className="r">{k === 'Net pay' ? <b>{rupees(v)}</b> : rupees(v)}</td></tr>)}</tbody>
      </table>
      <div className="small faint mt-s">Employer cost {rupees(p.employerCost)}</div>
      <button className="btn mt" onClick={() => printDocument(`Payslip ${st.name} ${month}`, html)}><FileText /> PDF</button>
    </Modal>
  )
}

function AddStaff({ open, onClose, branches }: { open: boolean; onClose: () => void; branches: { id: string; name: string }[] }) {
  const t = useT()
  const [name, setName] = useState('')
  const [role, setRole] = useState<StaffRole>('trainer')
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '')
  const [basic, setBasic] = useState(16000)
  const [allow, setAllow] = useState(4000)
  const save = () => {
    if (name.trim().length < 2) return toast('Enter a name')
    update((s) => {
      s.franchise!.staff.push({ id: uid('st'), name: name.trim(), role, branchId: branchId || branches[0].id, phone: '', basic, allowances: allow, ptRate: role === 'trainer' ? 250 : 0, pf: true, joined: today(), ptLastMonth: 0 })
    })
    toast(`${name.trim()} added`)
    setName('')
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={t('br.addStaff')}>
      <div className="stack">
        <label className="field"><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Role</span>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {(['trainer', 'front_desk', 'housekeeping', 'manager'] as StaffRole[]).map((r) => <option key={r} value={r}>{t(`staff.${r}` as TKey)}</option>)}
          </select></label>
        <label className="field"><span className="label">{t('br.branch')}</span>
          <select className="select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <div className="grid g2">
          <label className="field"><span className="label">Basic / month (₹)</span><input className="input" type="number" min={0} value={basic} onChange={(e) => setBasic(Math.max(0, +e.target.value))} /></label>
          <label className="field"><span className="label">Allowances (₹)</span><input className="input" type="number" min={0} value={allow} onChange={(e) => setAllow(Math.max(0, +e.target.value))} /></label>
        </div>
        <button className="btn primary block" onClick={save}><Plus /> {t('common.add')}</button>
      </div>
    </Modal>
  )
}

/* ───────────── Transfers ───────────── */

function Transfers({ ids }: { ids: string[] }) {
  const t = useT()
  const scope = useScope()
  const f = useStore((s) => s.franchise)!
  const [open, setOpen] = useState(false)
  const list = f.transfers.filter((x) => ids.includes(x.from) || ids.includes(x.to)).sort((a, b) => b.requestedOn.localeCompare(a.requestedOn))
  const bname = (id: string) => f.profiles.find((p) => p.id === id)?.name ?? id
  const decide = (tr: Transfer, ok: boolean) => {
    update((s) => {
      const x = s.franchise!.transfers.find((y) => y.id === tr.id)!
      x.decidedBy = scope.actor
      x.decidedOn = today()
      if (!ok) { x.status = 'rejected'; return }
      const m = s.roster.find((r) => r.id === x.memberId)
      if (m) {
        const fresh = quoteFor(s.franchise!, m, x.to)
        if (!fresh.ok) { x.status = 'rejected'; return }
        const days = x.keepAllDays ? fresh.daysLeft : fresh.daysCarried
        m.branchId = x.to
        m.expires = iso(addDays(new Date(), days))
        Object.assign(x, { daysLeft: fresh.daysLeft, daysCarried: fresh.daysCarried, topUp: fresh.topUp, fee: fresh.fee })
        if (m.id === 'me') {
          s.profile.branchId = x.to
          s.membership.end = m.expires
        }
      }
      x.status = 'completed'
    })
    toast(ok ? `${tr.memberName} moved to ${bname(tr.to)}` : 'Transfer rejected')
  }
  return (
    <div className="grid g12">
      <div className="card flush span-12">
        <div className="card-head" style={{ padding: '16px 18px 0' }}>
          <div className="card-title"><ArrowRightLeft /> {t('br.tab.transfers')}</div>
          <button className="btn sm primary" onClick={() => setOpen(true)}><Plus /> {t('br.newTransfer')}</button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Member</th><th>{t('br.from')} → {t('br.to')}</th><th className="r">{t('br.daysLeft')}</th><th className="r">{t('br.daysCarried')}</th><th className="r">{t('br.topUp')}</th><th className="r">{t('br.fee')}</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.map((tr) => {
                const can = tr.status === 'requested' && canDecideTransfer(scope.owner ? 'owner' : 'manager', DEMO_MANAGER.branchId, tr.to)
                return (
                  <tr key={tr.id}>
                    <td><b style={{ fontWeight: 600 }}>{tr.memberName}</b><div className="small faint">{tr.reason} · {fmtDate(tr.requestedOn)} · {tr.requestedBy}</div></td>
                    <td>{bname(tr.from)} → {bname(tr.to)}</td>
                    <td className="r">{tr.daysLeft}</td>
                    <td className="r">{tr.keepAllDays ? tr.daysLeft : tr.daysCarried}</td>
                    <td className="r">{tr.topUp && tr.keepAllDays ? rupees(tr.topUp) : '—'}</td>
                    <td className="r">{tr.fee ? rupees(tr.fee) : 'Waived'}</td>
                    <td><span className={`tag ${tr.status === 'completed' ? 'ok' : tr.status === 'requested' ? 'warn' : tr.status === 'rejected' ? 'bad' : ''}`}>{t(`br.status.${tr.status}` as TKey)}</span>{tr.decidedBy && <div className="small faint">{tr.decidedBy}</div>}</td>
                    <td className="r" style={{ whiteSpace: 'nowrap' }}>
                      {can && <><button className="btn ghost sm" onClick={() => decide(tr, true)}><Check /> {t('br.approve')}</button><button className="btn ghost sm" onClick={() => decide(tr, false)}><X /> {t('br.reject')}</button></>}
                      {tr.status === 'requested' && !can && <span className="small faint">Awaiting {bname(tr.to)}</span>}
                    </td>
                  </tr>
                )
              })}
              {!list.length && <tr><td colSpan={8} className="faint">No transfers yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="small faint" style={{ padding: '0 18px 16px' }}>The source branch requests; the destination branch (or the owner) approves. Unused value moves with the member: a cheaper branch gives more days, a dearer one fewer — or the member pays the top-up to keep every day. ₹500 fee, waived on annual plans. Frozen memberships and unpaid dues must be settled first.</div>
      </div>
      <NewTransfer open={open} onClose={() => setOpen(false)} ids={ids} />
    </div>
  )
}

export function NewTransfer({ open, onClose, ids, memberId }: { open: boolean; onClose: () => void; ids: string[]; memberId?: string }) {
  const t = useT()
  const scope = useScope()
  const roster = useStore((s) => s.roster)
  const f = useStore((s) => s.franchise)!
  const profileName = useStore((s) => s.profile.name)
  const candidates = useMemo(() => roster.filter((m) => ids.includes(m.branchId)).sort((a, b) => a.name.localeCompare(b.name)), [roster, ids.join()])
  const [mid, setMid] = useState(memberId ?? '')
  const m = roster.find((x) => x.id === (memberId ?? mid))
  const dests = f.profiles.filter((p) => p.status === 'live' && p.id !== m?.branchId)
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [keep, setKeep] = useState(false)
  if (!open) return null
  const dest = to || dests[0]?.id || ''
  const q = m && dest ? quoteFor(f, m, dest) : null
  const submit = () => {
    if (!m || !q || !q.ok) return
    update((s) => {
      s.franchise!.transfers.unshift({
        id: uid('tr'), memberId: m.id, memberName: m.id === 'me' ? profileName : m.name, from: m.branchId, to: dest, requestedOn: today(), requestedBy: memberId ? 'Member (app)' : scope.actor,
        reason: reason.trim() || 'Member request', status: 'requested', daysLeft: q.daysLeft, daysCarried: q.daysCarried, topUp: q.topUp, fee: q.fee, keepAllDays: keep && q.topUp > 0,
      })
    })
    toast('Transfer requested')
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={t('br.newTransfer')}>
      <div className="stack">
        {!memberId && (
          <label className="field"><span className="label">Member</span>
            <select className="select" value={mid} onChange={(e) => setMid(e.target.value)}>
              <option value="">Choose…</option>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.name} · {f.profiles.find((p) => p.id === c.branchId)?.name} · {PLAN_BY_ID[c.planId].name}</option>)}
            </select></label>
        )}
        <label className="field"><span className="label">{t('br.to')}</span>
          <select className="select" value={dest} onChange={(e) => setTo(e.target.value)}>{dests.map((d) => <option key={d.id} value={d.id}>{d.name}, {d.city}</option>)}</select></label>
        <label className="field"><span className="label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Moved house, new office…" /></label>
        {q && (q.ok ? (
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <div className="row between small"><span className="muted">{t('br.daysLeft')}</span><b>{q.daysLeft}</b></div>
            <div className="row between small"><span className="muted">Credit carried</span><b>{rupees(q.credit)}</b></div>
            <div className="row between small"><span className="muted">{t('br.daysCarried')}</span><b>{keep && q.topUp ? q.daysLeft : q.daysCarried}</b></div>
            {q.topUp > 0 && (
              <label className="row small mt-s" style={{ gap: 8 }}><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Pay {rupees(q.topUp)} {t('br.topUp').toLowerCase()} to keep all {q.daysLeft} days</label>
            )}
            <div className="row between small mt-s"><span className="muted">{t('br.fee')}</span><b>{q.fee ? rupees(q.fee) : 'Waived (annual plan)'}</b></div>
          </div>
        ) : <div className="note warn"><X /><div>{q.reason}</div></div>)}
        <button className="btn primary block" disabled={!q?.ok} onClick={submit}><ArrowRightLeft /> {t('br.newTransfer')}</button>
      </div>
    </Modal>
  )
}

/* ───────────── Franchise onboarding (owner) ───────────── */

function Onboarding() {
  const t = useT()
  const f = useStore((s) => s.franchise)!
  const [adding, setAdding] = useState(false)
  const toggle = (a: FranchiseApplication, step: (typeof ONBOARDING_STEPS)[number]) => update((s) => {
    const x = s.franchise!.applications.find((y) => y.id === a.id)!
    if (x.liveBranchId) return
    x.steps = { ...x.steps, [step]: !x.steps[step] }
  })
  const goLive = (a: FranchiseApplication) => {
    const id = `${a.city.slice(0, 3).toLowerCase()}-${a.name.replace(/[^a-z]/gi, '').slice(0, 3).toLowerCase()}`
    update((s) => {
      const fr = s.franchise!
      const x = fr.applications.find((y) => y.id === a.id)!
      x.steps = { ...x.steps, golive: true }
      x.liveBranchId = id
      if (!fr.profiles.some((p) => p.id === id)) {
        fr.profiles.push({
          id, name: a.name, city: a.city, model: a.model, royaltyPct: a.model === 'franchise' ? a.royaltyPct : 0, status: 'live', openedOn: today(), partner: a.partner, gstin: a.gstin, sqft: 4500, priceFactor: 0.9,
          costs: { Rent: 30000, 'Electricity & water': 9000, 'Equipment servicing': 3000, Marketing: 15000, 'Housekeeping supplies': 2000, 'Software & payments': 2000 }, renewalPct: 0,
        })
        fr.staff.push({ id: uid('st'), name: `${a.partner} (partner-manager)`, role: 'manager', branchId: id, phone: a.phone, basic: 25000, allowances: 8000, ptRate: 0, pf: true, joined: today(), ptLastMonth: 0 })
      }
    })
    toast(`${a.name}, ${a.city} is live`)
  }
  return (
    <div className="grid g12">
      <div className="span-12 row between">
        <div className="small muted">Every branch goes through the same eight steps. Go-live opens the branch in the switcher, the P&L and the transfer list.</div>
        <button className="btn primary" onClick={() => setAdding(true)}><Plus /> {t('br.newApplication')}</button>
      </div>
      {f.applications.map((a) => {
        const p = onboardingProgress(a.steps)
        return (
          <div key={a.id} className="card span-6">
            <div className="card-head">
              <div><div className="card-title">{a.name}, {a.city}</div><div className="small faint">{a.partner} · {a.phone} · GSTIN {a.gstin} {gstinValid(a.gstin) ? '✓' : '(check)'}</div></div>
              <span className={`tag ${a.liveBranchId ? 'ok' : 'warn'}`}>{a.liveBranchId ? 'Live' : `${p.complete}/${p.total}`}</span>
            </div>
            <Bar value={p.pct} max={100} />
            <div className="small faint mt-s">{a.model === 'franchise' ? `${t('br.franchise')} · ${t('br.royalty')} ${a.royaltyPct}%` : t('br.company')} · since {fmtDate(a.createdOn)}{p.next && !a.liveBranchId ? ` · ${t('br.nextStep')}: ${STEP_LABEL[p.next]}` : ''}</div>
            <div className="stack tight mt">
              {ONBOARDING_STEPS.filter((s) => s !== 'golive').map((s) => (
                <button key={s} className="row small" style={{ gap: 8, background: 'none', border: 0, padding: '4px 0', textAlign: 'left', color: 'inherit' }} onClick={() => toggle(a, s)} disabled={!!a.liveBranchId}>
                  {a.steps[s] ? <CheckCircle2 size={16} className="up" /> : <Circle size={16} className="faint" />}{STEP_LABEL[s]}
                </button>
              ))}
            </div>
            {!a.liveBranchId && <button className="btn block mt" disabled={!p.readyToLaunch} onClick={() => goLive(a)}><Rocket /> {t('br.goLive')}</button>}
          </div>
        )
      })}
      <NewApplication open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

function NewApplication({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const [v, setV] = useState({ name: '', city: '', partner: '', phone: '', gstin: '', royaltyPct: 8 })
  const gstOk = gstinValid(v.gstin.toUpperCase())
  const ok = v.name.trim().length > 1 && v.city.trim().length > 1 && v.partner.trim().length > 1 && /^\+?91?[ -]?[6-9]\d{4}[ -]?\d{5}$/.test(v.phone.trim()) && gstOk
  const save = () => {
    update((s) => {
      s.franchise!.applications.unshift({ id: uid('fa'), name: v.name.trim(), city: v.city.trim(), partner: v.partner.trim(), phone: v.phone.trim(), gstin: v.gstin.toUpperCase(), model: 'franchise', royaltyPct: v.royaltyPct, createdOn: today(), steps: { loi: true } })
    })
    toast('Application added')
    setV({ name: '', city: '', partner: '', phone: '', gstin: '', royaltyPct: 8 })
    onClose()
  }
  const field = (k: keyof typeof v, label: string, extra: Record<string, unknown> = {}) => (
    <label className="field"><span className="label">{label}</span><input className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: k === 'royaltyPct' ? Math.min(20, Math.max(0, +e.target.value)) : e.target.value })} {...extra} /></label>
  )
  return (
    <Modal open={open} onClose={onClose} title={t('br.newApplication')}>
      <div className="stack">
        <div className="grid g2">{field('name', 'Locality')}{field('city', 'City')}</div>
        <div className="grid g2">{field('partner', 'Franchise partner')}{field('phone', 'Mobile', { placeholder: '+91 98xxx xxxxx' })}</div>
        {field('gstin', 'GSTIN', { placeholder: '29XXXXX0000X1Z0', style: { textTransform: 'uppercase' } })}
        {v.gstin && !gstOk && <div className="small down">GSTIN format or checksum is wrong.</div>}
        {field('royaltyPct', `${t('br.royalty')} %`, { type: 'number', step: 0.5 })}
        <button className="btn primary block" disabled={!ok} onClick={save}><Plus /> {t('br.newApplication')}</button>
      </div>
    </Modal>
  )
}
