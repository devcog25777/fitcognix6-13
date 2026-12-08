import type { IWearable } from './insights'
import { today } from './util'

/** One day of device data as the web store keeps it (mirrors the API's WearableDaily, sleep in hours). */
export interface WearableDay extends IWearable { date: string; source: WearableSource }
export type WearableSource = 'health_connect' | 'apple_health' | 'file' | 'manual'
export const SOURCE_LABEL: Record<WearableSource, string> = { health_connect: 'Health Connect', apple_health: 'Apple Health', file: 'File import', manual: 'Manual' }

const D = 86_400_000
const shift = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * D).toISOString().slice(0, 10)
const inRange = (d: string, now: string) => d <= now && d >= shift(now, -90)

/** Same rules as the API: drop future / >90-day-old / empty days, clamp to sane ranges. */
export function cleanWearables(days: WearableDay[], now = today()): WearableDay[] {
  const ok = (n: number | undefined, a: number, b: number) => (n != null && Number.isFinite(n) && n >= a && n <= b ? Math.round(n * 10) / 10 : undefined)
  const by = new Map<string, WearableDay>()
  for (const d of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !inRange(d.date, now)) continue
    const row: WearableDay = { date: d.date, source: d.source, steps: ok(d.steps, 0, 100_000), sleepH: ok(d.sleepH, 0, 18), restingHr: ok(d.restingHr, 30, 220), activeKcal: ok(d.activeKcal, 0, 10_000) }
    if (row.steps == null && row.sleepH == null && row.restingHr == null && row.activeKcal == null) continue
    by.set(`${d.date}|${d.source}`, row)
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

/** Replaces the days a new batch covers for that source and keeps the rest. */
export function mergeWearables(existing: WearableDay[], incoming: WearableDay[]) {
  const keys = new Set(incoming.map((d) => `${d.date}|${d.source}`))
  return cleanWearables([...existing.filter((d) => !keys.has(`${d.date}|${d.source}`)), ...incoming])
}

/**
 * CSV with a header row. Recognised columns (any order, case-insensitive): date, steps,
 * sleep_hours or sleep_minutes, resting_hr, active_kcal. Works with most "export to CSV" apps.
 */
export function parseWearableCsv(text: string): WearableDay[] {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return []
  const head = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/[\s-]+/g, '_'))
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const ci = { date: col('date', 'day'), steps: col('steps', 'step_count'), sh: col('sleep_hours', 'sleep_h', 'sleep'), sm: col('sleep_minutes', 'sleep_min'), hr: col('resting_hr', 'resting_heart_rate', 'rhr'), kc: col('active_kcal', 'active_calories', 'active_energy') }
  if (ci.date < 0) throw new Error('The CSV needs a "date" column (YYYY-MM-DD).')
  const num = (cells: string[], i: number) => (i >= 0 && cells[i]?.trim() ? Number(cells[i]) : undefined)
  return lines.slice(1).map((l) => {
    const c = l.split(',')
    const sm = num(c, ci.sm)
    return { date: c[ci.date]?.trim().slice(0, 10), source: 'file' as const, steps: num(c, ci.steps), sleepH: num(c, ci.sh) ?? (sm != null ? sm / 60 : undefined), restingHr: num(c, ci.hr), activeKcal: num(c, ci.kc) }
  })
}

const attr = (line: string, name: string) => line.match(new RegExp(`${name}="([^"]*)"`))?.[1]
/** "2026-12-07 23:10:00 +0530" → ms */
const appleMs = (s?: string) => (s ? Date.parse(s.replace(/^(\S+) (\S+) ([+-]\d\d)(\d\d)$/, '$1T$2$3:$4')) : NaN)

/**
 * Apple Health "Export All Health Data" → export.xml (unzipped). Streams the file line by line so a
 * multi-hundred-MB export does not have to sit in memory, and keeps only the last 90 days.
 */
export async function parseAppleHealthExport(file: Blob, now = today(), onProgress?: (pct: number) => void): Promise<WearableDay[]> {
  const min = shift(now, -90)
  const steps: Record<string, number> = {}
  const kcal: Record<string, number> = {}
  const hr: Record<string, number[]> = {}
  const sleep: Record<string, number> = {}
  const take = (line: string) => {
    if (!line.includes('<Record')) return
    const type = attr(line, 'type')
    if (!type) return
    const start = attr(line, 'startDate')
    const day = start?.slice(0, 10)
    if (!day || day < min) return
    if (type === 'HKQuantityTypeIdentifierStepCount') steps[day] = (steps[day] ?? 0) + Number(attr(line, 'value') ?? 0)
    else if (type === 'HKQuantityTypeIdentifierActiveEnergyBurned') kcal[day] = (kcal[day] ?? 0) + Number(attr(line, 'value') ?? 0) * (attr(line, 'unit') === 'kJ' ? 0.239 : 1)
    else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') (hr[day] ??= []).push(Number(attr(line, 'value')))
    else if (type === 'HKCategoryTypeIdentifierSleepAnalysis' && /Asleep/.test(attr(line, 'value') ?? '')) {
      const end = attr(line, 'endDate')
      const mins = (appleMs(end) - appleMs(start)) / 60_000
      const night = end?.slice(0, 10)
      if (night && mins > 0 && mins < 16 * 60) sleep[night] = (sleep[night] ?? 0) + mins
    }
  }
  const reader = file.stream().getReader()
  const dec = new TextDecoder()
  let buf = ''
  let read = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    read += value.byteLength
    buf += dec.decode(value, { stream: true })
    const parts = buf.split('\n')
    buf = parts.pop() ?? ''
    for (const p of parts) take(p)
    onProgress?.(Math.min(99, Math.round((read / Math.max(1, file.size)) * 100)))
  }
  take(buf)
  const days = new Set([...Object.keys(steps), ...Object.keys(kcal), ...Object.keys(hr), ...Object.keys(sleep)])
  return cleanWearables([...days].map((date) => ({
    date, source: 'apple_health' as const,
    steps: steps[date] != null ? Math.round(steps[date]) : undefined,
    activeKcal: kcal[date] != null ? Math.round(kcal[date]) : undefined,
    restingHr: hr[date]?.length ? Math.round(hr[date].reduce((a, b) => a + b, 0) / hr[date].length) : undefined,
    sleepH: sleep[date] != null ? Math.round(sleep[date] / 6) / 10 : undefined,
  })), now)
}

/** Three weeks of realistic sample data so the demo shows the device card without a phone. */
export function sampleWearables(now = today()): WearableDay[] {
  let seed = 7
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  return Array.from({ length: 21 }, (_, i) => {
    const date = shift(now, -20 + i)
    const last = i === 20
    return {
      date, source: 'health_connect' as const,
      steps: Math.round(6500 + rnd() * 5500), sleepH: Math.round((6.2 + rnd() * 1.8) * 10) / 10,
      restingHr: last ? 66 : Math.round(58 + rnd() * 3), activeKcal: Math.round(320 + rnd() * 280),
    }
  })
}
