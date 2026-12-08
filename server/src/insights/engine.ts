// Mirror of web/src/lib/insights.ts — keep the two in step (same rules on the device and the API).
// Progress intelligence — deterministic analytics that the AI progress report is written from.
// Pure functions over plain data so the server (server/src/insights/engine.ts) runs the same
// rules on Postgres rows. No AI here: every number the coach quotes is computed, not guessed.

export type GoalKey = 'fat_loss' | 'weight_gain' | 'strength' | 'bodybuilding' | 'transformation' | 'general'

export interface ISet { reps: number; kg: number }
export interface IWorkout { date: string; minutes: number; entries: { ex: string; sets: ISet[] }[] }
export interface IDayNutrition { date: string; kcal: number; protein: number }
export interface IBody { date: string; weightKg: number; waistCm?: number }
export interface ICheckin { date: string; sleepH: number; soreness: number; energy: number; stress: number }
/** One day from a wearable / phone (Health Connect, Apple Health or a file import). Sleep is the night ending on `date`. */
export interface IWearable { date: string; steps?: number; sleepH?: number; restingHr?: number; activeKcal?: number; source?: string }

export interface InsightInput {
  today: string
  goal: GoalKey
  plannedPerWeek: number
  targetKcal: number
  targetProtein: number
  waterGoal: number
  workouts: IWorkout[]
  nutrition: IDayNutrition[]
  water: Record<string, number>
  body: IBody[]
  checkins: ICheckin[]
  /** Device data, only when the member consented to health-data processing */
  wearables?: IWearable[]
  /** exercise id → muscle group, for the weekly set balance */
  muscleOf: Record<string, string>
}

// ---------- date helpers (UTC-safe YYYY-MM-DD arithmetic) ----------
const D = 86_400_000
const toMs = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const shift = (s: string, n: number) => fromMs(toMs(s) + n * D)
const between = (d: string, a: string, b: string) => d >= a && d <= b
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
const avg = (a: number[]) => (a.length ? sum(a) / a.length : 0)
const r1 = (n: number) => Math.round(n * 10) / 10
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

export const volumeOf = (w: IWorkout) => sum(w.entries.flatMap((e) => e.sets.map((s) => s.kg * s.reps)))
const setsOf = (w: IWorkout) => sum(w.entries.map((e) => e.sets.length))

// ---------- weekly series ----------
export interface WeekRow {
  weekStart: string
  label: string
  sessions: number
  minutes: number
  volumeKg: number
  sets: number
  avgKcal: number
  avgProtein: number
  loggedDays: number
  waterAvg: number
  weightKg: number | null
}

/** Rolling 7-day buckets ending today, oldest first. */
export function weeklySeries(inp: InsightInput, weeks = 8): WeekRow[] {
  const out: WeekRow[] = []
  for (let k = weeks - 1; k >= 0; k--) {
    const end = shift(inp.today, -7 * k)
    const start = shift(end, -6)
    const ws = inp.workouts.filter((w) => between(w.date, start, end))
    const ns = inp.nutrition.filter((n) => between(n.date, start, end) && n.kcal > 0)
    const days = Array.from({ length: 7 }, (_, i) => shift(start, i))
    const bw = inp.body.filter((b) => between(b.date, start, end))
    out.push({
      weekStart: start,
      label: k === 0 ? 'This wk' : `-${k}w`,
      sessions: ws.length,
      minutes: sum(ws.map((w) => w.minutes)),
      volumeKg: Math.round(sum(ws.map(volumeOf))),
      sets: sum(ws.map(setsOf)),
      avgKcal: Math.round(avg(ns.map((n) => n.kcal))),
      avgProtein: Math.round(avg(ns.map((n) => n.protein))),
      loggedDays: ns.length,
      waterAvg: r1(avg(days.map((d) => inp.water[d] ?? 0))),
      weightKg: bw.length ? r1(bw[bw.length - 1].weightKg) : null,
    })
  }
  return out
}

// ---------- consistency ----------
export interface Consistency { score: number; training: number; nutrition: number; hydration: number; label: string; bestStreakWeeks: number }

