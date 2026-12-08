import { useMemo, useState } from 'react'
import { Apple, ClipboardPen, NotebookText, Salad, ShieldCheck, Users } from 'lucide-react'
import { update, useStore } from '../lib/store'
import { PageHead, Switch, toast } from '../components/ui'
import { Rich } from '../components/Rich'
import { StaffInbox } from '../components/Thread'
import { DIETITIANS, demoMeals, dietitianMembers } from '../data/community'
import { FOOD_BY_ID } from '../data/foods'
import { dietPlanProblems } from '../lib/community'
import { totals } from '../lib/derived'
import { pushInbox } from '../lib/notify'
import { addDays, fmtDate, initials, iso, today, uid } from '../lib/util'
import type { MealLog, MealSlot, RosterMember } from '../lib/types'

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner']
const DIETITIAN = DIETITIANS[0]

export default function Dietitian() {
  const roster = useStore((s) => s.roster)
  const profile = useStore((s) => s.profile)
  const myMeals = useStore((s) => s.meals)
  const plans = useStore((s) => s.dietPlans ?? [])
  const members = useMemo(() => dietitianMembers(roster), [roster])
  const [sel, setSel] = useState<string>('me')
  const td = today()

  const target = (m: RosterMember) => m.id === 'me'
    ? { kcal: profile.targetKcal, p: profile.targetProtein }
    : { kcal: m.targetKcal ?? (m.gender === 'female' ? 1700 : 2100), p: m.targetProtein ?? Math.round(m.currentWeight * 1.2) }
  const mealsOf = (id: string): MealLog[] => (id === 'me' ? myMeals.filter((x) => x.date >= iso(addDays(td, -6))) : demoMeals(id, 7, td))

  const rows = useMemo(() => members.map((m) => {
    const meals = mealsOf(m.id)
    const days = new Set(meals.map((x) => x.date)).size
    const tot = totals(meals)
    const tg = target(m)
    return { m, days, kcal: days ? Math.round(tot.kcal / days) : 0, p: days ? Math.round(tot.p / days) : 0, tg, loggedToday: meals.some((x) => x.date === td), plan: plans.find((p) => p.memberId === m.id && p.active) }
  }), [members, myMeals, plans, profile]) // eslint-disable-line react-hooks/exhaustive-deps

  const cur = rows.find((r) => r.m.id === sel) ?? rows[0]
  const curName = cur.m.id === 'me' ? profile.name : cur.m.name

  return (
    <div>
      <PageHead eyebrow={`Dietitian desk · ${DIETITIAN.credential}`} title={DIETITIAN.name} />
      <div className="grid g4 mb">
        <div className="card kpi"><span className="eyebrow">Assigned members</span><span className="v">{rows.length}</span><span className="d muted">across all branches</span></div>
        <div className="card kpi"><span className="eyebrow">Logged today</span><span className="v">{rows.filter((r) => r.loggedToday).length}</span><span className="d muted">food diary entries</span></div>
        <div className="card kpi"><span className="eyebrow">Under protein target</span><span className="v" style={{ color: 'var(--warn)' }}>{rows.filter((r) => r.days && r.p < r.tg.p * 0.8).length}</span><span className="d muted">7-day average &lt; 80 %</span></div>
        <div className="card kpi"><span className="eyebrow">Active plans</span><span className="v">{plans.filter((p) => p.active && p.dietitianId === DIETITIAN.id).length}</span><span className="d muted">members see “Dietitian plan”</span></div>
      </div>

      <div className="grid g12">
        <div className="card flush span-5">
          <div className="card-head" style={{ padding: '16px 18px 0' }}><div className="card-title"><Users /> My members · last 7 days</div></div>
          <div className="table-wrap" style={{ maxHeight: 560, overflow: 'auto' }}>
            <table className="table">
              <thead><tr><th>Member</th><th className="r">kcal / day</th><th className="r">Protein</th><th className="r">Days</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.m.id} onClick={() => setSel(r.m.id)} style={{ cursor: 'pointer', background: r.m.id === cur.m.id ? 'var(--accent-soft)' : undefined }}>
                    <td><span className="row"><span className="avatar">{initials(r.m.id === 'me' ? profile.name : r.m.name)}</span><span><b style={{ fontWeight: 600 }}>{r.m.id === 'me' ? profile.name : r.m.name}</b>{r.plan && <span className="small faint" style={{ display: 'block' }}>Plan active</span>}</span></span></td>
                    <td className={`r ${r.kcal > r.tg.kcal * 1.1 ? 'down' : ''}`}>{r.kcal || '—'}<span className="faint small"> / {r.tg.kcal}</span></td>
                    <td className={`r ${r.days && r.p < r.tg.p * 0.8 ? 'down' : ''}`}>{r.p || '—'}<span className="faint small"> / {r.tg.p} g</span></td>
                    <td className="r">{r.days}/7</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="span-7 stack">
          <FoodDiary name={curName} meals={mealsOf(cur.m.id)} target={cur.tg} />
          <PlanWriter key={cur.m.id} memberId={cur.m.id} name={curName} target={cur.tg} />
        </div>

        <StaffInbox staffId={DIETITIAN.id} />
      </div>
    </div>
  )
}

