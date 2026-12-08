// Synthetic-pose checks for the form engine: `npm run test:form`
import { FormTracker, FORM_EXERCISES, type Body, type Pt, type Side, type FormExerciseId } from '../src/lib/formEngine'

let failed = 0
const ok = (c: boolean, msg: string) => { if (!c) { failed++; console.error('✗', msg) } else console.log('✓', msg) }
const P = (x: number, y: number): Pt => ({ x, y, v: 0.95 })
const rad = (d: number) => (d * Math.PI) / 180
/** point at distance len from o, at angle deg measured from straight-down, rotating toward +x */
const from = (o: Pt, deg: number, len: number) => P(o.x + Math.sin(rad(deg)) * len, o.y + Math.cos(rad(deg)) * len)

/** Side-view standing/squatting figure: knee angle k, torso lean tl (deg from vertical). */
function squatPose(k: number, tl = 20): Body {
  const ankle = P(0.5, 0.9)
  const shin = 15 // shin tilts forward
  const knee = from(ankle, 180 - shin, 0.22) // up from ankle
  // thigh direction: rotate so that angle(hip,knee,ankle) = k
  const thighDir = 180 - shin + (180 - k) // degrees from down, going back
  const hip = from(knee, -(360 - thighDir), 0.22)
  const shoulder = from(hip, 180 + tl * -1, 0.3)
  const elbow = from(shoulder, 0, 0.15), wrist = from(elbow, 0, 0.15)
  const s: Side = { shoulder, elbow, wrist, hip, knee, ankle }
  return { left: s, right: null }
}
/** Arm figure: elbow angle e (shoulder-elbow-wrist), upper arm hanging at ua deg from down, torso upright. */
function armPose(e: number, ua = 0, torso = 0): Body {
  const hip = P(0.5, 0.6)
  const shoulder = from(hip, 180 - torso, 0.3)
  const elbow = from(shoulder, ua, 0.15)
  const wrist = from(elbow, ua + (180 - e), 0.15)
  const knee = from(hip, 0, 0.2), ankle = from(knee, 0, 0.2)
  return { left: { shoulder, elbow, wrist, hip, knee, ankle }, right: null }
}
function run(id: FormExerciseId, frames: Body[], fps = 30) {
  const t = new FormTracker(id)
  frames.forEach((b, i) => t.update(b, i * (1000 / fps)))
  return t
}
const sweep = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
const reps = (fn: (v: number) => Body, top: number, bottom: number, count: number, half = 30) =>
  Array.from({ length: count }, () => [...sweep(top, bottom, half), ...sweep(bottom, top, half)].map(fn)).flat()

ok(FORM_EXERCISES.length === 9, '9 exercises defined')

let t = run('squat', [squatPose(175), ...reps((k) => squatPose(k), 175, 80, 3)])
ok(t.reps === 3 && t.summary().goodReps === 3, `squat: 3 deep slow reps all good (${t.reps}, good ${t.summary().goodReps})`)
t = run('squat', [squatPose(175), ...reps((k) => squatPose(k), 175, 97, 2)])
ok(t.reps === 2 && t.summary().topFault === 'depth', `squat: shallow reps flagged depth (${t.summary().topFault})`)
t = run('squat', [squatPose(175), ...reps((k) => squatPose(k), 175, 130, 2)])
ok(t.reps === 0, 'squat: quarter squats are not counted')
t = run('squat', [squatPose(175), ...reps((k) => squatPose(k), 175, 80, 2, 8)])
ok(t.reps === 2 && t.summary().topFault === 'tempo', `squat: fast reps flagged tempo (${t.summary().topFault})`)

t = run('curl', [armPose(170), ...reps((e) => armPose(e), 170, 45, 4)])
ok(t.reps === 4 && t.summary().goodReps === 4, `curl: 4 strict reps (${t.reps}/${t.summary().goodReps})`)
t = run('curl', [armPose(170), ...reps((e) => armPose(e, e < 100 ? 45 : 0), 170, 45, 2)])
ok(t.reps === 2 && t.summary().topFault === 'swing', `curl: elbow drift flagged (${t.summary().topFault})`)

