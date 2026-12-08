import { useMemo, useState } from 'react'
import { Rich } from '../components/Rich'
import { Bar as RBar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Camera, ChevronLeft, ChevronRight, ClipboardCheck, Droplet, Loader2, Plus, Salad, Search, ShieldAlert, ShoppingBasket, Trash2, Wand2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { DIETITIAN_BY_ID } from '../data/community'
import { aiDietAllowed, dietPlanVisible } from '../lib/community'
import { useStore, update, getState } from '../lib/store'
import { useT, type TKey } from '../lib/i18n'
import { Bar, ChartTip, Modal, PageHead, Ring, Seg, toast } from '../components/ui'
import { FOODS, FOOD_BY_ID, matchesDiet, type Diet, type Food, type FoodCategory } from '../data/foods'
import { totals } from '../lib/derived'
import { addDays, compressImage, fmtDate, iso, today, uid } from '../lib/util'
import type { MealSlot } from '../lib/types'
import { buildWeekPlan, groceryList } from '../lib/mealplan'
import { aiConsented, ask, dietPlanPrompt } from '../ai/coach'
import { AllProvidersFailed } from '../ai/router'

type Tab = 'log' | 'foods' | 'plan'
const SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' }, { id: 'lunch', label: 'Lunch' }, { id: 'snack', label: 'Snacks' }, { id: 'dinner', label: 'Dinner' },
]
const DIET_MARK: Record<Diet, string> = { vegan: 'var(--ok)', veg: 'var(--ok)', egg: 'var(--warn)', nonveg: 'var(--danger)' }

export default function Nutrition() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(['log', 'foods', 'plan'].includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'log')
  return (
    <div>
      <PageHead eyebrow="Food & water" title="Nutrition">
        <Seg<Tab> value={tab} onChange={setTab} options={[{ v: 'log', label: 'Food log' }, { v: 'foods', label: 'Indian food database' }, { v: 'plan', label: 'Weekly plan' }]} />
      </PageHead>
      {tab === 'log' && <FoodLog />}
      {tab === 'foods' && <FoodDB />}
      {tab === 'plan' && <WeekPlan />}
    </div>
  )
}

function DietFilter({ value, onChange }: { value: 'all' | Diet; onChange: (d: 'all' | Diet) => void }) {
  const t = useT()
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      {([['all', 'common.all'], ['veg', 'common.veg'], ['vegan', 'common.vegan'], ['egg', 'common.egg'], ['nonveg', 'common.nonveg']] as ['all' | Diet, TKey][]).map(([d, k]) => (
        <button key={d} className={`chip ${value === d ? 'on' : ''}`} onClick={() => onChange(d)}>
          {d !== 'all' && <span className="dot" style={{ background: DIET_MARK[d] }} />}{t(k)}
        </button>
      ))}
    </div>
  )
}

function FoodPicker({ slot, date, onClose }: { slot: MealSlot | null; date: string; onClose: () => void }) {
  const profileDiet = useStore((s) => s.profile.diet)
  const [q, setQ] = useState('')
  const [diet, setDiet] = useState<'all' | Diet>(profileDiet === 'nonveg' ? 'all' : profileDiet)
  const [sel, setSel] = useState<Food | null>(null)
  const [qty, setQty] = useState(1)
  const list = FOODS.filter((f) => matchesDiet(f, diet) && f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60)
  const add = () => {
    if (!sel || !slot) return
    update((s) => { s.meals.push({ id: uid('ml'), date, slot, foodId: sel.id, qty }) })
    toast(`${sel.name} added`)
    setSel(null); setQty(1); onClose()
  }
  return (
    <Modal open={!!slot} onClose={onClose} title={`Add to ${SLOTS.find((s) => s.id === slot)?.label ?? ''}`} wide>
      {!sel ? (
        <>
          <div className="row" style={{ position: 'relative' }}>
            <Search style={{ position: 'absolute', left: 10, width: 16, color: 'var(--text-3)' }} />
            <input className="input" style={{ paddingLeft: 34 }} autoFocus placeholder="Idli, ragi mudde, chicken sukka…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="mt-s"><DietFilter value={diet} onChange={setDiet} /></div>
          <div className="mt" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {list.map((f) => (
              <button key={f.id} className="list-item" style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left' }} onClick={() => setSel(f)}>
                <span className="dot" style={{ background: DIET_MARK[f.diet] }} />
                <div className="grow"><div className="h3">{f.name}</div><div className="small faint">{f.serving}</div></div>
                <div className="small" style={{ textAlign: 'right' }}><b>{f.kcal}</b> kcal<div className="faint">P {f.p} · C {f.c} · F {f.f}</div></div>
              </button>
            ))}
            {!list.length && <div className="empty">No match. Try “dal” or “roti”.</div>}
          </div>
        </>
      ) : (
        <div>
          <div className="h2">{sel.name}</div>
          <div className="faint">{sel.serving} per serving</div>
          <div className="row mt">
            <button className="btn icon" onClick={() => setQty(Math.max(0.5, qty - 0.5))}>−</button>
            <div className="num" style={{ fontSize: 36, width: 70, textAlign: 'center' }}>{qty}</div>
            <button className="btn icon" onClick={() => setQty(qty + 0.5)}>+</button>
            <span className="faint">servings</span>
          </div>
          <div className="grid g4 mt">
            {[['kcal', sel.kcal], ['Protein', sel.p], ['Carbs', sel.c], ['Fat', sel.f]].map(([k, v]) => (
              <div key={k as string} className="kpi"><span className="faint small">{k}</span><span className="v" style={{ fontSize: 26 }}>{Math.round((v as number) * qty * 10) / 10}</span></div>
            ))}
          </div>
          <div className="row mt"><button className="btn ghost" onClick={() => setSel(null)}>Back</button><button className="btn primary grow" onClick={add}><Plus /> Add</button></div>
        </div>
      )}
    </Modal>
  )
}

