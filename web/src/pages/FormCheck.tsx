import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, CameraOff, CheckCircle2, History, Info, Loader2, RotateCcw, Save, Timer } from 'lucide-react'
import { PageHead, toast } from '../components/ui'
import { useStore, update } from '../lib/store'
import { FAULT_CUES, FORM_BY_ID, FORM_EXERCISES, FormTracker, type Body, type FormExerciseId, type Pt, type RepRecord, type Side } from '../lib/formEngine'
import { fmtDate, today, uid } from '../lib/util'

const MP_VERSION = '0.10.14'
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

type L = { x: number; y: number; visibility?: number }
const EDGES: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]

/** MediaPipe landmarks → engine body; x is scaled by the frame's aspect so angles are true. */
function toBody(lm: L[], aspect: number): Body {
  const p = (i: number): Pt => ({ x: lm[i].x * aspect, y: lm[i].y, v: lm[i].visibility ?? 1 })
  const side = (o: number): Side => ({ shoulder: p(11 + o), elbow: p(13 + o), wrist: p(15 + o), hip: p(23 + o), knee: p(25 + o), ankle: p(27 + o) })
  return { left: side(0), right: side(1) }
}
const fmtHold = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function FormCheck() {
  const [ex, setEx] = useState<FormExerciseId>('squat')
  const [status, setStatus] = useState<'idle' | 'loading' | 'running' | 'error'>('idle')
  const [error, setError] = useState('')
  const [, tick] = useState(0)
  const tracker = useRef(new FormTracker('squat'))
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const landmarkerRef = useRef<any>(null)
  const rafRef = useRef(0)
  const lastPaint = useRef(0)
  const stored = useStore((s) => s.formSessions)
  const history = useMemo(() => [...(stored ?? [])].reverse().slice(0, 8), [stored])
  const spec = FORM_BY_ID[ex]
  const t = tracker.current
  const isHold = ex === 'plank'

  const stop = () => {
    cancelAnimationFrame(rafRef.current)
    const v = videoRef.current
    ;(v?.srcObject as MediaStream | null)?.getTracks().forEach((tr) => tr.stop())
    if (v) v.srcObject = null
    setStatus('idle')
  }
  useEffect(() => stop, [])
  useEffect(() => { tracker.current = new FormTracker(ex); tick((n) => n + 1) }, [ex])

  const start = async () => {
    setStatus('loading'); setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot open the camera.')
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false })
      const v = videoRef.current!
      v.srcObject = stream
      await v.play()
      if (!landmarkerRef.current) {
        const vision: any = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`)
        const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`)
        landmarkerRef.current = await vision.PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1,
        })
      }
      setStatus('running')
      loop()
    } catch (e) {
      setError((e as Error).message || 'Could not start')
      setStatus('error')
    }
  }

  const loop = () => {
    const v = videoRef.current
    const c = canvasRef.current
    const lmk = landmarkerRef.current
    if (!v || !c || !lmk) return
    if (v.readyState >= 2) {
      c.width = v.videoWidth
      c.height = v.videoHeight
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, c.width, c.height)
      const now = performance.now()
      const res = lmk.detectForVideo(v, now)
      const lm: L[] | undefined = res?.landmarks?.[0]
      const body: Body = lm ? toBody(lm, c.width / c.height) : { left: null, right: null }
      const ev = tracker.current.update(body, now)
      if (lm) {
        ctx.strokeStyle = '#D4FF3A'
        ctx.lineWidth = 4
        for (const [a, b] of EDGES) { ctx.beginPath(); ctx.moveTo(lm[a].x * c.width, lm[a].y * c.height); ctx.lineTo(lm[b].x * c.width, lm[b].y * c.height); ctx.stroke() }
        ctx.fillStyle = '#ffffff'
        for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { ctx.beginPath(); ctx.arc(lm[i].x * c.width, lm[i].y * c.height, 5, 0, Math.PI * 2); ctx.fill() }
      }
      if (ev === 'rep') navigator.vibrate?.(30)
      if (ev || now - lastPaint.current > 150) { lastPaint.current = now; tick((n) => n + 1) }
    }
    rafRef.current = requestAnimationFrame(loop)
  }

  const save = () => {
    const sm = tracker.current.summary()
    if (!sm.reps && sm.holdS < 5) { toast('Nothing to save yet'); return }
    update((s) => { (s.formSessions ??= []).push({ id: uid('fs'), date: today(), exercise: sm.exercise, reps: sm.reps, goodReps: sm.goodReps, avgTempoS: sm.avgTempoS, holdS: sm.holdS, topFault: sm.topFault }) })
    toast('Session saved — your trainer can see it')
    tracker.current.reset(); tick((n) => n + 1)
  }

  const sm = t.summary()
  const recent: RepRecord[] = t.records.slice(-6).reverse()

  return (
    <div>
      <PageHead eyebrow="Camera AI · runs on this device" title="Form check" />
      <div className="row wrap mb" style={{ gap: 6 }}>
        {FORM_EXERCISES.map((e) => (
          <button key={e.id} className={`chip${e.id === ex ? ' on' : ''}`} onClick={() => setEx(e.id)} aria-pressed={e.id === ex}>{e.label}</button>
        ))}
      </div>
      <div className="grid g12">
        <div className="span-8">
          <div className="cam-stage">
            <video ref={videoRef} playsInline muted />
            <canvas ref={canvasRef} />
            {status !== 'running' && (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#f2f1ec', textAlign: 'center', padding: 20 }}>
                {status === 'loading' ? <div><Loader2 className="spin" /><div className="mt-s">Loading pose model (~6 MB)…</div></div>
                  : status === 'error' ? <div><CameraOff /><div className="mt-s" style={{ maxWidth: 360 }}>{error}</div><div className="small mt-s" style={{ color: '#9a9992' }}>Form check needs camera permission and WebGL. Logging still works without it.</div></div>
                  : <div><div className="small mb" style={{ color: '#c9c8c0', maxWidth: 360 }}>{spec.setup}</div><button className="btn primary lg" onClick={start}><Camera /> Start camera</button></div>}
              </div>
            )}
            {status === 'running' && (
              <div className="cam-hud">
                <div className="num">{isHold ? fmtHold(t.holdS) : t.reps}</div>
                <div style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.1em', fontSize: 12 }}>{isHold ? 'Good-form hold' : `${spec.label} · ${sm.goodReps} clean`}</div>
              </div>
            )}
          </div>
          <div className="row mt wrap">
            {status === 'running' && <button className="btn" onClick={stop}><CameraOff /> Stop</button>}
            <button className="btn ghost" onClick={() => { t.reset(); tick((n) => n + 1) }}><RotateCcw /> Reset</button>
            <button className="btn primary" onClick={save} disabled={!sm.reps && sm.holdS < 5}><Save /> Save session</button>
          </div>
        </div>
        <div className="span-4 stack">
          <div className="card">
            <div className="card-title mb">Live feedback</div>
            <div className="h3" style={{ fontSize: 18, lineHeight: 1.35 }}>{t.cue}</div>
            <div className="grid g2 mt">
              <div className="kpi"><span className="faint small">{isHold ? 'Hold' : 'Reps · clean'}</span><span className="v">{isHold ? fmtHold(t.holdS) : `${t.reps} · ${sm.goodReps}`}</span></div>
              <div className="kpi"><span className="faint small">{spec.metricLabel}</span><span className="v">{t.shown ?? '—'}°</span></div>
            </div>
            {!isHold && sm.avgTempoS != null && <div className="small muted mt">Average rep {sm.avgTempoS} s{sm.topFault ? ` · focus: ${FAULT_CUES[sm.topFault]}` : ''}</div>}
            {recent.length > 0 && (
              <div className="stack mt" style={{ gap: 4 }}>
                {recent.map((r) => (
                  <div key={r.n} className="row between small">
                    <span>Rep {r.n} · {r.durationS}s · {r.deepest}°</span>
                    {r.fault ? <span className="tag warn">{r.fault}</span> : <span className="tag ok"><CheckCircle2 size={12} /> clean</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <div className="card-title mb"><History /> Recent sessions</div>
            {history.length === 0 ? <div className="small faint">Saved sessions show here and on your trainer's desk.</div> : (
              <div className="stack" style={{ gap: 6 }}>
                {history.map((h) => (
                  <div key={h.id} className="row between small">
                    <span>{fmtDate(h.date)} · {FORM_BY_ID[h.exercise]?.label ?? h.exercise}</span>
                    <span className="muted">{h.exercise === 'plank' ? <><Timer size={12} /> {fmtHold(h.holdS)}</> : `${h.goodReps}/${h.reps} clean`}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="note"><Info /><div>
            <b>{spec.view === 'front' ? 'Face the camera.' : 'Stand side-on.'}</b> {spec.setup} Good light helps. Video never leaves the device — the pose model runs in the browser (MediaPipe Pose Landmarker).
          </div></div>
          <div className="note warn"><Info /><div>This is a counting and cueing aid, not an injury assessment. Stop if anything hurts and tell your trainer.</div></div>
        </div>
      </div>
    </div>
  )
}
