import { useMemo, useState } from 'react'
import { Bar as RBar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, BatteryCharging, Brain, CheckCircle2, Download, FileText, Gauge, Loader2, ShieldCheck, Sparkles, Target, TrendingUp, Zap } from 'lucide-react'
import { getState, useStore, update } from '../lib/store'
import { Bar, ChartTip, Modal, PageHead, Ring, toast } from '../components/ui'
import { insightsFor } from '../lib/insightsState'
import { reportPrompt, type Band, type DifficultyAdvice } from '../lib/insights'
import { ask } from '../ai/coach'
import { Rich } from '../components/Rich'
import { Devices } from '../components/Devices'
import { fmtDate, today, uid } from '../lib/util'
import type { ReadinessCheckin } from '../lib/types'

const BAND_COLOR: Record<Band, string> = { green: 'var(--ok)', amber: 'var(--warn)', red: 'var(--danger)' }
const DIFF_TONE: Record<DifficultyAdvice['action'], string> = { progress: 'ok', level_up: 'volt', hold: '', deload: 'warn', simplify: 'warn' }
const TREND_TONE: Record<string, string> = { on_track: 'ok', maintaining: '', too_slow: 'warn', too_fast: 'warn', wrong_direction: 'bad', insufficient: '' }

export default function Insights() {
  const s = useStore((x) => x)
  const b = useMemo(() => insightsFor(s), [s])
  const [checkOpen, setCheckOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const reports = s.reports ?? []
  const latest = reports[reports.length - 1]
  const rd = b.readiness

  const generate = async () => {
    setBusy(true)
    try {
      const st = getState()
      const prompt = reportPrompt(st.profile.name.split(' ')[0], st.profile.goal, b, { kcal: st.profile.targetKcal, protein: st.profile.targetProtein }, st.lang)
      const r = await ask('chat', st, [{ role: 'user', content: prompt }], { maxTokens: 700, temperature: 0.4 })
      update((x) => { (x.reports ??= []).push({ id: uid('rep'), date: today(), provider: r.offline ? 'Offline summary' : `${r.provider} · ${r.model}`, text: r.offline ? offlineReport(b) : r.text, score: b.consistency.score }) })
      toast('Progress report ready')
    } catch {
      update((x) => { (x.reports ??= []).push({ id: uid('rep'), date: today(), provider: 'Offline summary', text: offlineReport(b), score: b.consistency.score }) })
      toast('No AI provider reachable — saved a computed summary')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHead eyebrow="Progress intelligence" title="Insights">
        <button className="btn" onClick={() => setCheckOpen(true)}><BatteryCharging /> Daily check-in</button>
        <button className="btn primary" onClick={generate} disabled={busy}>{busy ? <Loader2 className="spin" /> : <Sparkles />} AI progress report</button>
      </PageHead>

      <div className="grid g12">
        <section className="card span-5">
          <div className="card-head"><div className="card-title"><Gauge /> Readiness today</div>{!rd.checkedIn && <span className="tag warn">No check-in</span>}</div>
          <div className="row" style={{ gap: 20, alignItems: 'center' }}>
            <Ring value={rd.score} max={100} size={128} color={BAND_COLOR[rd.band]}>
              <div className="num" style={{ fontSize: 34 }}>{rd.score}</div>
              <div className="small faint">/ 100</div>
            </Ring>
            <div className="stack" style={{ gap: 6, flex: 1 }}>
              <div className="h3">{rd.headline}</div>
              {rd.tips.slice(0, 2).map((t) => <div key={t} className="small muted">{t}</div>)}
            </div>
          </div>
          {rd.factors.length > 0 && (
            <div className="row wrap mt" style={{ gap: 6 }}>
              {rd.factors.map((f) => (
                <span key={f.label} className={`tag ${f.impact > 0 ? 'ok' : f.impact < 0 ? 'bad' : ''}`} title={f.detail}>{f.label} {f.impact > 0 ? '+' : ''}{f.impact}</span>
              ))}
            </div>
          )}
        </section>

        <section className="card span-4">
          <div className="card-head"><div className="card-title"><CheckCircle2 /> Consistency · 4 weeks</div><span className="tag volt">{b.consistency.label}</span></div>
          <div className="kpi"><div className="v">{b.consistency.score}<span className="small faint"> / 100</span></div></div>
          <div className="stack mt" style={{ gap: 10 }}>
            {([['Training vs plan', b.consistency.training], ['Nutrition logged', b.consistency.nutrition], ['Hydration', b.consistency.hydration]] as const).map(([l, v]) => (
              <div key={l}>
                <div className="row between small"><span className="muted">{l}</span><b>{v}%</b></div>
                <Bar value={v} max={100} tone={v < 50 ? 'bad' : v < 75 ? 'warn' : undefined} />
              </div>
            ))}
          </div>
        </section>

        <section className="card span-3">
          <div className="card-head"><div className="card-title"><Zap /> Auto-adjust</div><span className={`tag ${DIFF_TONE[b.difficulty.action]}`}>{b.difficulty.volumeChangePct > 0 ? '+' : ''}{b.difficulty.volumeChangePct}% vol</span></div>
          <div className="h3">{b.difficulty.title}</div>
          <p className="small muted" style={{ marginTop: 6 }}>{b.difficulty.reason}</p>
          <div className="small faint mt">Load {b.load.acwr != null ? `${b.load.acwr}×` : '—'} your 4-week average · {b.load.status}</div>
        </section>

        <section className="card span-8">
          <div className="card-head"><div className="card-title"><Activity /> Training volume & sessions · 8 weeks</div></div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <ComposedChart data={b.series} margin={{ left: -10, right: 6, top: 6 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} />
                <YAxis yAxisId="v" tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}t`} />
                <YAxis yAxisId="s" orientation="right" tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTip />} />
                <RBar yAxisId="v" dataKey="volumeKg" name="Volume kg" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                <Line yAxisId="s" dataKey="sessions" name="Sessions" stroke="var(--text-2)" strokeWidth={2} dot />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card span-4">
          <div className="card-head"><div className="card-title"><TrendingUp /> Body trend · 6 weeks</div><span className={`tag ${TREND_TONE[b.trend.verdict]}`}>{b.trend.verdict.replace('_', ' ')}</span></div>
          <div className="kpi"><div className="v">{b.trend.kgPerWeek > 0 ? '+' : ''}{b.trend.kgPerWeek}<span className="small faint"> kg/week</span></div>
            <div className="d muted">{b.trend.pctPerWeek}% of body weight a week{b.trend.waistChangeCm != null ? ` · waist ${b.trend.waistChangeCm > 0 ? '+' : ''}${b.trend.waistChangeCm} cm` : ''}</div></div>
          <p className="small muted mt">{b.trend.note}</p>
          {b.trend.projected4w != null && <div className="small faint mt">At this rate: about {b.trend.projected4w} kg in 4 weeks.</div>}
        </section>

        <section className="card span-6">
          <div className="card-head"><div className="card-title"><Target /> Weekly sets by muscle</div><span className="faint small">8–20 hard sets is the productive range</span></div>
          <div style={{ height: 210 }}>
            <ResponsiveContainer>
              <BarChart data={b.muscles} layout="vertical" margin={{ left: 10, right: 10 }}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="muscle" tickLine={false} axisLine={false} width={74} />
                <Tooltip content={<ChartTip unit=" sets" />} />
                <RBar dataKey="sets" name="Sets" radius={[0, 4, 4, 0]} fill="var(--accent)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card span-6">
          <div className="card-head"><div className="card-title"><Brain /> Recovery plan</div></div>
          <div className="stack" style={{ gap: 8 }}>
            {rd.tips.map((t) => <div key={t} className="note"><ShieldCheck />{t}</div>)}
          </div>
          {b.highlights.length > 0 && (
            <>
              <div className="label mt">This week</div>
              <div className="row wrap" style={{ gap: 6 }}>{b.highlights.map((h) => <span key={h} className="chip">{h}</span>)}</div>
            </>
          )}
        </section>

        <Devices summary={b.wearable} />

        <section className="card span-12">
          <div className="card-head">
            <div className="card-title"><FileText /> AI progress report</div>
            {latest && <button className="btn ghost sm" onClick={() => printReport(latest.text, b, s.profile.name)}><Download /> PDF</button>}
          </div>
          {latest ? (
            <>
              <div className="small faint mb">{fmtDate(latest.date, { day: 'numeric', month: 'short', year: 'numeric' })} · {latest.provider} · <span className="tag">Reviewed by trainer: pending</span></div>
              <Rich text={latest.text} />
            </>
          ) : (
            <div className="empty small muted">Generate a report: the AI writes it from the numbers above only — it never invents figures — and your trainer reviews it.</div>
          )}
          <div className="note mt small"><ShieldCheck />Guidance only, not medical advice. If you have pain, dizziness, a medical condition or take regular medication, speak to a doctor and your trainer before changing training or diet.</div>
        </section>
      </div>

      <CheckinModal open={checkOpen} onClose={() => setCheckOpen(false)} />
    </div>
  )
}

function CheckinModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const existing = useStore((s) => (s.readiness ?? []).find((c) => c.date === today()))
  const [v, setV] = useState<ReadinessCheckin>(existing ?? { date: today(), sleepH: 7, soreness: 2, energy: 3, stress: 2 })
  const scale = (k: 'soreness' | 'energy' | 'stress', lo: string, hi: string) => (
    <div className="field">
      <div className="row between small"><span className="label" style={{ textTransform: 'capitalize' }}>{k}</span><span className="faint">{lo} → {hi}</span></div>
      <div className="seg">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={v[k] === n ? 'on' : ''} onClick={() => setV({ ...v, [k]: n })}>{n}</button>)}</div>
    </div>
  )
  const save = () => {
    update((s) => { s.readiness = [...(s.readiness ?? []).filter((c) => c.date !== v.date), v].sort((a, b) => a.date.localeCompare(b.date)).slice(-60) })
    toast('Check-in saved')
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="How are you today?">
      <div className="stack" style={{ gap: 14 }}>
        <div className="field">
          <div className="row between small"><span className="label">Sleep last night</span><b>{v.sleepH} h</b></div>
          <input type="range" min={3} max={11} step={0.5} value={v.sleepH} onChange={(e) => setV({ ...v, sleepH: +e.target.value })} style={{ width: '100%' }} />
        </div>
        {scale('soreness', 'fresh', 'very sore')}
        {scale('energy', 'drained', 'full of energy')}
        {scale('stress', 'calm', 'very stressed')}
        <button className="btn primary" onClick={save}>Save check-in</button>
      </div>
    </Modal>
  )
}

function offlineReport(b: ReturnType<typeof insightsFor>) {
  const cur = b.series[b.series.length - 1]
  return [
    `Consistency is ${b.consistency.score}/100 (${b.consistency.label.toLowerCase()}), with ${cur.sessions} sessions and ${cur.volumeKg.toLocaleString('en-IN')} kg lifted this week.`,
    '',
    'Wins',
    ...b.highlights.filter((h) => !h.startsWith('Light on')).slice(0, 3).map((h) => `- ${h}`),
    '',
    'Focus next',
    `- ${b.difficulty.title}: ${b.difficulty.reason}`,
    `- ${b.trend.note}`,
    `- ${b.readiness.tips[0]}`,
  ].join('\n')
}

function printReport(text: string, b: ReturnType<typeof insightsFor>, name: string) {
  const w = window.open('', '_blank', 'width=820,height=1000')
  if (!w) { toast('Allow pop-ups to save the PDF'); return }
  const esc = (x: string) => x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
  const rows = b.series.slice(-4).map((r) => `<tr><td>${r.weekStart}</td><td>${r.sessions}</td><td>${r.volumeKg.toLocaleString('en-IN')}</td><td>${r.avgKcal || '—'}</td><td>${r.avgProtein || '—'}</td><td>${r.weightKg ?? '—'}</td></tr>`).join('')
  w.document.write(`<!doctype html><html><head><title>FitCognix progress report — ${esc(name)}</title>
<style>body{font:14px/1.55 system-ui,sans-serif;color:#111;max-width:720px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0}
.k{display:flex;gap:12px;margin:18px 0}.k div{flex:1;border:1px solid #ddd;border-radius:8px;padding:10px}.k b{display:block;font-size:22px}
table{width:100%;border-collapse:collapse;margin:14px 0}td,th{border-bottom:1px solid #eee;padding:6px;text-align:left;font-size:13px}pre{white-space:pre-wrap;font:inherit}
.f{margin-top:24px;font-size:11px;color:#666}</style></head><body>
<h1>FitCognix · Progress report</h1><div style="color:#666">${esc(name)} · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
<div class="k"><div>Consistency<b>${b.consistency.score}/100</b></div><div>Weight trend<b>${b.trend.kgPerWeek} kg/wk</b></div><div>Readiness<b>${b.readiness.score}</b></div><div>Next step<b style="font-size:15px">${esc(b.difficulty.title)}</b></div></div>
<table><tr><th>Week from</th><th>Sessions</th><th>Volume kg</th><th>kcal/day</th><th>Protein g</th><th>Weight</th></tr>${rows}</table>
<pre>${esc(text)}</pre>
<div class="f">AI-written from logged data; reviewed by your FitCognix trainer. Guidance only, not medical advice.</div>
<script>setTimeout(()=>print(),300)</script></body></html>`)
  w.document.close()
}