function PhotoLog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [img, setImg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const run = async () => {
    if (!img) return
    setBusy(true); setErr(null); setOut(null)
    try {
      const r = await ask('vision', getState(), [{ role: 'user', content: [
        { type: 'text', text: 'Identify the Indian dishes on this plate. For each: name, estimated portion, kcal, protein g. Then a total line. Be conservative and say if unsure.' },
        { type: 'image_url', image_url: { url: img } },
      ] }], { maxTokens: 500 })
      setOut(`${r.text}\n\n— ${r.provider} · ${r.model}`)
    } catch (e) {
      setErr(e instanceof AllProvidersFailed
        ? 'No vision-capable provider is enabled. Turn on Gemini, OpenRouter, Mistral or OpenAI in Settings → AI providers.'
        : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Log from a photo">
      <p className="muted small">The photo is sent only to the vision provider you enabled and is not stored.</p>
      <label className="photo-slot mt" style={{ aspectRatio: '4/3', cursor: 'pointer' }}>
        {img ? <img src={img} alt="Meal" /> : <span className="row"><Camera /> Choose or take a photo</span>}
        <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setImg(await compressImage(f, 768)); setOut(null) } }} />
      </label>
      <button className="btn primary block mt" disabled={!img || busy} onClick={run}>{busy ? <><Loader2 className="spin" /> Reading plate…</> : 'Estimate calories'}</button>
      {out && <div className="note mt" style={{ whiteSpace: 'pre-wrap' }}>{out}</div>}
      {err && <div className="note warn mt">{err}</div>}
    </Modal>
  )
}

