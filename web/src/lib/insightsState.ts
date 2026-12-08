import { EXERCISES } from '../data/exercises'
import { FOOD_BY_ID } from '../data/foods'
import { PROG_BY_ID } from '../data/programmes'
import { buildInsights, type InsightInput } from './insights'
import type { State } from './types'
import { today } from './util'

const MUSCLE_OF = Object.fromEntries(EXERCISES.map((e) => [e.id, e.muscle]))

/** Adapts the web store to the pure insight engine. */
export function insightInput(s: State): InsightInput {
  const byDay: Record<string, { kcal: number; protein: number }> = {}
  for (const m of s.meals) {
    const f = FOOD_BY_ID[m.foodId]
    if (!f) continue
    const d = (byDay[m.date] ??= { kcal: 0, protein: 0 })
    d.kcal += f.kcal * m.qty
    d.protein += f.p * m.qty
  }
  return {
    today: today(),
    goal: s.profile.goal,
    plannedPerWeek: PROG_BY_ID[s.profile.programmeId]?.perWeek ?? 4,
    targetKcal: s.profile.targetKcal,
    targetProtein: s.profile.targetProtein,
    waterGoal: s.profile.waterGoal,
    workouts: s.workouts,
    nutrition: Object.entries(byDay).map(([date, v]) => ({ date, ...v })),
    water: s.water,
    body: s.body,
    checkins: s.readiness ?? [],
    wearables: s.healthConsent ? s.wearables ?? [] : [],
    muscleOf: MUSCLE_OF,
  }
}

export const insightsFor = (s: State) => buildInsights(insightInput(s), s.profile.level)