/** Last 4 weeks: training vs plan (50 %), food logged with protein ≥ 80 % of target (30 %), water ≥ 80 % of goal (20 %). */
export function consistency(inp: InsightInput, series = weeklySeries(inp, 8)): Consistency {
  const last4 = series.slice(-4)
  const training = avg(last4.map((w) => clamp(w.sessions / Math.max(1, inp.plannedPerWeek), 0, 1)))
  const from = shift(inp.today, -27)
  const days = Array.from({ length: 28 }, (_, i) => shift(from, i))
  const nutDays = days.filter((d) => {
    const n = inp.nutrition.find((x) => x.date === d)
    return n && n.kcal > 0 && n.protein >= inp.targetProtein * 0.8
  }).length
  const nutrition = nutDays / 28
  const hydration = days.filter((d) => (inp.water[d] ?? 0) >= inp.waterGoal * 0.8).length / 28
  const score = Math.round((training * 0.5 + nutrition * 0.3 + hydration * 0.2) * 100)
  let best = 0
  let run = 0
  for (const w of series) {
    run = w.sessions >= inp.plannedPerWeek ? run + 1 : 0
    best = Math.max(best, run)
  }
  const label = score >= 85 ? 'Locked in' : score >= 70 ? 'Consistent' : score >= 50 ? 'Building' : 'Patchy'
  return { score, training: Math.round(training * 100), nutrition: Math.round(nutrition * 100), hydration: Math.round(hydration * 100), label, bestStreakWeeks: best }
}

// ---------- training load ----------
export type LoadStatus = 'detraining' | 'optimal' | 'high' | 'spike' | 'new'
export interface Load { acuteKg: number; chronicKg: number; acwr: number | null; status: LoadStatus; consecutiveDays: number; daysSinceRest: number }

/** Acute (7-day) vs chronic (28-day weekly average) volume. Sweet spot ≈ 0.8–1.3. */
export function trainingLoad(inp: InsightInput): Load {
  const acute = sum(inp.workouts.filter((w) => between(w.date, shift(inp.today, -6), inp.today)).map(volumeOf))
  const chronic = sum(inp.workouts.filter((w) => between(w.date, shift(inp.today, -27), inp.today)).map(volumeOf)) / 4
  const trained = new Set(inp.workouts.map((w) => w.date))
  let consecutive = 0
  let d = inp.today
  if (!trained.has(d)) d = shift(d, -1)
  while (trained.has(d)) { consecutive++; d = shift(d, -1) }
  let since = 0
  d = inp.today
  while (trained.has(d) && since < 30) { since++; d = shift(d, -1) }
  const acwr = chronic > 0 ? Math.round((acute / chronic) * 100) / 100 : null
  // Need a real baseline before judging load: some history before the last two weeks and 6+ sessions in 28 days.
  const history = inp.workouts.filter((w) => w.date < shift(inp.today, -13)).length
  const recent = inp.workouts.filter((w) => between(w.date, shift(inp.today, -27), inp.today)).length
  const status: LoadStatus = acwr == null || history === 0 || recent < 6 ? 'new' : acwr < 0.8 ? 'detraining' : acwr <= 1.3 ? 'optimal' : acwr <= 1.5 ? 'high' : 'spike'
  return { acuteKg: Math.round(acute), chronicKg: Math.round(chronic), acwr, status, consecutiveDays: consecutive, daysSinceRest: since }
}

// ---------- readiness & recovery ----------
export type Band = 'green' | 'amber' | 'red'
export interface Factor { label: string; impact: number; detail: string }
export interface Readiness {
  score: number
  band: Band
  factors: Factor[]
  checkedIn: boolean
  action: 'train' | 'lighter' | 'recover'
  headline: string
  tips: string[]
}