function FoodLog() {
  const t = useT()
  const profile = useStore((s) => s.profile)
  const meals = useStore((s) => s.meals)
  const water = useStore((s) => s.water)
  const [date, setDate] = useState(today())
  const [slot, setSlot] = useState<MealSlot | null>(null)
  const [photo, setPhoto] = useState(false)
  const dayMeals = useMemo(() => meals.filter((m) => m.date === date), [meals, date])
  const tot = totals(dayMeals)
  const glasses = water[date] ?? 0
  const macroTargets = { c: Math.round((profile.targetKcal * 0.45) / 4), f: Math.round((profile.targetKcal * 0.27) / 9) }
  const week = useMemo(() => Array.from({ length: 7 }, (_, n) => {
    const d = iso(addDays(new Date(), n - 6))
    const x = totals(meals.filter((m) => m.date === d))
    return { d: fmtDate(d, { weekday: 'short' }), kcal: Math.round(x.kcal), protein: Math.round(x.p) }
  }), [meals])

  return (
    <div className="grid g12">
      <div className="span-8 stack">
        <div className="row between day-nav">
          <div className="row">
            <button className="btn icon" onClick={() => setDate(iso(addDays(date, -1)))} aria-label="Previous day"><ChevronLeft /></button>
            <div className="h3" style={{ minWidth: 150, textAlign: 'center' }}>{date === today() ? 'Today' : fmtDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}</div>
            <button className="btn icon" disabled={date >= today()} onClick={() => setDate(iso(addDays(date, 1)))} aria-label="Next day"><ChevronRight /></button>
          </div>
          <button className="btn" onClick={() => setPhoto(true)}><Camera /> Photo log</button>
        </div>
        {SLOTS.map((s) => {
          const items = dayMeals.filter((m) => m.slot === s.id)
          const st = totals(items)
          return (
            <div key={s.id} className="card">
              <div className="card-head">
                <div className="row"><span className="h2">{s.label}</span><span className="faint small">{Math.round(st.kcal)} kcal · {Math.round(st.p)} g protein</span></div>
                <button className="btn sm" onClick={() => setSlot(s.id)}><Plus /> {t('common.add')}</button>
              </div>
              {items.length ? items.map((m) => {
                const f = FOOD_BY_ID[m.foodId]
                return (
                  <div key={m.id} className="list-item" style={{ padding: '9px 0' }}>
                    <span className="dot" style={{ background: DIET_MARK[f.diet] }} />
                    <div className="grow"><div>{f.name}</div><div className="small faint">{m.qty} × {f.serving}</div></div>
                    <div className="small" style={{ textAlign: 'right', minWidth: 90 }}><b>{Math.round(f.kcal * m.qty)}</b> kcal<div className="faint">{Math.round(f.p * m.qty)} g P</div></div>
                    <button className="btn ghost icon sm" aria-label="Remove" onClick={() => update((x) => { x.meals = x.meals.filter((y) => y.id !== m.id) })}><Trash2 /></button>
                  </div>
                )
              }) : <div className="faint small">Nothing logged.</div>}
            </div>
          )
        })}
      </div>
      <div className="span-4 stack">
        <div className="card">
          <div className="card-title mb">Day total</div>
          <div className="row" style={{ gap: 18 }}>
            <Ring value={tot.kcal} max={profile.targetKcal} size={120}>
              <div><div className="num" style={{ fontSize: 28 }}>{Math.round(tot.kcal)}</div><div className="faint small">kcal</div></div>
            </Ring>
            <div className="stack grow">
              {[['Protein', tot.p, profile.targetProtein], ['Carbs', tot.c, macroTargets.c], ['Fat', tot.f, macroTargets.f]].map(([k, v, m]) => (
                <div key={k as string}><div className="row between small"><span className="muted">{k}</span><span><b>{Math.round(v as number)}</b>/{m} g</span></div><Bar value={v as number} max={m as number} /></div>
              ))}
            </div>
          </div>
          <div className="small faint mt">Target {profile.targetKcal} kcal · {profile.targetProtein} g protein · set by your goal</div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title"><Droplet /> {t('dash.water')}</div><span className="num" style={{ fontSize: 22 }}>{glasses}/{profile.waterGoal}</span></div>
          <div className="water-cups">
            {Array.from({ length: profile.waterGoal }, (_, n) => (
              <button key={n} className={n < glasses ? 'full' : ''} aria-label={`${n + 1}`} onClick={() => update((s) => { s.water[date] = n < glasses ? n : n + 1 })} />
            ))}
          </div>
          <div className="row mt-s">
            <button className="btn sm" onClick={() => update((s) => { s.water[date] = Math.max(0, glasses - 1) })}>−1</button>
            <button className="btn sm primary" onClick={() => update((s) => { s.water[date] = glasses + 1 })}>+ 250 ml</button>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Last 7 days</div><span className="small faint">kcal vs target</span></div>
          <div style={{ height: 170 }}>
            <ResponsiveContainer>
              <BarChart data={week} margin={{ left: 0, right: 4, top: 6 }}>
                <XAxis dataKey="d" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={36} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip />} />
                <ReferenceLine y={profile.targetKcal} stroke="var(--text-3)" strokeDasharray="4 3" />
                <RBar dataKey="kcal" name="kcal" fill="var(--accent)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="row between small mt-s"><span className="faint">Avg protein</span><b>{Math.round(week.filter((w) => w.kcal).reduce((a, w) => a + w.protein, 0) / Math.max(1, week.filter((w) => w.kcal).length))} g / {profile.targetProtein} g</b></div>
        </div>
      </div>
      <FoodPicker slot={slot} date={date} onClose={() => setSlot(null)} />
      <PhotoLog open={photo} onClose={() => setPhoto(false)} />
    </div>
  )
}

