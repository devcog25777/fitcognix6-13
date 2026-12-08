import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bar as RBar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Check, ChevronDown, ExternalLink, Medal, Minus, Pause, Play, Plus, Search, SkipForward, Trash2, TrendingUp, TriangleAlert } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { ChartTip, PageHead, Seg, toast } from '../components/ui'
import { EXERCISES, EX_BY_ID, MUSCLES, demoSearchUrl, type Muscle } from '../data/exercises'
import { PROGRAMMES, PROG_BY_ID, type Goal, type Level } from '../data/programmes'
import { bestLifts, planDayFor } from '../lib/derived'
import { addDays, fmtDate, fmtNum, iso, sum, today, uid } from '../lib/util'
import type { SetEntry, WorkoutLog } from '../lib/types'
import { hintText, OVERLOAD_LABEL, suggestOverload, type OverloadHint } from '../lib/overload'

type Tab = 'programmes' | 'library' | 'log' | 'history'

export default function Workouts() {
  const loc = useLocation()
  const nav = useNavigate()
  const tab = (loc.pathname.split('/')[2] as Tab) || 'programmes'
  return (
    <div>
      <PageHead eyebrow="Training" title="Train">
        <Seg<Tab> value={tab} onChange={(v) => nav(v === 'programmes' ? '/train' : `/train/${v}`)}
          options={[{ v: 'programmes', label: 'Programmes' }, { v: 'library', label: 'Exercises' }, { v: 'log', label: 'Log session' }, { v: 'history', label: 'History & PRs' }]} />
      </PageHead>
      {tab === 'programmes' && <Programmes />}
      {tab === 'library' && <Library />}
      {tab === 'log' && <Logger />}
      {tab === 'history' && <History />}
    </div>
  )
}