export function readiness(inp: InsightInput, load = trainingLoad(inp)): Readiness {
  const factors: Factor[] = []
  let score = 75
  const c = inp.checkins.find((x) => x.date === inp.today) ?? inp.checkins.find((x) => x.date === shift(inp.today, -1))
  const w = wearableSummary(inp)
  if (!c && w?.sleepLastNight != null) {
    const sl = w.sleepLastNight
    factors.push({ label: 'Sleep (device)', impact: sl >= 7.5 ? 10 : sl >= 6.5 ? 3 : sl >= 5.5 ? -8 : -18, detail: `${sl} h` })
  }
  if (w?.rhrDelta != null) {
    const d = w.rhrDelta
    const imp = d >= 7 ? -10 : d >= 4 ? -5 : d <= -2 ? 3 : 0
    if (imp) factors.push({ label: 'Resting heart rate', impact: imp, detail: `${d > 0 ? '+' : ''}${d} bpm vs your normal` })
  }
  if (c) {
    const sleep = c.sleepH >= 7.5 ? 10 : c.sleepH >= 6.5 ? 3 : c.sleepH >= 5.5 ? -8 : -18
    factors.push({ label: 'Sleep', impact: sleep, detail: `${c.sleepH} h` })
    const sore = [0, 6, 2, -4, -10, -16][clamp(Math.round(c.soreness), 1, 5)]
    factors.push({ label: 'Soreness', impact: sore, detail: `${c.soreness}/5` })
    const energy = [0, -12, -6, 0, 5, 9][clamp(Math.round(c.energy), 1, 5)]
    factors.push({ label: 'Energy', impact: energy, detail: `${c.energy}/5` })
    const stress = [0, 4, 2, 0, -5, -10][clamp(Math.round(c.stress), 1, 5)]
    factors.push({ label: 'Stress', impact: stress, detail: `${c.stress}/5` })
  }
  const loadImpact = load.status === 'spike' ? -15 : load.status === 'high' ? -7 : load.status === 'detraining' ? 4 : 0
  if (loadImpact) factors.push({ label: 'Training load', impact: loadImpact, detail: load.acwr != null ? `${load.acwr}× your 4-week average` : 'new' })
  if (load.consecutiveDays >= 3) factors.push({ label: 'Days in a row', impact: -4 * (load.consecutiveDays - 2), detail: `${load.consecutiveDays} days without rest` })
  const yday = inp.nutrition.find((n) => n.date === shift(inp.today, -1))
  if (yday && yday.kcal > 0) {
    const p = yday.protein / Math.max(1, inp.targetProtein)
    factors.push({ label: 'Protein yesterday', impact: p >= 0.9 ? 4 : p >= 0.7 ? 0 : -5, detail: `${Math.round(yday.protein)} g of ${inp.targetProtein} g` })
  }
  const water = inp.water[shift(inp.today, -1)] ?? 0
  if (water) factors.push({ label: 'Water yesterday', impact: water >= inp.waterGoal * 0.8 ? 3 : -3, detail: `${water} of ${inp.waterGoal} glasses` })

  score = clamp(Math.round(score + sum(factors.map((f) => f.impact))), 5, 100)
  const band: Band = score >= 70 ? 'green' : score >= 50 ? 'amber' : 'red'
  const action = band === 'green' ? 'train' : band === 'amber' ? 'lighter' : 'recover'
  const headline = action === 'train' ? 'Good to train as planned' : action === 'lighter' ? 'Train, but lighter today' : 'Make today a recovery day'
  const tips: string[] = []
  if (action === 'lighter') tips.push('Keep the session, cut one set per exercise and stop 2–3 reps short of failure.')
  if (action === 'recover') tips.push('Swap the session for a 30–40 minute walk, mobility or a yoga class.')
  if (w?.rhrDelta != null && w.rhrDelta >= 7) tips.push(`Resting heart rate is ${w.rhrDelta} bpm above your normal. It often rises after hard training, short sleep or stress — skip max-effort sets today, and if you feel unwell, rest and check with a doctor.`)
  if (!c && w?.sleepLastNight != null && w.sleepLastNight < 6.5) tips.push('Your device logged under 6.5 hours of sleep — aim for 7–8 tonight.')
  if (c && c.sleepH < 6.5) tips.push('Aim for 7–8 hours tonight — lights out 30 minutes earlier, no screens in bed.')
  if (c && c.soreness >= 4) tips.push('Very sore: light movement and stretching beats complete rest. See your trainer if one spot hurts sharply or for days.')
  if (load.status === 'spike') tips.push('This week’s volume jumped well past your recent average — that is when niggles start. Ease back for a few days.')
  if (load.consecutiveDays >= 4) tips.push(`You have trained ${load.consecutiveDays} days in a row. Take a rest day in the next 48 hours.`)
  if (yday && yday.protein < inp.targetProtein * 0.7) tips.push('Protein was low yesterday — add curd, eggs, paneer, dal or chicken to each meal today.')
  if (!c) tips.push(w ? 'Device data is in — add the 10-second check-in (soreness, energy, stress) for the full picture.' : 'Do the 10-second check-in for a sharper readiness score.')
  if (!tips.length) tips.push('Warm up well and chase today’s overload targets.')
  return { score, band, factors, checkedIn: !!c, action, headline, tips }
}