function FoodDB() {
  const [q, setQ] = useState('')
  const [diet, setDiet] = useState<'all' | Diet>('all')
  const [cat, setCat] = useState<'all' | FoodCategory>('all')
  const [slotFor, setSlotFor] = useState<Food | null>(null)
  const cats = [...new Set(FOODS.map((f) => f.cat))]
  const list = FOODS.filter((f) => matchesDiet(f, diet) && (cat === 'all' || f.cat === cat) && f.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <div className="row wrap mb">
        <div className="row" style={{ position: 'relative', width: 240 }}>
          <Search style={{ position: 'absolute', left: 10, width: 16, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34 }} placeholder={`Search ${FOODS.length} foods`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" style={{ width: 160 }} value={cat} onChange={(e) => setCat(e.target.value as FoodCategory)}>
          <option value="all">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <DietFilter value={diet} onChange={setDiet} />
      </div>
      <div className="card flush">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Food</th><th>Serving</th><th className="r">kcal</th><th className="r">Protein</th><th className="r">Carbs</th><th className="r">Fat</th><th /></tr></thead>
            <tbody>
              {list.map((f) => (
                <tr key={f.id}>
                  <td><span className="row" style={{ gap: 8 }}><span className="dot" style={{ background: DIET_MARK[f.diet] }} /><b style={{ fontWeight: 500 }}>{f.name}</b></span></td>
                  <td className="muted">{f.serving}</td>
                  <td className="r"><b>{f.kcal}</b></td>
                  <td className="r">{f.p} g</td><td className="r">{f.c} g</td><td className="r">{f.f} g</td>
                  <td className="r"><button className="btn ghost sm" onClick={() => setSlotFor(f)}><Plus /> Log</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Modal open={!!slotFor} onClose={() => setSlotFor(null)} title={slotFor?.name ?? ''}>
        <div className="grid g2">
          {SLOTS.map((s) => (
            <button key={s.id} className="btn lg" onClick={() => {
              update((x) => { x.meals.push({ id: uid('ml'), date: today(), slot: s.id, foodId: slotFor!.id, qty: 1 }) })
              toast(`${slotFor!.name} → ${s.label}`); setSlotFor(null)
            }}>{s.label}</button>
          ))}
        </div>
      </Modal>
    </>
  )
}

function WeekPlan() {
  const t = useT()
  const profile = useStore((s) => s.profile)
  const plans = useStore((s) => s.aiPlans)
  const [diet, setDiet] = useState<Diet>(profile.diet)
  const plan = useMemo(() => buildWeekPlan(diet, profile.targetKcal, profile.targetProtein), [diet, profile.targetKcal, profile.targetProtein])
  const groceries = useMemo(() => groceryList(plan), [plan])
  const [day, setDay] = useState(0)
  const [busy, setBusy] = useState(false)
  const [budget, setBudget] = useState('₹250')
  const myDiet = plans.filter((p) => p.memberId === 'me' && p.kind === 'diet' && dietPlanVisible(profile, p)).slice(-1)[0]
  const dietitianPlan = useStore((s) => (s.dietPlans ?? []).find((p) => p.memberId === 'me' && p.active))
  const aiOk = aiDietAllowed(profile)
  const aiOn = useStore((s) => aiConsented(s))

  const generate = async () => {
    if (!aiOk || !aiOn) return
    setBusy(true)
    try {
      const dietLabel = diet === 'nonveg' ? 'non-veg' : diet === 'egg' ? 'eggetarian' : diet === 'vegan' ? 'vegan' : 'vegetarian'
      const r = await ask('plan', getState(), [{ role: 'user', content: dietPlanPrompt(getState(), profile.targetKcal, profile.targetProtein, dietLabel, budget) }], { maxTokens: 1400 })
      update((s) => {
        s.aiPlans.push({ id: uid('ap'), kind: 'diet', memberId: 'me', title: `Diet plan · ${profile.targetKcal} kcal · ${dietLabel}`, content: r.text, createdAt: today(), provider: `${r.provider} · ${r.model}`, review: 'pending' })
      })
      toast('Plan drafted · sent to your trainer for review')
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const d = plan[day]
  return (
    <div className="grid g12">
      <div className="span-8 stack">
        <div className="card">
          <div className="card-head">
            <div className="card-title">7-day plan · {profile.targetKcal} kcal · {profile.targetProtein} g protein</div>
            <select className="select" style={{ width: 130, height: 30 }} value={diet} onChange={(e) => setDiet(e.target.value as Diet)}>
              <option value="veg">Vegetarian</option><option value="vegan">Vegan</option><option value="egg">Eggetarian</option><option value="nonveg">Non-veg</option>
            </select>
          </div>
          <div className="seg" style={{ width: '100%' }}>
            {plan.map((p, n) => <button key={p.day} className={n === day ? 'on' : ''} style={{ flex: 1 }} onClick={() => setDay(n)}>{p.day.slice(0, 3)}</button>)}
          </div>
          <div className="grid g2 mt">
            {SLOTS.map((s) => (
              <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 12 }}>
                <div className="eyebrow">{s.label}</div>
                {d.meals[s.id].map((x) => (
                  <div key={x.foodId} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                    <span>{FOOD_BY_ID[x.foodId].name} <span className="faint">× {x.qty}</span></span>
                    <span className="faint">{Math.round(FOOD_BY_ID[x.foodId].kcal * x.qty)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="row between mt">
            <span className="small faint">Built from the FitCognix food database to hit your targets.</span>
            <span><b className="num" style={{ fontSize: 22 }}>{d.kcal}</b> kcal · <b className="num" style={{ fontSize: 22 }}>{d.p}</b> g P</span>
          </div>
        </div>

        {dietitianPlan && (
          <div className="card" style={{ borderColor: 'var(--accent)' }}>
            <div className="card-head"><div className="card-title"><Salad /> {t('diet.dietitianPlan')}</div><span className="tag ok"><ClipboardCheck size={12} /> {DIETITIAN_BY_ID[dietitianPlan.dietitianId]?.name ?? 'Dietitian'}</span></div>
            <div className="row between small faint"><span>{dietitianPlan.title}</span><span>{dietitianPlan.kcal} kcal · {dietitianPlan.protein} g protein · {fmtDate(dietitianPlan.createdAt)}</span></div>
            <div style={{ margin: '10px 0 0', lineHeight: 1.55 }}><Rich text={dietitianPlan.content} /></div>
            <div className="row between mt wrap"><span className="small faint">Written for you by a registered dietitian. Questions? Message her.</span><Link to="/messages" className="btn sm">Message dietitian</Link></div>
          </div>
        )}

        <div className="card">
          <div className="card-head"><div className="card-title"><Wand2 /> Coach-written plan</div>
            {myDiet && <span className={`tag ${myDiet.review === 'approved' ? 'ok' : 'warn'}`}>Reviewed by trainer: {myDiet.review === 'approved' ? 'approved' : 'pending'}</span>}
          </div>
          <div className="row wrap">
            <label className="field" style={{ width: 140 }}><span className="label">Daily budget</span><input className="input" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
            <button className="btn primary" style={{ alignSelf: 'flex-end' }} disabled={busy || !aiOk || !aiOn} onClick={generate}>{busy ? <><Loader2 className="spin" /> Writing…</> : 'Draft a plan with the AI coach'}</button>
          </div>
          {!aiOk && <div className="note warn mt"><ShieldAlert /><div>{t('onb.minorNote')}</div></div>}
          {aiOk && !aiOn && <div className="note warn mt"><ShieldAlert /><div>{t('priv.aiOff')}</div></div>}
          {myDiet ? (
            <div className="mt">
              <div className="row between small faint"><span>{myDiet.title}</span><span>{myDiet.provider} · {fmtDate(myDiet.createdAt)}</span></div>
              <div style={{ margin: '10px 0 0', lineHeight: 1.55 }}><Rich text={myDiet.content} /></div>
              {myDiet.note && <div className="note mt"><ClipboardCheck />{myDiet.reviewer}: {myDiet.note}</div>}
            </div>
          ) : <div className="faint small mt">No plan yet.</div>}
        </div>
      </div>

      <div className="span-4">
        <div className="card">
          <div className="card-head"><div className="card-title"><ShoppingBasket /> Grocery list · 7 days</div>
            <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(groceries.map((g) => `${g.food.name} — ${g.servings} × ${g.food.serving}`).join('\n')); toast('Copied') }}>Copy</button>
          </div>
          {groceries.map((g) => (
            <div key={g.food.id} className="row between small" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="row" style={{ gap: 8 }}><span className="dot" style={{ background: DIET_MARK[g.food.diet] }} />{g.food.name}</span>
              <span className="faint">{g.servings} × {g.food.serving.replace(/\s*\(.*\)/, '')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

