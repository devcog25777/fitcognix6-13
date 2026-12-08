import { useState } from 'react'
import { Plus, Tag as TagIcon } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { useScope } from '../lib/scope'
import { addDays, fmtDate, iso, today } from '../lib/util'
import { Switch, toast } from './ui'

/** Discount coupons: the owner manages network-wide codes; a branch manager sees and creates codes for their own branch only. */
export function CouponsCard() {
  const scope = useScope()
  const coupons = useStore((s) => s.coupons ?? [])
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<'percent' | 'flat'>('percent')
  const [value, setValue] = useState(10)
  const [days, setDays] = useState(30)
  const visible = coupons.filter((c) => scope.owner || !c.branchId || c.branchId === scope.branchId)
  const editable = (branchId?: string) => scope.owner || branchId === scope.branchId
  const add = () => {
    const c = code.trim().toUpperCase()
    if (!/^[A-Z0-9]{4,20}$/.test(c)) return toast('Use 4–20 letters or digits')
    if (coupons.some((x) => x.code === c)) return toast('That code already exists')
    if (kind === 'percent' && (value < 1 || value > 50)) return toast('Percent off must be 1–50')
    update((s) => {
      s.coupons = [{ code: c, kind, value, validTill: iso(addDays(new Date(), days)), maxUses: 100, used: 0, plans: [], active: true, ...(scope.owner && scope.branchId === 'all' ? {} : { branchId: scope.branchId }) }, ...(s.coupons ?? [])]
    })
    setCode('')
    toast(`${c} created`)
  }
  return (
    <div className="card span-12">
      <div className="card-head"><div className="card-title"><TagIcon /> Discount coupons</div><span className="small faint">Applied at checkout; shown on the GST invoice</span></div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Code</th><th>Offer</th><th>Scope</th><th className="r">Used</th><th>Valid till</th><th className="r">Active</th></tr></thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.code}>
                <td><b>{c.code}</b></td>
                <td>{c.kind === 'percent' ? `${c.value}% off` : `₹${c.value} off`}{c.plans.length ? <span className="small faint"> · {c.plans.join(', ')}</span> : null}</td>
                <td className="small">{c.branchId ? scope.all.find((b) => b.id === c.branchId)?.name ?? c.branchId : 'All branches'}</td>
                <td className="r">{c.used}/{c.maxUses}</td>
                <td className={c.validTill < today() ? 'down' : ''}>{fmtDate(c.validTill, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                <td className="r">{editable(c.branchId) ? <Switch on={c.active} label={`Toggle ${c.code}`} onChange={(v) => update((s) => { const x = s.coupons!.find((y) => y.code === c.code); if (x) x.active = v })} /> : <span className="small faint">{c.active ? 'on' : 'off'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row wrap mt" style={{ gap: 8 }}>
        <input className="input" style={{ width: 160, textTransform: 'uppercase' }} placeholder="CODE" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Coupon code" />
        <select className="select" style={{ width: 120 }} value={kind} onChange={(e) => setKind(e.target.value as 'percent' | 'flat')} aria-label="Type"><option value="percent">% off</option><option value="flat">₹ off</option></select>
        <input className="input" style={{ width: 100 }} type="number" min={1} value={value} onChange={(e) => setValue(Math.max(1, +e.target.value))} aria-label="Value" />
        <select className="select" style={{ width: 130 }} value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Valid for"><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select>
        <button className="btn" onClick={add}><Plus /> Create</button>
      </div>
    </div>
  )
}