// ---------- wearables ----------
export interface WearableSummary {
  days: number
  lastSync: string
  sources: string[]
  avgSteps7: number | null
  avgSleep7: number | null
  sleepLastNight: number | null
  rhrToday: number | null
  rhrBaseline: number | null
  /** today's resting HR minus the 28-day baseline (needs 7+ earlier readings) */
  rhrDelta: number | null
  activeKcal7: number | null
}

/** Rolls device days (several sources may report the same day) into the numbers readiness and the UI use. */
export function wearableSummary(inp: InsightInput): WearableSummary | null {
  const raw = (inp.wearables ?? []).filter((x) => x.date <= inp.today && x.date >= shift(inp.today, -28))
  if (!raw.length) return null
  // merge per day: max steps / kcal (sources overlap), first non-null sleep and resting HR
  const byDay: Record<string, IWearable> = {}
  for (const x of raw) {
    const d = (byDay[x.date] ??= { date: x.date })
    if (x.steps != null) d.steps = Math.max(d.steps ?? 0, x.steps)
    if (x.activeKcal != null) d.activeKcal = Math.max(d.activeKcal ?? 0, x.activeKcal)
    if (x.sleepH != null && d.sleepH == null) d.sleepH = x.sleepH
    if (x.restingHr != null && d.restingHr == null) d.restingHr = x.restingHr
  }
  const days = Object.values(byDay).sort((a, b) => (a.date < b.date ? -1 : 1))
  const last7 = days.filter((d) => d.date > shift(inp.today, -7))
  const nums = (a: (number | undefined)[]) => a.filter((n): n is number => n != null)
  const st = nums(last7.map((d) => d.steps))
  const sl = nums(last7.map((d) => d.sleepH))
  const kc = nums(last7.map((d) => d.activeKcal))
  const todayRow = byDay[inp.today]
  const rhrToday = todayRow?.restingHr ?? byDay[shift(inp.today, -1)]?.restingHr ?? null
  const base = nums(days.filter((d) => d.date < inp.today && d.date >= shift(inp.today, -28)).map((d) => d.restingHr))
  const rhrBaseline = base.length >= 7 ? Math.round(avg(base)) : null
  return {
    days: days.length,
    lastSync: days[days.length - 1].date,
    sources: [...new Set(raw.map((x) => x.source ?? 'device'))],
    avgSteps7: st.length ? Math.round(avg(st)) : null,
    avgSleep7: sl.length ? r1(avg(sl)) : null,
    sleepLastNight: todayRow?.sleepH ?? null,
    rhrToday,
    rhrBaseline,
    rhrDelta: rhrToday != null && rhrBaseline != null ? rhrToday - rhrBaseline : null,
    activeKcal7: kc.length ? Math.round(avg(kc)) : null,
  }
}

// ---------- automatic difficulty adjustment ----------
export type Difficulty = 'progress' | 'hold' | 'deload' | 'simplify' | 'level_up'
export interface DifficultyAdvice { action: Difficulty; volumeChangePct: number; title: string; reason: string }

export function difficultyAdvice(inp: InsightInput, c = consistency(inp), load = trainingLoad(inp), level?: 'beginner' | 'intermediate' | 'advanced'): DifficultyAdvice {
  const series = weeklySeries(inp, 6)
  const vols = series.map((w) => w.volumeKg)
  const rising = vols.slice(-4).every((v, i, a) => i === 0 || v >= a[i - 1] * 0.97)
  const weeksTrained = series.filter((w) => w.sessions > 0).length
  if (load.status === 'spike') return { action: 'deload', volumeChangePct: -30, title: 'Deload week', reason: 'Volume this week is more than 1.5× your 4-week average. Cut sets by about a third for 5–7 days, keep the weights.' }
  if (weeksTrained >= 5 && rising && load.status !== 'detraining' && c.training >= 90) {
    if (level && level !== 'advanced' && c.score >= 80) return { action: 'level_up', volumeChangePct: 10, title: `Ready for ${level === 'beginner' ? 'intermediate' : 'advanced'}`, reason: 'Five-plus weeks of full attendance and steadily rising volume. Ask your trainer to move you up a programme level.' }
    return { action: 'progress', volumeChangePct: 5, title: 'Push on', reason: 'Attendance and volume are both climbing. Add one set to your first two exercises or follow the weight jumps in the logger.' }
  }
  if (weeksTrained >= 6 && rising && load.status === 'optimal') return { action: 'deload', volumeChangePct: -30, title: 'Planned deload', reason: 'Six straight weeks of build-up. A lighter week now lets the gains land.' }
  if (c.training < 50) return { action: 'simplify', volumeChangePct: -20, title: 'Make it easier to show up', reason: `You hit ${c.training}% of planned sessions over 4 weeks. Shorter 35–40 minute sessions you actually do beat long ones you skip.` }
  if (load.status === 'detraining') return { action: 'hold', volumeChangePct: 0, title: 'Get back to plan', reason: 'This week’s volume is below your 4-week average. Keep the same weights and fit in the sessions you missed before adding anything.' }
  return { action: 'hold', volumeChangePct: 0, title: 'Stay the course', reason: 'Your load is in the productive range. Keep the plan and beat last week’s numbers by a rep here and there.' }
}

