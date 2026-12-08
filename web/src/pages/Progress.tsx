import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, ImagePlus, Lock, Plus, Ruler, Trash2 } from 'lucide-react'
import { useT } from '../lib/i18n'
import { useStore, update, usePhotos, setPhotos } from '../lib/store'
import { ChartTip, Modal, PageHead, Seg, toast } from '../components/ui'
import { bmi, bmiBand, compressImage, fmtDate, navyBodyFat, today, uid } from '../lib/util'
import type { BodyEntry } from '../lib/types'
import { bestLifts } from '../lib/derived'
import { EX_BY_ID } from '../data/exercises'

type M = 'waistCm' | 'chestCm' | 'hipCm' | 'armCm' | 'thighCm'
const M_LABEL: Record<M, string> = { waistCm: 'Waist', chestCm: 'Chest', hipCm: 'Hip', armCm: 'Arm', thighCm: 'Thigh' }

export default function Progress() {
  const profile = useStore((s) => s.profile)
  const body = useStore((s) => s.body)
  const workouts = useStore((s) => s.workouts)
  const photos = usePhotos()
  const photoConsent = useStore((s) => s.consents?.photos.granted ?? true)
  const [logOpen, setLogOpen] = useState(false)
  const [metric, setMetric] = useState<M>('waistCm')

  const rows = useMemo(() => body.map((b) => ({
    date: fmtDate(b.date),
    weight: b.weightKg,
    fat: b.waistCm && b.neckCm ? Math.round(navyBodyFat(profile.gender, profile.heightCm, b.waistCm, b.neckCm, b.hipCm) * 10) / 10 : null,
    waistCm: b.waistCm, chestCm: b.chestCm, hipCm: b.hipCm, armCm: b.armCm, thighCm: b.thighCm,
    muscle: b.muscleKg ?? null, visceral: b.visceralFat ?? null,
  })), [body, profile])
  const scans = rows.filter((r) => r.muscle != null || r.visceral != null)

  const first = rows[0]
  const last = rows[rows.length - 1]
  const b = bmi(last?.weight ?? profile.weightKg, profile.heightCm)
  const lbm = last?.fat ? last.weight * (1 - last.fat / 100) : null
  const lbmFirst = first?.fat ? first.weight * (1 - first.fat / 100) : null

  const milestones = useMemo(() => {
    const out: { date: string; text: string; hit?: boolean }[] = [{ date: profile.joined, text: `Joined FitCognix ${profile.branchId === 'hbl-vid' ? 'Vidyanagar' : ''}` }]
    const start = body[0]?.weightKg
    let mark = 2
    for (const e of body) {
      if (start && start - e.weightKg >= mark) { out.push({ date: e.date, text: `${mark} kg down`, hit: true }); mark += 2 }
    }
    const best = bestLifts(workouts)
    Object.entries(best).sort((a, b) => b[1].e1rm - a[1].e1rm).slice(0, 2).forEach(([ex, v]) => out.push({ date: v.date, text: `PR · ${EX_BY_ID[ex]?.name} ${v.kg} kg × ${v.reps}` }))
    photos.forEach((p) => out.push({ date: p.date, text: `Photo added · ${p.label}` }))
    return out.sort((a, b) => b.date.localeCompare(a.date))
  }, [body, workouts, photos, profile])

  const addPhoto = async (file: File, label: string) => {
    const dataUrl = await compressImage(file)
    const ok = setPhotos([...photos, { id: uid('ph'), date: today(), label, dataUrl }])
    toast(ok ? 'Photo saved on this device' : 'Storage full — delete an older photo first')
  }
  const before = photos.find((p) => p.label === 'Before') ?? photos[0]
  const after = [...photos].reverse().find((p) => p.label !== 'Before' && p !== before)

  return (
    <div>
      <PageHead eyebrow="Body transformation" title="Progress">
        <button className="btn primary" onClick={() => setLogOpen(true)}><Plus /> Log measurements</button>
      </PageHead>

      <div className="grid g4 mb">
        <div className="card kpi"><span className="eyebrow">Weight</span><span className="v">{last?.weight}<small className="faint" style={{ fontSize: 16 }}> kg</small></span><span className="d up">−{(first.weight - last.weight).toFixed(1)} kg since {fmtDate(body[0].date)}</span></div>
        <div className="card kpi"><span className="eyebrow">BMI</span><span className="v">{b.toFixed(1)}</span><span className="d muted">{bmiBand(b)} · Asian cut-offs</span></div>
        <div className="card kpi"><span className="eyebrow">Body fat · US Navy</span><span className="v">{last?.fat ?? '—'}<small className="faint" style={{ fontSize: 16 }}> %</small></span><span className="d up">{first?.fat && last?.fat ? `−${(first.fat - last.fat).toFixed(1)} pts` : 'add waist + neck'}</span></div>
        <div className="card kpi"><span className="eyebrow">Lean mass</span><span className="v">{lbm ? lbm.toFixed(1) : '—'}<small className="faint" style={{ fontSize: 16 }}> kg</small></span><span className="d muted">{lbm && lbmFirst ? `${lbm - lbmFirst >= 0 ? '+' : ''}${(lbm - lbmFirst).toFixed(1)} kg — muscle kept` : ''}</span></div>
      </div>

      <div className="grid g12">
        <div className="card span-7">
          <div className="card-head"><div className="card-title">Weight vs body fat</div>
            <div className="row small"><span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: 'var(--accent)' }} />kg</span><span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: 'var(--text-2)' }} />% fat</span></div>
          </div>
          <div style={{ height: 420 }}>
            <ResponsiveContainer>
              <LineChart data={rows} margin={{ left: 0, right: 0, top: 6 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} />
                <YAxis yAxisId="kg" domain={[(v: number) => Math.floor(v - 1), (v: number) => Math.ceil(v + 1)]} allowDecimals={false} tickLine={false} axisLine={false} width={44} />
                <YAxis yAxisId="pct" orientation="right" domain={[(v: number) => Math.floor(v - 1), (v: number) => Math.ceil(v + 1)]} allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                <Tooltip content={<ChartTip />} />
                <Line yAxisId="kg" dataKey="weight" name="Weight kg" stroke="var(--accent)" strokeWidth={2.4} dot={{ r: 2.5, fill: 'var(--accent)' }} />
                <Line yAxisId="pct" dataKey="fat" name="Body fat %" stroke="var(--text-2)" strokeWidth={1.6} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card span-5">
          <div className="card-head"><div className="card-title"><Ruler /> Measurements</div></div>
          <Seg<M> value={metric} onChange={setMetric} options={(Object.keys(M_LABEL) as M[]).map((k) => ({ v: k, label: M_LABEL[k] }))} />
          <div style={{ height: 160 }} className="mt-s">
            <ResponsiveContainer>
              <LineChart data={rows} margin={{ left: 0, right: 6, top: 8 }}>
                <XAxis dataKey="date" hide />
                <YAxis domain={[(v: number) => Math.floor(v - 1), (v: number) => Math.ceil(v + 1)]} allowDecimals={false} tickLine={false} axisLine={false} width={44} />
                <Tooltip content={<ChartTip unit=" cm" />} />
                <Line dataKey={metric} name={M_LABEL[metric]} stroke="var(--text)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="table">
            <thead><tr><th>cm</th><th className="r">Start</th><th className="r">Now</th><th className="r">Δ</th></tr></thead>
            <tbody>
              {(Object.keys(M_LABEL) as M[]).map((k) => {
                const a = first?.[k] ?? 0, z = last?.[k] ?? 0
                return <tr key={k}><td>{M_LABEL[k]}</td><td className="r faint">{a || '—'}</td><td className="r">{z || '—'}</td><td className={`r ${z - a < 0 ? 'up' : 'muted'}`}>{a && z ? (z - a > 0 ? '+' : '') + (z - a).toFixed(1) : ''}</td></tr>
              })}
            </tbody>
          </table>
        </div>

        <Composition scans={scans} />

        <div className="card span-7">
          <div className="card-head">
            <div className="card-title"><Lock /> Before / after · private</div>
            <span className="small faint">Stored only on this device</span>
          </div>
          <div className="grid g2">
            {[{ p: before, label: 'Before' }, { p: after, label: 'Now' }].map(({ p, label }) => (
              <label key={label} className="photo-slot" style={{ cursor: photoConsent ? 'pointer' : 'not-allowed', opacity: photoConsent || p ? 1 : 0.5 }}>
                <span className="tag cap">{label}{p ? ` · ${fmtDate(p.date)}` : ''}</span>
                {p ? <img src={p.dataUrl} alt={label} /> : <span className="stack" style={{ alignItems: 'center' }}><ImagePlus /><span className="small">Add {label.toLowerCase()} photo</span></span>}
                <input type="file" accept="image/*" hidden disabled={!photoConsent} onChange={(e) => e.target.files?.[0] && addPhoto(e.target.files[0], label === 'Now' ? 'Progress' : 'Before')} />
              </label>
            ))}
          </div>
          {!photoConsent && <div className="note warn mt small"><Lock /><div>Photo consent is off in Settings → Privacy centre, so new photos can’t be added.</div></div>}
          {photos.length > 0 && (
            <div className="row wrap mt" style={{ gap: 8 }}>
              {photos.map((p) => (
                <div key={p.id} style={{ position: 'relative', width: 64 }}>
                  <img src={p.dataUrl} alt={p.label} style={{ width: 64, height: 84, objectFit: 'cover', borderRadius: 6 }} />
                  <button className="btn sm icon" style={{ position: 'absolute', top: 2, right: 2, height: 22, width: 22 }} aria-label="Delete photo" onClick={() => setPhotos(photos.filter((x) => x.id !== p.id))}><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card span-5">
          <div className="card-title mb">Timeline</div>
          <div className="timeline">
            {milestones.slice(0, 8).map((m, n) => (
              <div key={n} className={m.hit ? 'hit' : ''}>
                <div className="small faint">{fmtDate(m.date, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div className="h3">{m.text}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <LogModal open={logOpen} onClose={() => setLogOpen(false)} last={body[body.length - 1]} />
    </div>
  )
}

function LogModal({ open, onClose, last }: { open: boolean; onClose: () => void; last?: BodyEntry }) {
  const gender = useStore((s) => s.profile.gender)
  const height = useStore((s) => s.profile.heightCm)
  const [f, setF] = useState<BodyEntry>({ date: today(), weightKg: last?.weightKg ?? 70, waistCm: last?.waistCm, neckCm: last?.neckCm, hipCm: last?.hipCm, chestCm: last?.chestCm, armCm: last?.armCm, thighCm: last?.thighCm })
  const scanBad = (f.muscleKg != null && (f.muscleKg < 10 || f.muscleKg > 90 || f.muscleKg >= f.weightKg)) || (f.visceralFat != null && (f.visceralFat < 1 || f.visceralFat > 59))
  const fields: [keyof BodyEntry, string][] = [['weightKg', 'Weight (kg)'], ['waistCm', 'Waist at navel (cm)'], ['neckCm', 'Neck (cm)'], ['hipCm', 'Hip (cm)'], ['chestCm', 'Chest (cm)'], ['armCm', 'Arm (cm)'], ['thighCm', 'Thigh (cm)']]
  const scanFields: [keyof BodyEntry, string, number, number][] = [['muscleKg', 'Muscle mass (kg)', 10, 90], ['visceralFat', 'Visceral fat level', 1, 59]]
  const bf = f.waistCm && f.neckCm ? navyBodyFat(gender, height, f.waistCm, f.neckCm, f.hipCm) : NaN
  return (
    <Modal open={open} onClose={onClose} title="Log measurements">
      <div className="grid g2">
        {fields.map(([k, label]) => (
          <label className="field" key={k}><span className="label">{label}</span>
            <input className="input" type="number" step="0.1" value={(f[k] as number) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value ? +e.target.value : undefined })} />
          </label>
        ))}
        <div className="kpi" style={{ justifyContent: 'flex-end' }}><span className="faint small">Body fat (Navy)</span><span className="v" style={{ fontSize: 28 }}>{Number.isFinite(bf) ? bf.toFixed(1) + '%' : '—'}</span></div>
      </div>
      <div className="divider" />
      <div className="label">Body-composition scan <span className="faint">· optional, only when measured</span></div>
      <div className="grid g2">
        {scanFields.map(([k, label, min, max]) => (
          <label className="field" key={k}><span className="label">{label}</span>
            <input className="input" type="number" step={k === 'visceralFat' ? 1 : 0.1} min={min} max={max} placeholder="Not measured" value={(f[k] as number) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value ? +e.target.value : undefined })} />
          </label>
        ))}
      </div>
      {scanBad && <div className="small mt-s" style={{ color: 'var(--danger)' }}>Check the scan values: muscle mass 10–90 kg and below body weight, visceral fat level 1–59.</div>}
      <button className="btn primary block mt" disabled={scanBad} onClick={() => {
        update((s) => {
          s.body = s.body.filter((x) => x.date !== f.date).concat(f).sort((a, b) => a.date.localeCompare(b.date))
          s.profile.weightKg = f.weightKg
        })
        toast('Measurements saved'); onClose()
      }}>Save</button>
    </Modal>
  )
}

type ScanRow = { date: string; muscle: number | null; visceral: number | null }
const visceralBand = (v: number) => (v <= 9 ? { t: 'Healthy', c: 'ok' } : v <= 12 ? { t: 'Healthy · upper range', c: 'warn' } : { t: 'High — talk to your trainer', c: 'bad' })

/** Phase 6: muscle mass and visceral fat from body-composition scans — shown only when measured. */
function Composition({ scans }: { scans: ScanRow[] }) {
  const t = useT()
  const m = scans.filter((r) => r.muscle != null)
  const v = scans.filter((r) => r.visceral != null)
  const mLast = m[m.length - 1]?.muscle
  const mFirst = m[0]?.muscle
  const vLast = v[v.length - 1]?.visceral
  const vFirst = v[0]?.visceral
  return (
    <div className="card span-12">
      <div className="card-head"><div className="card-title"><Activity /> Body composition <span className="small faint" style={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>· {t('body.whenMeasured')}</span></div><span className="small faint">{scans.length} scan{scans.length === 1 ? '' : 's'}</span></div>
      {scans.length ? (
        <div className="grid g12">
          <div className="span-4 stack">
            <div className="kpi"><span className="eyebrow">{t('body.muscle')}</span><span className="v">{mLast ?? '—'}<small className="faint" style={{ fontSize: 16 }}> kg</small></span><span className={`d ${mLast != null && mFirst != null && mLast >= mFirst ? 'up' : 'muted'}`}>{mLast != null && mFirst != null && m.length > 1 ? `${mLast - mFirst >= 0 ? '+' : ''}${(mLast - mFirst).toFixed(1)} kg since first scan` : 'one scan so far'}</span></div>
            <div className="kpi"><span className="eyebrow">{t('body.visceral')}</span><span className="v">{vLast ?? '—'}<small className="faint" style={{ fontSize: 16 }}> level</small></span>{vLast != null && <span className={`d`} style={{ color: `var(--${visceralBand(vLast).c === 'ok' ? 'ok' : visceralBand(vLast).c === 'warn' ? 'warn' : 'danger'})` }}>{visceralBand(vLast).t}{vFirst != null && v.length > 1 ? ` · ${vLast - vFirst > 0 ? '+' : ''}${vLast - vFirst} since first scan` : ''}</span>}</div>
            <p className="small faint" style={{ margin: 0 }}>From the studio’s body-composition scanner (bio-impedance). Readings vary with hydration — compare scans taken at the same time of day. Visceral fat 1–12 is the healthy range on most scanners.</p>
          </div>
          <div className="span-8" style={{ height: 230 }}>
            <ResponsiveContainer>
              <LineChart data={scans} margin={{ left: 0, right: 0, top: 6 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} />
                <YAxis yAxisId="kg" domain={[(x: number) => Math.floor(x - 1), (x: number) => Math.ceil(x + 1)]} allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                <YAxis yAxisId="lvl" orientation="right" domain={[0, (x: number) => Math.max(15, Math.ceil(x + 2))]} allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                <Tooltip content={<ChartTip />} />
                <Line yAxisId="kg" dataKey="muscle" name="Muscle kg" stroke="var(--accent)" strokeWidth={2.4} connectNulls dot={{ r: 3, fill: 'var(--accent)' }} />
                <Line yAxisId="lvl" dataKey="visceral" name="Visceral fat" stroke="var(--warn)" strokeWidth={1.8} connectNulls dot={{ r: 3, fill: 'var(--warn)' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : <div className="empty">No scan yet. Ask at the front desk for a body-composition scan, then add muscle mass and visceral fat in “Log measurements”.</div>}
    </div>
  )
}
