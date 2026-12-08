// Progressive-overload hints for the set logger — the same double-progression rules as the
// Flutter app (mobile/lib/domain/overload.dart) and the server (server/src/insights/engine.ts).
// Deterministic, no AI: work up the rep range at a weight, then add weight and start again.
import type { Exercise } from '../data/exercises'
import type { PlanItem } from '../data/programmes'
import type { SetEntry, WorkoutLog } from './types'

export type OverloadKind = 'increaseWeight' | 'addReps' | 'repeat' | 'deload' | 'bodyweightReps'
export interface OverloadHint { kind: OverloadKind; kg: number; reps: number; sets: number }

/** "8–12", "8-10", "10", "10/leg" → [lo, hi]. Time, AMRAP and wave schemes → null. */
export function repRange(reps: string): [number, number] | null {
  const m = /^\s*(\d+)\s*(?:[–-]\s*(\d+))?\s*(?:\/\s*(arm|leg|side))?\s*$/.exec(reps)
  if (!m) return null
  const lo = +m[1]
  const hi = m[2] ? +m[2] : lo
  return lo > 0 && hi >= lo ? [lo, hi] : null
}

export function weightStep(ex?: Exercise) {
  if (!ex) return 2.5
  return (ex.muscle === 'Legs' || ex.muscle === 'Full body') && (ex.equipment === 'Barbell' || ex.equipment === 'Machine') ? 5 : 2.5
}

const round25 = (kg: number) => Math.round(kg / 2.5) * 2.5

export function recentSessions(workouts: WorkoutLog[], exId: string, limit = 3): SetEntry[][] {
  const out: SetEntry[][] = []
  for (const w of [...workouts].sort((a, b) => b.date.localeCompare(a.date))) {
    const e = w.entries.find((x) => x.ex === exId && x.sets.length)
    if (e) out.push(e.sets)
    if (out.length >= limit) break
  }
  return out
}

export function suggestOverload(item: PlanItem, workouts: WorkoutLog[], ex?: Exercise): OverloadHint | null {
  const range = repRange(item.reps)
  if (!range) return null
  const [lo, hi] = range
  const history = recentSessions(workouts, item.ex)
  if (!history.length) return null
  const last = history[0]
  const minReps = Math.min(...last.map((s) => s.reps))
  const kg = Math.max(...last.map((s) => s.kg))

  if (kg <= 0 || ex?.equipment === 'Bodyweight') return { kind: 'bodyweightReps', kg, reps: minReps + 1, sets: item.sets }

  const work = last.filter((s) => s.kg >= kg)
  const allDone = last.length >= item.sets
  if (allDone && work.length >= item.sets && work.every((s) => s.reps >= hi)) {
    return { kind: 'increaseWeight', kg: kg + weightStep(ex), reps: lo, sets: item.sets }
  }
  const missed = minReps < lo
  if (missed && history.length >= 2) {
    const prev = history[1]
    const prevKg = Math.max(...prev.map((s) => s.kg))
    if (prevKg === kg && prev.some((s) => s.reps < lo)) {
      const lighter = round25(kg * 0.9)
      return { kind: 'deload', kg: lighter < kg ? lighter : Math.max(0, kg - 2.5), reps: lo, sets: item.sets }
    }
  }
  if (missed || !allDone) return { kind: 'repeat', kg, reps: missed ? lo : Math.min(minReps, hi), sets: item.sets }
  return { kind: 'addReps', kg, reps: Math.min(hi, Math.max(lo, minReps + 1)), sets: item.sets }
}

export const OVERLOAD_LABEL: Record<OverloadKind, string> = {
  increaseWeight: 'Add weight',
  addReps: 'Add a rep',
  repeat: 'Repeat',
  deload: 'Deload',
  bodyweightReps: 'Add a rep',
}

export function hintText(h: OverloadHint) {
  const kg = h.kg % 1 === 0 ? h.kg.toFixed(0) : h.kg.toFixed(1)
  switch (h.kind) {
    case 'increaseWeight': return `You hit the top of the range — go ${kg} kg × ${h.reps}`
    case 'addReps': return `Same ${kg} kg, aim for ${h.reps} reps a set`
    case 'repeat': return `Repeat ${kg} kg × ${h.reps} and own every set`
    case 'deload': return `Two tough sessions — drop to ${kg} kg × ${h.reps} and rebuild`
    case 'bodyweightReps': return `Aim for ${h.reps} reps a set`
  }
}