// ---------- muscle-group balance ----------
export interface MuscleRow { muscle: string; sets: number; status: 'low' | 'ok' | 'high' }
const SET_RANGE: [number, number] = [8, 20]

export function muscleBalance(inp: InsightInput): MuscleRow[] {
  const from = shift(inp.today, -6)
  const counts: Record<string, number> = {}
  for (const w of inp.workouts.filter((x) => between(x.date, from, inp.today))) {
    for (const e of w.entries) {
      const m = inp.muscleOf[e.ex]
      if (!m || m === 'Cardio') continue
      counts[m] = (counts[m] ?? 0) + e.sets.length
    }
  }
  return ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core']
    .map((m) => ({ muscle: m, sets: counts[m] ?? 0 }))
    .map((r) => ({ ...r, status: r.sets < SET_RANGE[0] ? 'low' : r.sets > SET_RANGE[1] ? 'high' : 'ok' }) as MuscleRow)
}

// ---------- body trend vs goal ----------
export type TrendVerdict = 'on_track' | 'too_fast' | 'too_slow' | 'wrong_direction' | 'maintaining' | 'insufficient'
export interface Trend { kgPerWeek: number; pctPerWeek: number; verdict: TrendVerdict; note: string; waistChangeCm: number | null; projected4w: number | null }

/** Least-squares slope of weight over the last 42 days. */
export function bodyTrend(inp: InsightInput): Trend {
  const from = shift(inp.today, -41)
  const pts = inp.body.filter((b) => b.date >= from)
  if (pts.length < 3) return { kgPerWeek: 0, pctPerWeek: 0, verdict: 'insufficient', note: 'Log your weight at least once a week for a trend.', waistChangeCm: null, projected4w: null }
  const xs = pts.map((p) => (toMs(p.date) - toMs(from)) / D)
  const ys = pts.map((p) => p.weightKg)
  const mx = avg(xs)
  const my = avg(ys)
  const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / Math.max(1e-9, sum(xs.map((x) => (x - mx) ** 2)))
  const kgW = Math.round(slope * 7 * 100) / 100
  const now = ys[ys.length - 1]
  const pct = Math.round((kgW / now) * 1000) / 10
  const waists = pts.filter((p) => p.waistCm != null)
  const waist = waists.length >= 2 ? r1(waists[waists.length - 1].waistCm! - waists[0].waistCm!) : null
  const losing = ['fat_loss', 'transformation'].includes(inp.goal)
  const gaining = ['weight_gain', 'bodybuilding'].includes(inp.goal)
  let verdict: TrendVerdict = 'maintaining'
  let note = 'Weight is steady — right for strength and general fitness. Judge progress by lifts and waist.'
  if (losing) {
    if (pct > 0.1) { verdict = 'wrong_direction'; note = 'Weight is creeping up. Check portions at dinner and weekend meals; keep protein high.' }
    else if (pct > -0.25) { verdict = 'too_slow'; note = waist != null && waist < 0 ? 'Scale is slow but your waist is shrinking — recomposition. Hold steady.' : 'Loss has stalled. Trim about 150–200 kcal a day or add 2,000 steps.' }
    else if (pct < -1) { verdict = 'too_fast'; note = 'Losing over 1 % a week risks muscle. Add about 150 kcal, mostly protein.' }
    else { verdict = 'on_track'; note = 'Losing 0.25–1 % a week — the sweet spot for keeping muscle.' }
  } else if (gaining) {
    if (pct < -0.1) { verdict = 'wrong_direction'; note = 'Weight is dropping. Add a 300–400 kcal snack: banana + peanut butter, curd rice, or a shake.' }
    else if (pct < 0.1) { verdict = 'too_slow'; note = 'Not gaining yet. Add about 200 kcal a day and recheck in two weeks.' }
    else if (pct > 0.6) { verdict = 'too_fast'; note = 'Gaining fast — some of that is likely fat. Trim about 150 kcal a day.' }
    else { verdict = 'on_track'; note = 'Gaining 0.1–0.6 % a week — lean-gain territory.' }
  }
  return { kgPerWeek: kgW, pctPerWeek: pct, verdict, note, waistChangeCm: waist, projected4w: r1(now + kgW * 4) }
}