t = run('press', [armPose(80, 170), ...reps((e) => armPose(e, 170), 80, 172, 3)])
ok(t.reps === 3 && t.summary().goodReps === 3, `press: 3 full lockouts (${t.reps}/${t.summary().goodReps})`)
t = run('press', [armPose(80, 170), ...reps((e) => armPose(e, 170, 22), 80, 172, 2)])
ok(t.reps === 2 && t.summary().topFault === 'arch', `press: lean-back flagged (${t.summary().topFault})`)

// lateral raise, front view: arm abduction a (angle hip-shoulder-elbow), straight arm
const lat = (a: number) => armPose(175, a)
t = run('lateral', [lat(15), ...reps(lat, 15, 85, 3)])
ok(t.reps === 3 && t.summary().goodReps === 3, `lateral: 3 reps to shoulder height (${t.reps}/${t.summary().goodReps})`)
t = run('lateral', [lat(15), ...reps(lat, 15, 120, 2)])
ok(t.reps === 2 && t.summary().topFault === 'high', `lateral: too high flagged (${t.summary().topFault})`)

// plank: horizontal body; hip offset dy makes sag (+) or pike (-)
const plank = (dy: number): Body => {
  const shoulder = P(0.2, 0.6), ankle = P(0.9, 0.62), hip = P(0.55, 0.61 + dy)
  const elbow = P(0.2, 0.75), wrist = P(0.35, 0.75), knee = P(0.72, 0.615 + dy / 2)
  return { left: { shoulder, elbow, wrist, hip, knee, ankle }, right: null }
}
t = run('plank', Array.from({ length: 90 }, () => plank(0)))
ok(t.summary().holdS === 3, `plank: 3 s of good hold timed (${t.summary().holdS})`)
t = run('plank', Array.from({ length: 30 }, () => plank(0.12)))
ok(t.holdS === 0 && /sagging/.test(t.cue), 'plank: sagging hips stop the clock')
t = run('plank', Array.from({ length: 30 }, () => plank(-0.12)))
ok(/too high/.test(t.cue), 'plank: piked hips cued')

t = run('rdl', [squatPose(170, 5), ...reps((tl) => squatPose(170, tl), 5, 75, 3, 50)])
ok(t.reps === 3 && t.summary().goodReps === 3, `rdl: 3 hinges (${t.reps}/${t.summary().goodReps})`)
t = run('rdl', [squatPose(170, 5), ...reps((tl) => squatPose(170 - tl * 0.9, tl), 5, 75, 2, 50)])
ok(t.reps === 2 && t.summary().topFault === 'knees', `rdl: squatting the hinge flagged (${t.summary().topFault})`)

// bridge: lying, shoulders on floor; hip lifted by h
const bridge = (h: number): Body => {
  const shoulder = P(0.2, 0.8), hip = P(0.5, 0.8 - h), knee = P(0.7, 0.62), ankle = P(0.78, 0.8)
  return { left: { shoulder, elbow: P(0.3, 0.8), wrist: P(0.4, 0.8), hip, knee, ankle }, right: null }
}
t = run('bridge', [bridge(0), ...reps(bridge, 0, 0.17, 3, 40)])
ok(t.reps === 3, `bridge: 3 reps (${t.reps}, fault ${t.summary().topFault})`)

t = run('lunge', [squatPose(175), ...reps((k) => squatPose(k, 5), 175, 90, 2)])
ok(t.reps === 2 && t.summary().goodReps === 2, `lunge: 2 upright lunges (${t.reps}/${t.summary().goodReps})`)

t = run('squat', Array.from({ length: 10 }, () => ({ left: null, right: null })))
ok(!t.seen && /Step back/.test(t.cue), 'no pose → asks to step back')

if (failed) { console.error(`${failed} failed`); process.exit(1) }
console.log('all form-engine checks passed')
