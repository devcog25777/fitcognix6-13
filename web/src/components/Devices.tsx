import { useRef, useState } from 'react'
import { Bar as RBar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Apple, FileUp, HeartPulse, Loader2, Moon, Smartphone, Footprints, Trash2, Watch } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { ChartTip, Switch, toast } from './ui'
import { mergeWearables, parseAppleHealthExport, parseWearableCsv, sampleWearables, SOURCE_LABEL, type WearableDay } from '../lib/wearables'
import type { WearableSummary } from '../lib/insights'
import { fmtDate } from '../lib/util'

/** Consent-gated device data card: connect, import, see 14 days, erase. */
export function Devices({ summary }: { summary: WearableSummary | null }) {
  const consent = useStore((s) => !!s.healthConsent)
  const stored = useStore((s) => s.wearables)
  const days = stored ?? []
  const [busy, setBusy] = useState<number | null>(null)
  const xml = useRef<HTMLInputElement>(null)
  const csv = useRef<HTMLInputElement>(null)

  const save = (incoming: WearableDay[], label: string) => {
    if (!incoming.length) { toast('No usable days found in that file'); return }
    update((s) => { s.wearables = mergeWearables(s.wearables ?? [], incoming) })
    toast(`${incoming.length} days imported from ${label}`)
  }
  const onXml = async (f?: File) => {
    if (!f) return
    if (f.name.endsWith('.zip')) { toast('Unzip the export first and pick export.xml'); return }
    setBusy(0)
    try { save(await parseAppleHealthExport(f, undefined, setBusy), 'Apple Health') } catch { toast('Could not read that file') } finally { setBusy(null) }
  }
  const onCsv = async (f?: File) => {
    if (!f) return
    try { save(parseWearableCsv(await f.text()), 'CSV') } catch (e) { toast((e as Error).message || 'Could not read that CSV') }
  }

  const merged = Object.values(days.reduce<Record<string, { date: string; steps?: number; sleepH?: number; restingHr?: number }>>((a, d) => {
    const x = (a[d.date] ??= { date: d.date })
    if (d.steps != null) x.steps = Math.max(x.steps ?? 0, d.steps)
    if (d.sleepH != null && x.sleepH == null) x.sleepH = d.sleepH
    if (d.restingHr != null && x.restingHr == null) x.restingHr = d.restingHr
    return a
  }, {})).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-14).map((d) => ({ ...d, label: fmtDate(d.date) }))

  return (
    <section className="card span-12">
      <div className="card-head">
        <div className="card-title"><Watch /> Devices · steps, sleep, resting heart rate</div>
        <Switch on={consent} label="Health-data consent" onChange={(v) => {
          if (!v && days.length && !confirm('Withdrawing consent deletes the device data on this device. Continue?')) return
          update((s) => { s.healthConsent = v; if (s.consents) s.consents.health = { granted: v, at: new Date().toISOString() }; if (!v) s.wearables = [] })
          toast(v ? 'Consent recorded — you can sync a device now' : 'Consent withdrawn and device data deleted')
        }} />
      </div>

      {!consent ? (
        <div className="note small"><HeartPulse />Device data is sensitive health data. Turn on consent to sync steps, sleep and resting heart rate; it is used only for your readiness score and progress report, your trainer sees the same numbers, and you can withdraw and erase it any time.</div>
      ) : (
        <>
          <div className="grid g4 mb">
            <div className="kpi"><span className="faint small"><Footprints size={14} /> Steps · 7-day avg</span><span className="v" style={{ fontSize: 26 }}>{summary?.avgSteps7 != null ? summary.avgSteps7.toLocaleString('en-IN') : '—'}</span></div>
            <div className="kpi"><span className="faint small"><Moon size={14} /> Sleep · 7-day avg</span><span className="v" style={{ fontSize: 26 }}>{summary?.avgSleep7 != null ? `${summary.avgSleep7} h` : '—'}</span></div>
            <div className="kpi"><span className="faint small"><HeartPulse size={14} /> Resting HR</span><span className="v" style={{ fontSize: 26 }}>{summary?.rhrToday ?? '—'}{summary?.rhrDelta != null && <span className={summary.rhrDelta >= 4 ? 'down' : 'up'} style={{ fontSize: 14, marginLeft: 6 }}>{summary.rhrDelta > 0 ? '+' : ''}{summary.rhrDelta} vs normal</span>}</span></div>
            <div className="kpi"><span className="faint small">Last sync</span><span className="v" style={{ fontSize: 26 }}>{summary ? fmtDate(summary.lastSync) : '—'}</span><span className="d muted">{summary?.sources.map((x) => SOURCE_LABEL[x as keyof typeof SOURCE_LABEL] ?? x).join(' · ')}</span></div>
          </div>
          {merged.length > 0 && (
            <div style={{ height: 200 }}>
              <ResponsiveContainer>
                <ComposedChart data={merged} margin={{ left: -10, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-3)' }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="s" tick={{ fontSize: 11, fill: "var(--text-3)" }} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
                  <YAxis yAxisId="h" orientation="right" domain={[0, 10]} tick={{ fontSize: 11, fill: 'var(--text-3)' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: 'var(--bg-3)' }} />
                  <RBar yAxisId="s" dataKey="steps" name="Steps" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="h" dataKey="sleepH" name="Sleep h" stroke="var(--info, #7aa2ff)" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="row wrap mt" style={{ gap: 8 }}>
            <span className="tag"><Smartphone /> Health Connect &amp; Apple Health sync from the FitCognix phone app</span>
            <button className="btn sm" onClick={() => xml.current?.click()} disabled={busy != null}>{busy != null ? <><Loader2 className="spin" /> {busy}%</> : <><Apple /> Import Apple Health export.xml</>}</button>
            <button className="btn sm" onClick={() => csv.current?.click()}><FileUp /> Import CSV</button>
            {!days.length && <button className="btn ghost sm" onClick={() => save(sampleWearables(), 'sample data')}>Load 3 weeks of sample data</button>}
            {days.length > 0 && <button className="btn ghost sm" onClick={() => { if (confirm('Delete all device data?')) { update((s) => { s.wearables = [] }); toast('Device data deleted') } }}><Trash2 /> Delete device data</button>}
            <input ref={xml} type="file" accept=".xml,text/xml" hidden onChange={(e) => { void onXml(e.target.files?.[0]); e.target.value = '' }} />
            <input ref={csv} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void onCsv(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          <div className="small faint mt">CSV columns: date, steps, sleep_hours (or sleep_minutes), resting_hr, active_kcal. Readiness uses device sleep when you skip the check-in, and flags a resting heart rate well above your 4-week normal. These are fitness signals, not medical readings.</div>
        </>
      )}
    </section>
  )
}