// ---------- all together ----------
export interface InsightBundle {
  series: WeekRow[]
  consistency: Consistency
  load: Load
  readiness: Readiness
  difficulty: DifficultyAdvice
  muscles: MuscleRow[]
  trend: Trend
  wearable: WearableSummary | null
  highlights: string[]
}

export function buildInsights(inp: InsightInput, level?: 'beginner' | 'intermediate' | 'advanced'): InsightBundle {
  const series = weeklySeries(inp, 8)
  const c = consistency(inp, series)
  const load = trainingLoad(inp)
  const rd = readiness(inp, load)
  const diff = difficultyAdvice(inp, c, load, level)
  const muscles = muscleBalance(inp)
  const trend = bodyTrend(inp)
  const wearable = wearableSummary(inp)
  const cur = series[series.length - 1]
  const prev = series[series.length - 2]
  const highlights: string[] = []
  if (prev && cur.volumeKg > prev.volumeKg && prev.volumeKg > 0) highlights.push(`Volume up ${Math.round(((cur.volumeKg - prev.volumeKg) / prev.volumeKg) * 100)}% on last week`)
  if (c.bestStreakWeeks >= 2) highlights.push(`${c.bestStreakWeeks} weeks in a row on plan`)
  if (trend.verdict === 'on_track') highlights.push(`Weight trend ${trend.kgPerWeek > 0 ? '+' : ''}${trend.kgPerWeek} kg/week, on target`)
  if (trend.waistChangeCm != null && trend.waistChangeCm < 0) highlights.push(`Waist down ${Math.abs(trend.waistChangeCm)} cm in 6 weeks`)
  const low = muscles.filter((m) => m.status === 'low' && m.sets > 0).map((m) => m.muscle)
  if (low.length) highlights.push(`Light on ${low.join(', ').toLowerCase()} this week`)
  if (wearable?.avgSteps7 != null && wearable.avgSteps7 >= 8000) highlights.push(`${wearable.avgSteps7.toLocaleString('en-IN')} steps a day this week`)
  return { series, consistency: c, load, readiness: rd, difficulty: diff, muscles, trend, wearable, highlights }
}