function FoodDiary({ name, meals, target }: { name: string; meals: MealLog[]; target: { kcal: number; p: number } }) {
  const days = [...new Set(meals.map((m) => m.date))].sort().reverse()
  const [day, setDay] = useState(0)
  const d = days[Math.min(day, days.length - 1)]
  const list = meals.filter((m) => m.date === d)
  const tot = totals(list)
  return (
    <div className="card">
      <div className="card-head"><div className="card-title"><NotebookText /> {name}’s food log</div>
        {days.length > 0 && <select className="select" style={{ width: 150, height: 30 }} value={day} onChange={(e) => setDay(+e.target.value)} aria-label="Day">{days.map((x, i) => <option key={x} value={i}>{fmtDate(x, { weekday: 'short', day: 'numeric', month: 'short' })}</option>)}</select>}
      </div>
      {d ? (
        <>
          <div className="grid g2">
            {SLOTS.map((slot) => {
              const items = list.filter((m) => m.slot === slot)
              return (
                <div key={slot} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10 }}>
                  <div className="eyebrow">{slot}</div>
                  {items.length ? items.map((m) => { const f = FOOD_BY_ID[m.foodId]; return f ? <div key={m.id} className="row between small" style={{ padding: '5px 0' }}><span>{f.name} <span className="faint">× {m.qty}</span></span><span className="faint">{Math.round(f.kcal * m.qty)}</span></div> : null }) : <div className="small faint" style={{ padding: '5px 0' }}>Not logged</div>}
                </div>
              )
            })}
          </div>
          <div className="row between mt small"><span className="muted">Day total</span><span><b>{Math.round(tot.kcal)}</b> / {target.kcal} kcal · <b>{Math.round(tot.p)}</b> / {target.p} g protein · C {Math.round(tot.c)} g · F {Math.round(tot.f)} g</span></div>
        </>
      ) : <div className="empty">No meals logged in the last 7 days.</div>}
    </div>
  )
}

function PlanWriter({ memberId, name, target }: { memberId: string; name: string; target: { kcal: number; p: number } }) {
  const allPlans = useStore((s) => s.dietPlans)
  const plans = useMemo(() => (allPlans ?? []).filter((p) => p.memberId === memberId), [allPlans, memberId])
  const minor = useStore((s) => memberId === 'me' && (s.profile.minor || s.profile.age < 18))
  const [f, setF] = useState({ title: `${name.split(' ')[0]}’s plan · ${target.kcal} kcal`, kcal: target.kcal, protein: target.p, content: '' })
  const problems = dietPlanProblems(f.kcal, f.content)
  const save = () => {
    update((s) => {
      s.dietPlans ??= []
      s.dietPlans.forEach((p) => { if (p.memberId === memberId) p.active = false })
      s.dietPlans.unshift({ id: uid('dp'), memberId, dietitianId: DIETITIAN.id, title: f.title.trim(), kcal: f.kcal, protein: f.protein, content: f.content.trim(), createdAt: today(), active: true })
      if (memberId === 'me') pushInbox(s, { kind: 'plan', title: 'New dietitian plan', body: `${DIETITIAN.name} wrote “${f.title.trim()}”.`, link: '/nutrition?tab=plan' })
    })
    toast(`Plan shared with ${name.split(' ')[0]}`)
    setF({ ...f, content: '' })
  }
  return (
    <div className="card">
      <div className="card-head"><div className="card-title"><ClipboardPen /> Write a diet plan</div></div>
      {minor && <div className="note warn mb"><ShieldCheck /><div>Under-18 member: keep it food-first and family-meal friendly. AI diet drafts are switched off for this member.</div></div>}
      <div className="grid g2">
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Title</span><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field"><span className="label">Calories / day</span><input className="input" type="number" step={50} value={f.kcal} onChange={(e) => setF({ ...f, kcal: +e.target.value })} /></label>
        <label className="field"><span className="label">Protein (g)</span><input className="input" type="number" value={f.protein} onChange={(e) => setF({ ...f, protein: +e.target.value })} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Plan (markdown: ## headings, - lists, **bold**)</span><textarea className="textarea" rows={7} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder={'## Breakfast\n- 2 idli + sambar + 1 boiled egg\n## Lunch\n- 2 chapati, dal, palya, curd'} /></label>
      </div>
      {f.content.length > 0 && problems.length > 0 && <div className="note bad mt-s small"><Apple /><div>{problems.join(' ')}</div></div>}
      <button className="btn primary block mt" disabled={problems.length > 0 || f.title.trim().length < 3} onClick={save}><Salad /> Share with {name.split(' ')[0]}</button>
      {plans.length > 0 && (
        <>
          <div className="divider" />
          <div className="label">Plans for {name.split(' ')[0]}</div>
          {plans.map((p) => (
            <details key={p.id} className="list-item" style={{ display: 'block' }}>
              <summary className="row between" style={{ cursor: 'pointer' }}>
                <span><b style={{ fontWeight: 600 }}>{p.title}</b> <span className="small faint">· {fmtDate(p.createdAt)} · {p.kcal} kcal · {p.protein} g</span></span>
                <span onClick={(e) => e.stopPropagation()}><Switch on={p.active} label="Active" onChange={(v) => update((s) => { s.dietPlans!.forEach((x) => { if (x.memberId === memberId) x.active = v && x.id === p.id }) })} /></span>
              </summary>
              <div className="small mt-s" style={{ color: 'var(--text-2)' }}><Rich text={p.content} /></div>
            </details>
          ))}
        </>
      )}
    </div>
  )
}
