// Camera form-check engine (Phase 4). Pure and framework-free: the page feeds it pose landmarks,
// it counts reps (or times a hold), scores each rep and picks one coaching cue at a time.
// Mirrored in mobile/lib/domain/form_engine.dart — keep the two in step (same ids, thresholds, cues).
// It is a counting and cueing aid, never an injury assessment.

export interface Pt { x: number; y: number; v: number }
/** One body side, y grows downward, x already scaled to the frame's aspect ratio. */
export interface Side { shoulder: Pt; elbow: Pt; wrist: Pt; hip: Pt; knee: Pt; ankle: Pt }
export interface Body { left: Side | null; right: Side | null }

export type FormExerciseId = 'squat' | 'pushup' | 'lunge' | 'rdl' | 'press' | 'curl' | 'lateral' | 'bridge' | 'plank'
export type View = 'side' | 'front'

/** Angle ABC in degrees, 0–180. */
export function angle(a: Pt, b: Pt, c: Pt) {
  let d = Math.abs(((Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x)) * 180) / Math.PI)
  if (d > 180) d = 360 - d
  return d
}
/** Lean of segment from→to away from vertical (to above from), degrees 0–180. */
export function lean(from: Pt, to: Pt) {
  return Math.abs((Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI)
}
const vis = (s: Side | null) => (s ? (s.shoulder.v + s.elbow.v + s.wrist.v + s.hip.v + s.knee.v + s.ankle.v) / 6 : -1)
/** The side the camera sees better, or null when neither is clear enough. */
export function bestSide(b: Body, min = 0.5): Side | null {
  const s = vis(b.left) >= vis(b.right) ? b.left : b.right
  return vis(s) < min ? null : s
}

interface Fault { id: string; cue: string }
interface Spec {
  id: FormExerciseId
  label: string
  view: View
  setup: string
  /** what is measured, for the HUD */
  metricLabel: string
  /** joint angle shown to the member */
  shown: (s: Side, b: Body) => number
  /** rep metric: starts above `high`, a rep must dip below `low`, counted on return above `high` */
  metric?: (s: Side, b: Body) => number
  low?: number
  high?: number
  /** faults checked on every frame of a rep (first match per rep is recorded) */
  during?: (s: Side, b: Body) => Fault | null
  /** faults checked once the rep completes, from the deepest shown angle */
  after?: (deepest: number, durationS: number) => Fault | null
  /** cue while moving and nothing is wrong */
  midCue?: string
  good: string
  minTempoS: number
}

const tooFast = (min: number, d: number): Fault | null => (d < min ? { id: 'tempo', cue: 'Slow down — control the lowering, about 2 seconds.' } : null)
const bothKnees = (b: Body) => Math.min(b.left ? angle(b.left.hip, b.left.knee, b.left.ankle) : 180, b.right ? angle(b.right.hip, b.right.knee, b.right.ankle) : 180)

export const FORM_EXERCISES: Spec[] = [
  {
    id: 'squat', label: 'Squat', view: 'side', setup: 'Side-on, phone at hip height, 2–3 m away, full body in frame.', metricLabel: 'Knee angle',
    shown: (s) => angle(s.hip, s.knee, s.ankle), metric: (s) => angle(s.hip, s.knee, s.ankle), low: 100, high: 160,
    during: (s) => (angle(s.hip, s.knee, s.ankle) < 120 && lean(s.hip, s.shoulder) > 50 ? { id: 'chest', cue: 'Chest is dropping — keep it proud and brace.' } : null),
    after: (d, t) => (d > 95 ? { id: 'depth', cue: 'Sit a little deeper — hips to knee height.' } : tooFast(1.2, t)),
    midCue: 'Keep going — hips back and down.', good: 'Clean rep. Brace and go again.', minTempoS: 1.2,
  },
  {
    id: 'pushup', label: 'Push-up', view: 'side', setup: 'Side-on, phone on the floor 2 m away, head to heels in frame.', metricLabel: 'Elbow angle',
    shown: (s) => angle(s.shoulder, s.elbow, s.wrist), metric: (s) => angle(s.shoulder, s.elbow, s.wrist), low: 95, high: 155,
    during: (s) => (angle(s.shoulder, s.hip, s.ankle) < 155 ? { id: 'hips', cue: 'Hips are sagging — squeeze glutes, body in one line.' } : null),
    after: (d, t) => (d > 90 ? { id: 'depth', cue: 'Lower your chest a bit more — elbows to 90°.' } : tooFast(1, t)),
    good: 'Strong rep. Body in one line.', minTempoS: 1,
  },
  {
    id: 'lunge', label: 'Lunge', view: 'side', setup: 'Side-on, room for a long step, full body in frame.', metricLabel: 'Front knee',
    shown: (_s, b) => bothKnees(b), metric: (_s, b) => bothKnees(b), low: 105, high: 155,
    during: (s, b) => (bothKnees(b) < 130 && lean(s.hip, s.shoulder) > 25 ? { id: 'torso', cue: 'Stay tall — shoulders over hips.' } : null),
    after: (d, t) => (d > 100 ? { id: 'depth', cue: 'Drop the back knee closer to the floor.' } : tooFast(1.2, t)),
    good: 'Good lunge. Push through the front heel.', minTempoS: 1.2,
  },
  {
    id: 'rdl', label: 'Romanian deadlift', view: 'side', setup: 'Side-on, bar or dumbbells, hips to feet in frame.', metricLabel: 'Hip angle',
    shown: (s) => angle(s.shoulder, s.hip, s.knee), metric: (s) => angle(s.shoulder, s.hip, s.knee), low: 125, high: 165,
    during: (s) => (angle(s.shoulder, s.hip, s.knee) < 140 && angle(s.hip, s.knee, s.ankle) < 125 ? { id: 'knees', cue: 'Turning into a squat — softer knees, push hips back.' } : null),
    after: (_d, t) => tooFast(1.5, t),
    midCue: 'Hinge — hips back, weight close to the legs.', good: 'Nice hinge. Squeeze glutes to stand tall.', minTempoS: 1.5,
  },
  {
    id: 'press', label: 'Shoulder press', view: 'side', setup: 'Side-on, seated or standing, head to hips in frame.', metricLabel: 'Elbow angle',
    shown: (s) => angle(s.shoulder, s.elbow, s.wrist), metric: (s) => 180 - angle(s.shoulder, s.elbow, s.wrist), low: 40, high: 75,
    during: (s) => (lean(s.hip, s.shoulder) > 15 ? { id: 'arch', cue: 'Leaning back — ribs down, brace your core.' } : null),
    after: (d, t) => (d < 160 ? { id: 'lockout', cue: 'Press all the way up — finish with straight arms.' } : tooFast(1, t)),
    good: 'Good press. Control it back to the shoulders.', minTempoS: 1,
  },
  {
    id: 'curl', label: 'Biceps curl', view: 'side', setup: 'Side-on, standing tall, shoulder to hip in frame.', metricLabel: 'Elbow angle',
    shown: (s) => angle(s.shoulder, s.elbow, s.wrist), metric: (s) => angle(s.shoulder, s.elbow, s.wrist), low: 70, high: 140,
    during: (s) => (angle(s.hip, s.shoulder, s.elbow) > 35 ? { id: 'swing', cue: 'Elbow is drifting forward — pin it to your side.' } : lean(s.hip, s.shoulder) > 15 ? { id: 'swing', cue: 'No swinging — stand still and lift with the arm.' } : null),
    after: (_d, t) => tooFast(1.2, t),
    good: 'Clean curl. Lower slowly.', minTempoS: 1.2,
  },
  {
    id: 'lateral', label: 'Lateral raise', view: 'front', setup: 'Face the camera, arms by your sides, head to hips in frame.', metricLabel: 'Arm angle',
    shown: (s) => angle(s.hip, s.shoulder, s.elbow), metric: (s) => 180 - angle(s.hip, s.shoulder, s.elbow), low: 110, high: 150,
    during: (s) => (angle(s.hip, s.shoulder, s.elbow) > 105 ? { id: 'high', cue: 'Stop at shoulder height — no higher.' } : null),
    after: (_d, t) => tooFast(1.2, t),
    good: 'Smooth raise. Lead with the elbows.', minTempoS: 1.2,
  },
  {
    id: 'bridge', label: 'Glute bridge', view: 'side', setup: 'Side-on, lying down, knees bent, shoulders to feet in frame.', metricLabel: 'Hip angle',
    shown: (s) => angle(s.shoulder, s.hip, s.knee), metric: (s) => 180 - angle(s.shoulder, s.hip, s.knee), low: 20, high: 40,
    after: (_d, t) => (t < 1.5 ? { id: 'pause', cue: 'Pause one second at the top and squeeze.' } : null),
    good: 'Good bridge. Ribs down, squeeze at the top.', minTempoS: 1.5,
  },
  {
    id: 'plank', label: 'Plank (hold)', view: 'side', setup: 'Side-on, forearms down, head to heels in frame.', metricLabel: 'Body line',
    shown: (s) => angle(s.shoulder, s.hip, s.ankle),
    good: 'Solid line — breathe and hold.', minTempoS: 0,
  },
]
export const FORM_BY_ID = Object.fromEntries(FORM_EXERCISES.map((e) => [e.id, e])) as Record<FormExerciseId, Spec>

export interface RepRecord { n: number; durationS: number; deepest: number; fault: string | null }
export interface FormSummary { exercise: FormExerciseId; reps: number; goodReps: number; avgTempoS: number | null; holdS: number; topFault: string | null; topFaultCue: string | null }

/** Plank hold verdict from one frame. */
export function plankCheck(s: Side): Fault | null {
  const line = angle(s.shoulder, s.hip, s.ankle)
  if (lean(s.ankle, s.shoulder) < 45) return { id: 'upright', cue: 'Get into position — forearms down, legs straight.' }
  if (line >= 160) return null
  const midY = (s.shoulder.y + s.ankle.y) / 2
  return s.hip.y > midY ? { id: 'sag', cue: 'Hips are sagging — squeeze glutes and tuck the pelvis.' } : { id: 'pike', cue: 'Hips are too high — lower them into one line.' }
}

export class FormTracker {
  readonly spec: Spec
  reps = 0
  records: RepRecord[] = []
  holdS = 0
  cue: string
  shown: number | null = null
  seen = false
  private armed = false
  private down = false
  private startT = 0
  private deepest = 0
  private fault: Fault | null = null
  private lastT: number | null = null
  private ema: number | null = null

  constructor(id: FormExerciseId) {
    this.spec = FORM_BY_ID[id]
    this.cue = this.spec.setup
  }

  reset() {
    Object.assign(this, { reps: 0, records: [], holdS: 0, shown: null, seen: false, armed: false, down: false, fault: null, lastT: null, ema: null })
    this.cue = this.spec.setup
  }

  /** Feed one frame (t in ms). Returns 'rep' when this frame completed a rep. */
  update(body: Body, t: number): 'rep' | null {
    const s = bestSide(body)
    const dt = this.lastT == null ? 0 : Math.min(0.5, (t - this.lastT) / 1000)
    this.lastT = t
    this.seen = !!s
    if (!s) { this.cue = 'Step back — I need to see you from shoulders to feet.'; return null }
    const sp = this.spec
    this.shown = Math.round(sp.shown(s, body))

    if (sp.id === 'plank') {
      const f = plankCheck(s)
      if (!f) this.holdS += dt
      this.cue = f ? f.cue : sp.good
      return null
    }

    const raw = sp.metric!(s, body)
    this.ema = this.ema == null ? raw : this.ema * 0.5 + raw * 0.5
    const m = this.ema
    if (!this.armed) {
      if (m > sp.high!) { this.armed = true; this.cue = `Ready — ${sp.label.toLowerCase()} when you are.` }
      return null
    }
    if (!this.down && m < sp.high! - 5 && this.startT === 0) { this.startT = t; this.deepest = this.shown; this.fault = null }
    if (this.startT) {
      this.deepest = sp.id === 'press' ? Math.max(this.deepest, this.shown) : Math.min(this.deepest, this.shown)
      const f = sp.during?.(s, body)
      if (f) { this.fault ??= f; this.cue = f.cue } else if (sp.midCue && !this.down) this.cue = sp.midCue
    }
    if (!this.down && m < sp.low!) this.down = true
    if (this.down && m > sp.high!) {
      const durationS = Math.round(((t - this.startT) / 1000) * 10) / 10
      const f = this.fault ?? sp.after?.(this.deepest, durationS) ?? null
      this.reps++
      this.records.push({ n: this.reps, durationS, deepest: this.deepest, fault: f?.id ?? null })
      this.cue = f ? `Rep ${this.reps} counted — ${f.cue.charAt(0).toLowerCase()}${f.cue.slice(1)}` : sp.good
      this.down = false
      this.startT = 0
      this.fault = null
      return 'rep'
    }
    // a half rep that came back up without reaching the bottom
    if (!this.down && this.startT && m > sp.high!) this.startT = 0
    return null
  }

  summary(): FormSummary {
    const good = this.records.filter((r) => !r.fault).length
    const counts: Record<string, number> = {}
    for (const r of this.records) if (r.fault) counts[r.fault] = (counts[r.fault] ?? 0) + 1
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    return {
      exercise: this.spec.id,
      reps: this.reps,
      goodReps: good,
      avgTempoS: this.records.length ? Math.round((this.records.reduce((a, r) => a + r.durationS, 0) / this.records.length) * 10) / 10 : null,
      holdS: Math.round(this.holdS),
      topFault: top,
      topFaultCue: top ? FAULT_CUES[top] ?? null : null,
    }
  }
}

/** Plain-language cue for each fault id (used in summaries and the trainer view). */
export const FAULT_CUES: Record<string, string> = {
  depth: 'Work on range of motion — go a little deeper each rep.',
  tempo: 'Slow the lowering down to about 2 seconds.',
  chest: 'Keep the chest up and brace before each squat.',
  hips: 'Keep the body in one line — squeeze glutes.',
  torso: 'Stay tall through the lunge.',
  knees: 'Hinge from the hips with softer knees.',
  arch: 'Brace and keep the ribs down when pressing.',
  lockout: 'Finish each press with straight arms.',
  swing: 'Pin the elbows and stop swinging.',
  high: 'Raise only to shoulder height.',
  pause: 'Pause and squeeze at the top.',
  sag: 'Hips sagging — squeeze glutes.',
  pike: 'Hips too high — lower into one line.',
}