/** Prompt for the AI-written progress report. The model only narrates — every number comes from here. */
export function reportPrompt(name: string, goal: string, b: InsightBundle, targets: { kcal: number; protein: number }, lang: string) {
  const cur = b.series[b.series.length - 1]
  const four = b.series.slice(-4)
  const lines = [
    `Write my FitCognix progress report for the last 4 weeks in ${lang === 'hi' ? 'Hindi' : lang === 'kn' ? 'Kannada' : 'English'}. Use ONLY these numbers, do not invent any.`,
    `Member: ${name}. Goal: ${goal.replace('_', ' ')}.`,
    `Weekly sessions (oldest→newest): ${four.map((w) => w.sessions).join(', ')}. Volume kg: ${four.map((w) => w.volumeKg).join(', ')}.`,
    `Consistency score ${b.consistency.score}/100 (${b.consistency.label}): training ${b.consistency.training}%, nutrition ${b.consistency.nutrition}%, hydration ${b.consistency.hydration}%.`,
    `Nutrition this week: ${cur.avgKcal} kcal/day (target ${targets.kcal}), ${cur.avgProtein} g protein (target ${targets.protein}), logged ${cur.loggedDays}/7 days.`,
    `Weight trend: ${b.trend.kgPerWeek} kg/week (${b.trend.pctPerWeek}%/week) → ${b.trend.verdict.replace('_', ' ')}.${b.trend.waistChangeCm != null ? ` Waist change ${b.trend.waistChangeCm} cm.` : ''}`,
    `Training load: ${b.load.status}${b.load.acwr != null ? ` (${b.load.acwr}× 4-week average)` : ''}. Readiness today ${b.readiness.score}/100.`,
    `Coach recommendation: ${b.difficulty.title} — ${b.difficulty.reason}`,
    `Muscle sets this week: ${b.muscles.map((m) => `${m.muscle} ${m.sets}`).join(', ')}.`,
    ...(b.wearable ? [`Device data (7-day averages): ${b.wearable.avgSteps7 ?? '—'} steps/day, ${b.wearable.avgSleep7 ?? '—'} h sleep${b.wearable.rhrDelta != null ? `, resting heart rate ${b.wearable.rhrDelta > 0 ? '+' : ''}${b.wearable.rhrDelta} bpm vs normal` : ''}.`] : []),
    'Structure: a 2-sentence summary, "Wins" (3 bullets), "Focus next" (3 bullets, specific and doable), one closing line. Under 220 words. Plain text, no tables. No medical claims.',
  ]
  return lines.join('\n')
}

// ---------- progressive overload (mirror of web/src/lib/overload.ts and mobile overload.dart) ----------
export type OverloadKind = 'increaseWeight' | 'addReps' | 'repeat' | 'deload' | 'bodyweightReps'
export interface OverloadHint { kind: OverloadKind; kg: number; reps: number; sets: number }
export interface PlanItemLite { ex: string; sets: number; reps: string }
export interface ExerciseLite { muscle: string; equipment: string }

export function repRange(reps: string): [number, number] | null {
  const m = /^\s*(\d+)\s*(?:[–-]\s*(\d+))?\s*(?:\/\s*(arm|leg|side))?\s*$/.exec(reps)
  if (!m) return null
  const lo = +m[1]
  const hi = m[2] ? +m[2] : lo
  return lo > 0 && hi >= lo ? [lo, hi] : null
}
export function weightStep(ex?: ExerciseLite) {
  if (!ex) return 2.5
  return (ex.muscle === 'Legs' || ex.muscle === 'Full body') && (ex.equipment === 'Barbell' || ex.equipment === 'Machine') ? 5 : 2.5
}
export function suggestOverload(item: PlanItemLite, workouts: IWorkout[], ex?: ExerciseLite): OverloadHint | null {
  const range = repRange(item.reps)
  if (!range) return null
  const [lo, hi] = range
  const history: ISet[][] = []
  for (const w of [...workouts].sort((a, b) => b.date.localeCompare(a.date))) {
    const e = w.entries.find((x) => x.ex === item.ex && x.sets.length)
    if (e) history.push(e.sets)
    if (history.length >= 3) break
  }
  if (!history.length) return null
  const last = history[0]
  const minReps = Math.min(...last.map((s) => s.reps))
  const kg = Math.max(...last.map((s) => s.kg))
  if (kg <= 0 || ex?.equipment === 'Bodyweight') return { kind: 'bodyweightReps', kg, reps: minReps + 1, sets: item.sets }
  const work = last.filter((s) => s.kg >= kg)
  const allDone = last.length >= item.sets
  if (allDone && work.length >= item.sets && work.every((s) => s.reps >= hi)) return { kind: 'increaseWeight', kg: kg + weightStep(ex), reps: lo, sets: item.sets }
  const missed = minReps < lo
  if (missed && history.length >= 2) {
    const prev = history[1]
    if (Math.max(...prev.map((s) => s.kg)) === kg && prev.some((s) => s.reps < lo)) {
      const lighter = Math.round((kg * 0.9) / 2.5) * 2.5
      return { kind: 'deload', kg: lighter < kg ? lighter : Math.max(0, kg - 2.5), reps: lo, sets: item.sets }
    }
  }
  if (missed || !allDone) return { kind: 'repeat', kg, reps: missed ? lo : Math.min(minReps, hi), sets: item.sets }
  return { kind: 'addReps', kg, reps: Math.min(hi, Math.max(lo, minReps + 1)), sets: item.sets }
}
