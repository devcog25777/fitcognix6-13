import { bodyTrend, buildInsights, consistency, difficultyAdvice, muscleBalance, readiness, repRange, shift, suggestOverload, trainingLoad, weeklySeries, type InsightInput, type IWorkout } from '../../src/insights/engine'

const TODAY = '2026-12-08'
const lift = (date: string, kg: number, reps = 10, sets = 3, ex = 'back-squat'): IWorkout => ({ date, minutes: 55, entries: [{ ex, sets: Array.from({ length: sets }, () => ({ kg, reps })) }] })

function base(over: Partial<InsightInput> = {}): InsightInput {
  return {
    today: TODAY, goal: 'fat_loss', plannedPerWeek: 4, targetKcal: 2100, targetProtein: 150, waterGoal: 10,
    workouts: [], nutrition: [], water: {}, body: [], checkins: [], muscleOf: { 'back-squat': 'Legs', 'bench-press': 'Chest' }, ...over,
  }
}

/** n weeks of 4 sessions a week, volume growing a little each week. */
function steady(weeks: number, growth = 1.03) {
  const out: IWorkout[] = []
  for (let w = weeks - 1; w >= 0; w--) {
    for (const d of [0, 2, 4, 5]) out.push(lift(shift(TODAY, -(w * 7) - d), Math.round(60 * growth ** (weeks - w))))
  }
  return out
}

describe('progress intelligence engine', () => {
  it('buckets 8 rolling weeks ending today', () => {
    const s = weeklySeries(base({ workouts: steady(8) }))
    expect(s).toHaveLength(8)
    expect(s[7].weekStart).toBe(shift(TODAY, -6))
    expect(s.every((w) => w.sessions === 4)).toBe(true)
  })

  it('scores consistency from training, nutrition and hydration', () => {
    const days = Array.from({ length: 28 }, (_, i) => shift(TODAY, -i))
    const full = consistency(base({ workouts: steady(4), nutrition: days.map((date) => ({ date, kcal: 2000, protein: 150 })), water: Object.fromEntries(days.map((d) => [d, 10])) }))
    expect(full.score).toBe(100)
    expect(full.label).toBe('Locked in')
    const none = consistency(base())
    expect(none.score).toBe(0)
  })

  it('flags a volume spike against the 4-week average', () => {
    const w = steady(4, 1)
    // three extra heavy sessions this week
    w.push(lift(shift(TODAY, -1), 120, 10, 6), lift(shift(TODAY, -3), 120, 10, 6), lift(shift(TODAY, -6), 120, 10, 6))
    const load = trainingLoad(base({ workouts: [...w, ...steady(8, 1).filter((x) => x.date < shift(TODAY, -27))] }))
    expect(load.acwr).toBeGreaterThan(1.5)
    expect(load.status).toBe('spike')
    expect(difficultyAdvice(base({ workouts: [...w, ...steady(8, 1)] })).action).toBe('deload')
  })

  it('lowers readiness for poor sleep and soreness', () => {
    const good = readiness(base({ checkins: [{ date: TODAY, sleepH: 8, soreness: 1, energy: 5, stress: 1 }] }))
    const bad = readiness(base({ checkins: [{ date: TODAY, sleepH: 4.5, soreness: 5, energy: 1, stress: 5 }] }))
    expect(good.band).toBe('green')
    expect(good.action).toBe('train')
    expect(bad.band).toBe('red')
    expect(bad.action).toBe('recover')
    expect(bad.tips.join(' ')).toMatch(/7–8 hours/)
  })

  it('asks for fewer, shorter sessions when attendance is low', () => {
    const w = [lift(shift(TODAY, -2), 60), lift(shift(TODAY, -16), 60)]
    expect(difficultyAdvice(base({ workouts: w })).action).toBe('simplify')
  })

  it('suggests a level-up after weeks of full attendance and rising volume', () => {
    const days = Array.from({ length: 28 }, (_, i) => shift(TODAY, -i))
    const inp = base({ workouts: steady(6, 1.04), nutrition: days.map((date) => ({ date, kcal: 2000, protein: 150 })), water: Object.fromEntries(days.map((d) => [d, 10])) })
    expect(difficultyAdvice(inp, undefined, undefined, 'beginner').action).toBe('level_up')
  })

  it('counts weekly sets per muscle group', () => {
    const rows = muscleBalance(base({ workouts: [lift(shift(TODAY, -1), 60, 10, 4), lift(shift(TODAY, -3), 60, 10, 5, 'bench-press')] }))
    expect(rows.find((r) => r.muscle === 'Legs')!.sets).toBe(4)
    expect(rows.find((r) => r.muscle === 'Chest')!.sets).toBe(5)
    expect(rows.find((r) => r.muscle === 'Back')!.status).toBe('low')
  })

  it('judges the weight trend against the goal', () => {
    const body = Array.from({ length: 6 }, (_, i) => ({ date: shift(TODAY, -35 + i * 7), weightKg: 90 - i * 0.5, waistCm: 96 - i * 0.5 }))
    const t = bodyTrend(base({ body }))
    expect(t.kgPerWeek).toBeCloseTo(-0.5, 1)
    expect(t.verdict).toBe('on_track')
    expect(t.waistChangeCm).toBe(-2.5)
    expect(bodyTrend(base({ goal: 'weight_gain', body })).verdict).toBe('wrong_direction')
    expect(bodyTrend(base()).verdict).toBe('insufficient')
  })

  it('builds the whole bundle', () => {
    const b = buildInsights(base({ workouts: steady(8) }), 'intermediate')
    expect(b.series).toHaveLength(8)
    expect(b.readiness.score).toBeGreaterThan(0)
    expect(Array.isArray(b.highlights)).toBe(true)
  })
})

describe('progressive overload', () => {
  it('parses rep ranges', () => {
    expect(repRange('8–12')).toEqual([8, 12])
    expect(repRange('10/leg')).toEqual([10, 10])
    expect(repRange('AMRAP')).toBeNull()
  })

  it('adds weight once every set reaches the top of the range', () => {
    const h = suggestOverload({ ex: 'back-squat', sets: 3, reps: '8–10' }, [lift('2026-12-07', 60, 10)], { muscle: 'Legs', equipment: 'Barbell' })
    expect(h).toEqual({ kind: 'increaseWeight', kg: 65, reps: 8, sets: 3 })
  })

  it('deloads after two missed sessions at the same weight', () => {
    const h = suggestOverload({ ex: 'back-squat', sets: 3, reps: '8–10' }, [lift('2026-12-01', 80, 6), lift('2026-12-07', 80, 6)], { muscle: 'Legs', equipment: 'Barbell' })
    expect(h?.kind).toBe('deload')
    expect(h?.kg).toBe(72.5)
  })
})