function Programmes() {
  const profile = useStore((s) => s.profile)
  const [level, setLevel] = useState<Level | 'all'>('all')
  const [goal, setGoal] = useState<Goal | 'all'>('all')
  const [open, setOpen] = useState<string | null>(profile.programmeId)
  const list = PROGRAMMES.filter((p) => (level === 'all' || p.level === level) && (goal === 'all' || p.goals.includes(goal)))
  return (
    <>
      <div className="row wrap mb">
        <Seg<Level | 'all'> value={level} onChange={setLevel} options={[{ v: 'all', label: 'All levels' }, { v: 'beginner', label: 'Beginner' }, { v: 'intermediate', label: 'Intermediate' }, { v: 'advanced', label: 'Advanced' }]} />
        <select className="select" style={{ width: 190 }} value={goal} onChange={(e) => setGoal(e.target.value as Goal | 'all')}>
          <option value="all">Any goal</option>
          <option value="fat_loss">Fat loss</option><option value="weight_gain">Weight gain</option><option value="strength">Strength</option>
          <option value="bodybuilding">Bodybuilding</option><option value="transformation">Transformation</option><option value="general">General fitness</option>
        </select>
      </div>
      <div className="stack">
        {list.map((p) => {
          const active = p.id === profile.programmeId
          return (
            <div key={p.id} className="card">
              <div className="row between wrap" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === p.id ? null : p.id)}>
                <div className="row" style={{ gap: 16 }}>
                  <div className="num" style={{ fontSize: 34, width: 48, color: active ? 'var(--accent-text)' : 'var(--text-3)' }}>{p.perWeek}×</div>
                  <div>
                    <div className="row"><span className="h2">{p.name}</span>{active && <span className="tag volt">Current</span>}</div>
                    <div className="muted small" style={{ marginTop: 2 }}>{p.blurb}</div>
                  </div>
                </div>
                <div className="row">
                  <span className="tag">{p.level}</span><span className="tag">{p.weeks} weeks</span>
                  <ChevronDown style={{ transform: open === p.id ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
                </div>
              </div>
              {open === p.id && (
                <>
                  <div className="grid g3 mt">
                    {p.days.map((d) => (
                      <div key={d.name} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 12 }}>
                        <div className="row between"><b>{d.name}</b><span className="faint small">{d.focus}</span></div>
                        <div className="mt-s">
                          {d.items.map((it) => (
                            <div key={it.ex} className="row between small" style={{ padding: '5px 0', borderTop: '1px solid var(--line)' }}>
                              <span>{EX_BY_ID[it.ex]?.name}</span><span className="faint">{it.sets}×{it.reps}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  {!active && <button className="btn primary mt" onClick={() => { update((s) => { s.profile.programmeId = p.id }); toast(`${p.name} is now your programme`) }}>Use this programme</button>}
                </>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

function Library() {
  const [m, setM] = useState<Muscle | 'All'>('All')
  const [q, setQ] = useState('')
  const list = EXERCISES.filter((e) => (m === 'All' || e.muscle === m) && e.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <div className="row wrap mb">
        <div className="row" style={{ position: 'relative', width: 260 }}>
          <Search style={{ position: 'absolute', left: 10, width: 16, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34 }} placeholder={`Search ${EXERCISES.length} exercises`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {(['All', ...MUSCLES] as const).map((x) => <button key={x} className={`chip ${m === x ? 'on' : ''}`} onClick={() => setM(x)}>{x}</button>)}
        </div>
      </div>
      <div className="grid g3">
        {list.map((e) => (
          <div key={e.id} className="card">
            <div className="row between">
              <span className="tag">{e.muscle}</span>
              <span className="faint small">{e.equipment} · {'●'.repeat(e.level)}{'○'.repeat(3 - e.level)}</span>
            </div>
            <div className="h3 mt-s" style={{ fontSize: 16 }}>{e.name}</div>
            <ol style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--text-2)' }}>
              {e.cues.map((c) => <li key={c} style={{ marginBottom: 3 }}>{c}</li>)}
            </ol>
            <div className="row small mt-s" style={{ color: 'var(--warn)', gap: 6 }}><TriangleAlert size={14} /> Avoid: {e.mistake.toLowerCase()}</div>
            <a className="btn ghost sm mt-s" href={demoSearchUrl(e.name)} target="_blank" rel="noreferrer">Watch demos <ExternalLink /></a>
          </div>
        ))}
      </div>
    </>
  )
}

function beep() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      g.gain.setValueAtTime(0.2, ctx.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.18)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + t)
      o.stop(ctx.currentTime + t + 0.2)
    })
    navigator.vibrate?.([200, 80, 200])
  } catch {
    /* audio not available */
  }
}

function RestTimer({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [left, setLeft] = useState(seconds)
  const [paused, setPaused] = useState(false)
  const done = useRef(false)
  useEffect(() => { setLeft(seconds); done.current = false }, [seconds])
  useEffect(() => {
    if (paused) return
    const id = setInterval(() => setLeft((l) => l - 1), 1000)
    return () => clearInterval(id)
  }, [paused])
  useEffect(() => {
    if (left <= 0 && !done.current) { done.current = true; beep(); onDone() }
  }, [left, onDone])
  const mm = Math.floor(Math.max(0, left) / 60)
  const ss = String(Math.max(0, left) % 60).padStart(2, '0')
  return (
    <div className="card inverse" style={{ position: 'sticky', top: 70, zIndex: 5 }}>
      <div className="row between wrap">
        <div>
          <div className="card-title">Rest</div>
          <div className="rest-timer">{mm}:{ss}</div>
        </div>
        <div className="row">
          <button className="btn icon" onClick={() => setLeft((l) => Math.max(0, l - 15))} aria-label="Minus 15 seconds"><Minus /></button>
          <button className="btn icon" onClick={() => setPaused(!paused)} aria-label="Pause">{paused ? <Play /> : <Pause />}</button>
          <button className="btn icon" onClick={() => setLeft((l) => l + 15)} aria-label="Plus 15 seconds"><Plus /></button>
          <button className="btn dark" onClick={onDone}><SkipForward /> Skip</button>
        </div>
      </div>
    </div>
  )
}

interface Draft { ex: string; target: string; rest: number; hint?: OverloadHint | null; sets: (SetEntry & { done: boolean })[] }

function Logger() {
  const profile = useStore((s) => s.profile)
  const workouts = useStore((s) => s.workouts)
  const prog = PROG_BY_ID[profile.programmeId] ?? PROGRAMMES[0]
  const todays = planDayFor(prog.id)
  const [dayName, setDayName] = useState(todays?.name ?? prog.days[0].name)
  const day = prog.days.find((d) => d.name === dayName) ?? prog.days[0]
  const lastFor = (ex: string) => {
    for (let n = workouts.length - 1; n >= 0; n--) {
      const e = workouts[n].entries.find((x) => x.ex === ex)
      if (e) return e.sets
    }
    return null
  }
  const build = (): Draft[] => day.items.map((it) => {
    const last = lastFor(it.ex)
    const hint = suggestOverload(it, workouts, EX_BY_ID[it.ex])
    // Pre-fill from the overload hint when there is one, else from last session.
    const sets = Array.from({ length: it.sets }, (_, n) => hint
      ? { reps: hint.reps, kg: hint.kg, done: false }
      : { reps: last?.[n]?.reps ?? (parseInt(it.reps) || 10), kg: last?.[n]?.kg ?? 0, done: false })
    return { ex: it.ex, target: it.reps, rest: it.rest, hint, sets }
  })
  const [draft, setDraft] = useState<Draft[]>(build)
  const [rest, setRest] = useState<number | null>(null)
  const [start] = useState(Date.now())
  const nav = useNavigate()
  useEffect(() => setDraft(build()), [dayName, prog.id])

  const edit = (i: number, s: number, patch: Partial<SetEntry & { done: boolean }>) =>
    setDraft((d) => d.map((x, n) => (n !== i ? x : { ...x, sets: x.sets.map((st, m) => (m === s ? { ...st, ...patch } : st)) })))

  const doneSets = sum(draft.map((d) => d.sets.filter((s) => s.done).length))
  const totalSets = sum(draft.map((d) => d.sets.length))
  const volume = sum(draft.flatMap((d) => d.sets.filter((s) => s.done).map((s) => s.kg * s.reps)))

  const finish = () => {
    const prevBest = bestLifts(workouts)
    const log: WorkoutLog = {
      id: uid('w'), date: today(), programmeId: prog.id, dayName: day.name,
      minutes: Math.max(1, Math.round((Date.now() - start) / 60000)),
      entries: draft.map((d) => ({ ex: d.ex, sets: d.sets.filter((s) => s.done).map(({ reps, kg }) => ({ reps, kg })) })).filter((e) => e.sets.length),
    }
    if (!log.entries.length) { toast('Tick at least one set first'); return }
    const prs = log.entries.filter((e) => e.sets.some((s) => s.kg && s.kg * (1 + s.reps / 30) > (prevBest[e.ex]?.e1rm ?? 0)))
    update((s) => {
      s.workouts.push(log)
      if (!s.checkins.includes(log.date)) s.checkins.push(log.date)
    })
    toast(prs.length ? `Saved · ${prs.length} new PR${prs.length > 1 ? 's' : ''}` : 'Session saved')
    nav('/train/history')
  }

  return (
    <div className="grid g12">
      <div className="span-8 stack">
        {rest !== null && <RestTimer seconds={rest} onDone={() => setRest(null)} />}
        {draft.map((d, i) => {
          const ex = EX_BY_ID[d.ex]
          return (
            <div key={d.ex} className="card">
              <div className="row between mb">
                <div>
                  <div className="h3" style={{ fontSize: 16 }}>{ex?.name}</div>
                  <div className="small faint">Target {d.sets.length}×{d.target} · rest {d.rest}s · {ex?.cues[0]}</div>
                </div>
                <span className="tag">{ex?.muscle}</span>
              </div>
              {d.hint && (
                <div className="row small mb" style={{ gap: 8 }}>
                  <span className={`tag ${d.hint.kind === 'increaseWeight' ? 'ok' : d.hint.kind === 'deload' ? 'warn' : 'volt'}`}><TrendingUp /> {OVERLOAD_LABEL[d.hint.kind]}</span>
                  <span className="muted">{hintText(d.hint)}</span>
                </div>
              )}
              <div className="set-row small faint"><span>Set</span><span>kg</span><span>Reps</span><span /></div>
              {d.sets.map((s, n) => (
                <div key={n} className="set-row">
                  <span className="num" style={{ fontSize: 18, textAlign: 'center' }}>{n + 1}</span>
                  <input className="input" type="number" step="0.5" value={s.kg} onChange={(e) => edit(i, n, { kg: +e.target.value })} />
                  <input className="input" type="number" value={s.reps} onChange={(e) => edit(i, n, { reps: +e.target.value })} />
                  <button className={`btn icon ${s.done ? 'primary' : ''}`} aria-label="Mark set done"
                    onClick={() => { edit(i, n, { done: !s.done }); if (!s.done && d.rest) setRest(d.rest) }}><Check /></button>
                </div>
              ))}
              <div className="row" style={{ gap: 6 }}>
                <button className="btn ghost sm" onClick={() => setDraft((x) => x.map((y, m) => (m === i ? { ...y, sets: [...y.sets, { ...y.sets[y.sets.length - 1], done: false }] } : y)))}><Plus /> Set</button>
                {d.sets.length > 1 && <button className="btn ghost sm" onClick={() => setDraft((x) => x.map((y, m) => (m === i ? { ...y, sets: y.sets.slice(0, -1) } : y)))}><Trash2 /> Remove last</button>}
              </div>
            </div>
          )
        })}
      </div>
      <div className="span-4">
        <div className="card" style={{ position: 'sticky', top: 70 }}>
          <div className="card-title">Session</div>
          <select className="select mt-s" value={dayName} onChange={(e) => setDayName(e.target.value)}>
            {prog.days.map((d) => <option key={d.name} value={d.name}>{prog.name} · {d.name} — {d.focus}</option>)}
          </select>
          <div className="grid g2 mt">
            <div className="kpi"><span className="faint small">Sets done</span><span className="v">{doneSets}/{totalSets}</span></div>
            <div className="kpi"><span className="faint small">Volume</span><span className="v">{fmtNum(volume)}<span className="faint" style={{ fontSize: 16 }}> kg</span></span></div>
          </div>
          <div className="mt"><div className="bar"><i style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }} /></div></div>
          <button className="btn primary block lg mt" onClick={finish}>Finish & save</button>
          <p className="small faint mt-s">Weights and reps are pre-filled from your overload targets: add weight once every set hits the top of the range, deload after two missed sessions.</p>
        </div>
      </div>
    </div>
  )
}

function History() {
  const workouts = useStore((s) => s.workouts)
  const best = useMemo(() => bestLifts(workouts), [workouts])
  const weeks = useMemo(() => {
    const out: { wk: string; volume: number; sessions: number }[] = []
    for (let n = 9; n >= 0; n--) {
      const end = addDays(new Date(), -n * 7)
      const start = addDays(end, -6)
      const ws = workouts.filter((w) => w.date >= iso(start) && w.date <= iso(end))
      out.push({ wk: fmtDate(iso(start)), volume: Math.round(sum(ws.flatMap((w) => w.entries.flatMap((e) => e.sets.map((s) => s.kg * s.reps)))) / 1000 * 10) / 10, sessions: ws.length })
    }
    return out
  }, [workouts])
  const prs = Object.entries(best).sort((a, b) => b[1].e1rm - a[1].e1rm).slice(0, 8)
  const recent = [...workouts].reverse().slice(0, 12)
  return (
    <div className="grid g12">
      <div className="card span-7">
        <div className="card-head"><div className="card-title">Weekly volume · tonnes</div><span className="faint small">{workouts.length} sessions logged</span></div>
        <div style={{ height: 230 }}>
          <ResponsiveContainer>
            <BarChart data={weeks} margin={{ left: 0, right: 4 }}>
              <XAxis dataKey="wk" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip unit=" t" />} />
              <RBar dataKey="volume" name="Volume" fill="var(--accent)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="card span-5">
        <div className="card-head"><div className="card-title"><Medal /> Personal records</div><span className="faint small">est. 1RM</span></div>
        {prs.map(([ex, b]) => (
          <div className="list-item" key={ex}>
            <div className="grow"><div className="h3">{EX_BY_ID[ex]?.name}</div><div className="small faint">{b.kg} kg × {b.reps} · {fmtDate(b.date)}</div></div>
            <div className="num" style={{ fontSize: 24 }}>{Math.round(b.e1rm)}<span className="faint" style={{ fontSize: 13 }}> kg</span></div>
          </div>
        ))}
      </div>
      <div className="card flush span-12">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Session</th><th>Exercises</th><th className="r">Sets</th><th className="r">Volume</th><th className="r">Time</th></tr></thead>
            <tbody>
              {recent.map((w) => (
                <tr key={w.id}>
                  <td>{fmtDate(w.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                  <td><b>{w.dayName}</b> <span className="faint">· {PROG_BY_ID[w.programmeId]?.name}</span></td>
                  <td className="muted">{w.entries.map((e) => EX_BY_ID[e.ex]?.name).slice(0, 3).join(', ')}{w.entries.length > 3 ? ` +${w.entries.length - 3}` : ''}</td>
                  <td className="r">{sum(w.entries.map((e) => e.sets.length))}</td>
                  <td className="r">{fmtNum(Math.round(sum(w.entries.flatMap((e) => e.sets.map((s) => s.kg * s.reps)))))} kg</td>
                  <td className="r">{w.minutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
