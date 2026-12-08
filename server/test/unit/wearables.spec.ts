import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { readiness, shift, wearableSummary, buildInsights, type InsightInput, type IWearable } from '../../src/insights/engine'
import { cleanDays, SyncDto } from '../../src/wearables/wearables.module'

const TODAY = '2026-12-08'
const base = (wearables: IWearable[] = [], over: Partial<InsightInput> = {}): InsightInput => ({
  today: TODAY, goal: 'fat_loss', plannedPerWeek: 4, targetKcal: 2100, targetProtein: 150, waterGoal: 10,
  workouts: [], nutrition: [], water: {}, body: [], checkins: [], muscleOf: {}, wearables, ...over,
})
const month = (rhr: (i: number) => number, extra: Partial<IWearable> = {}) =>
  Array.from({ length: 21 }, (_, i) => ({ date: shift(TODAY, -i), steps: 9000, sleepH: 7.6, restingHr: rhr(i), source: 'health_connect', ...extra }))

describe('wearable sync', () => {
  it('returns null without device data', () => {
    expect(wearableSummary(base())).toBeNull()
    expect(buildInsights(base()).wearable).toBeNull()
  })

  it('averages the last 7 days and merges overlapping sources', () => {
    const w = [...month(() => 60), { date: TODAY, steps: 12000, source: 'apple_health' }]
    const s = wearableSummary(base(w))!
    expect(s.avgSteps7).toBe(Math.round((9000 * 6 + 12000) / 7))
    expect(s.avgSleep7).toBe(7.6)
    expect(s.sources.sort()).toEqual(['apple_health', 'health_connect'])
  })

  it('needs 7 earlier readings before it compares resting heart rate', () => {
    const few = month(() => 60).slice(0, 5)
    expect(wearableSummary(base(few))!.rhrBaseline).toBeNull()
  })

  it('lowers readiness when resting heart rate is well above normal', () => {
    const normal = readiness(base(month(() => 60)))
    const raised = readiness(base(month((i) => (i === 0 ? 69 : 60))))
    expect(wearableSummary(base(month((i) => (i === 0 ? 69 : 60))))!.rhrDelta).toBe(9)
    expect(raised.score).toBeLessThan(normal.score)
    expect(raised.factors.find((f) => f.label === 'Resting heart rate')?.impact).toBe(-10)
    expect(raised.tips.join(' ')).toMatch(/resting heart rate/i)
    expect(raised.tips.join(' ')).not.toMatch(/you have|diagnos/i)
  })

  it('uses device sleep only when there is no check-in', () => {
    const short = month(() => 60, { sleepH: 5 })
    expect(readiness(base(short)).factors.find((f) => f.label === 'Sleep (device)')?.impact).toBe(-18)
    const withCheckin = readiness(base(short, { checkins: [{ date: TODAY, sleepH: 8, soreness: 2, energy: 4, stress: 2 }] }))
    expect(withCheckin.factors.find((f) => f.label === 'Sleep (device)')).toBeUndefined()
    expect(withCheckin.factors.find((f) => f.label === 'Sleep')?.impact).toBe(10)
  })

  it('validates uploads and drops future, stale and empty days', () => {
    const bad = plainToInstance(SyncDto, { source: 'fitbit_cloud', days: [{ date: TODAY, restingHr: 10 }] })
    const props = validateSync(bad).map((e) => e.property)
    expect(props).toContain('source')
    expect(props).toContain('days')
    const kept = cleanDays([{ date: shift(TODAY, 1), steps: 10 }, { date: shift(TODAY, -120), steps: 10 }, { date: TODAY }, { date: TODAY, steps: 5000 }, { date: shift(TODAY, -1), sleepMinutes: 420 }], TODAY)
    expect(kept.map((d) => d.date)).toEqual([shift(TODAY, -1), TODAY])
  })
})
