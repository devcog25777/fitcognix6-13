// Phase 6 demo data: challenge templates, group activities, success stories, trainer/dietitian threads,
// member inbox, broadcast history, the demo dietitian and her first plan. Generated relative to today.
import type { Broadcast, Consents, DietitianPlan, GroupEvent, InboxItem, MealLog, RosterMember, State, SuccessStory, Thread } from '../lib/types'
import { FOODS } from './foods'
import { addDays, iso, rng, today } from '../lib/util'
import { simulateDelivery } from '../lib/community'

// ---------- Challenge templates (ready-made 7 / 30 / 90-day) ----------
export interface ChallengeTemplate { id: string; days: 7 | 30 | 90; title: string; metric: string; blurb: string; icon: 'droplet' | 'footprints' | 'trophy' | 'flame' | 'moon' | 'leaf' | 'dumbbell' | 'sun'; members: number }
export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  { id: 'ch7', days: 7, title: '7-day hydration', metric: '10 glasses a day', blurb: 'Tick it off once you hit your water goal.', icon: 'droplet', members: 412 },
  { id: 'tpl-sugar7', days: 7, title: '7-day no added sugar', metric: 'No sweets, sugary chai or cool drinks', blurb: 'Fruit is fine. Filter coffee without sugar counts.', icon: 'leaf', members: 268 },
  { id: 'tpl-sleep7', days: 7, title: '7-day sleep reset', metric: 'In bed by 10:30, 7+ hours', blurb: 'Phone outside the bedroom helps more than you think.', icon: 'moon', members: 191 },
  { id: 'ch30', days: 30, title: '30-day 10k steps', metric: '10,000 steps daily', blurb: 'Walks after lunch and dinner get you most of the way.', icon: 'footprints', members: 537 },
  { id: 'tpl-plank30', days: 30, title: '30-day plank ladder', metric: 'Plank daily, +5 s each day from 30 s', blurb: 'Straight line from head to heels — stop when the hips sag.', icon: 'dumbbell', members: 233 },
  { id: 'tpl-protein30', days: 30, title: '30-day protein target', metric: 'Hit your protein target every day', blurb: 'Dal, paneer, curd, eggs, chana — log it in Nutrition.', icon: 'flame', members: 318 },
  { id: 'ch90', days: 90, title: '90-day transformation', metric: 'Train 4× a week, log meals', blurb: 'Monthly check-in with your trainer and a body-composition scan.', icon: 'trophy', members: 146 },
  { id: 'tpl-sunrise90', days: 90, title: '90-day sunrise club', metric: 'Move for 20 min before 7 am', blurb: 'Walk, run, yoga or a class — anything that gets you out early.', icon: 'sun', members: 97 },
]
export const TEMPLATE_BY_ID = Object.fromEntries(CHALLENGE_TEMPLATES.map((t) => [t.id, t])) as Record<string, ChallengeTemplate>

/** Simulated other participants for a challenge leaderboard (deterministic per challenge). */
export function challengeField(templateId: string, days: number, roster: RosterMember[], branchId: string, todayIso = today()) {
  let seed = 0
  for (const c of templateId) seed = (seed * 33 + c.charCodeAt(0)) >>> 0
  const r = rng(seed)
  const pool = roster.filter((m) => m.id !== 'me' && m.branchId === branchId)
  const n = Math.min(pool.length, 24)
  const out: { id: string; name: string; doneDays: number; joinedOn: string }[] = []
  for (let k = 0; k < n; k++) {
    const m = pool[Math.floor(r() * pool.length)]
    if (out.some((x) => x.id === m.id)) continue
    const ago = Math.floor(r() * Math.min(days, 40))
    const possible = Math.min(days, ago + 1)
    out.push({ id: m.id, name: m.name.replace(/^(\S+)\s+(\S).*$/, '$1 $2.'), doneDays: Math.max(0, Math.round(possible * (0.45 + r() * 0.55))), joinedOn: iso(addDays(todayIso, -ago)) })
  }
  return out
}

// ---------- Group activities ----------
function nextWeekday(now: Date, weekday: number, plusWeeks = 0) {
  // weekday: 0 = Sunday
  const d = new Date(now)
  d.setDate(d.getDate() + ((weekday - d.getDay() + 7) % 7 || 7) + plusWeeks * 7)
  return iso(d)
}
const crowd = (n: number, offset: number) => Array.from({ length: n }, (_, k) => `m${1001 + ((k * 11 + offset) % 300)}`)

export function createEvents(now = new Date()): GroupEvent[] {
  return [
    { id: 'ev-run', kind: 'run', title: 'Sunday run club · 5 / 10 km', date: nextWeekday(now, 0), time: '06:00', place: 'Unkal Lake, Hubballi (main gate)', mapQuery: 'Unkal Lake Hubballi', branchId: 'hbl-vid', hostId: 't-santosh', capacity: 40, going: crowd(31, 2), waitlist: [], level: 'All paces', notes: 'Two groups: 5 km easy and 10 km steady. Water and banana at the finish. Bring your own bottle — no plastic.' },
    { id: 'ev-yoga', kind: 'yoga', title: 'Sunrise yoga by the lake', date: nextWeekday(now, 6), time: '06:30', place: 'Unkal Lake garden, Hubballi', mapQuery: 'Unkal Lake garden Hubballi', branchId: 'hbl-vid', hostId: 't-pooja', capacity: 25, going: crowd(25, 5), waitlist: crowd(3, 200), level: 'Beginner friendly', notes: 'Bring a mat and a towel. 60 minutes of flow and breath work, then tender coconut.' },
    { id: 'ev-trek', kind: 'trek', title: 'Kalghatgi forest trek', date: nextWeekday(now, 0, 1), time: '05:30', place: 'Kalghatgi (bus from FitCognix Vidyanagar)', mapQuery: 'Kalghatgi Karnataka', branchId: 'hbl-vid', hostId: 't-kiran', capacity: 20, going: crowd(14, 9), waitlist: [], level: 'Moderate · 9 km', notes: 'Shared bus leaves the studio at 5:30. Trail shoes, 2 L water, cap. Breakfast at Kalghatgi on the way back. ₹350 for the bus, paid at the desk.' },
    { id: 'ev-cycle', kind: 'cycle', title: 'Dharwad university loop ride', date: nextWeekday(now, 6, 1), time: '06:15', place: 'Karnatak University gate, Dharwad', mapQuery: 'Karnatak University Dharwad', branchId: 'dwd-sap', hostId: 't-ananya', capacity: 18, going: crowd(9, 30), waitlist: [], level: '20 km · easy', notes: 'Helmets compulsory. Rental cycles from Saptapur branch on request.' },
    { id: 'ev-social', kind: 'social', title: 'Healthy potluck & member meet', date: nextWeekday(now, 5, 1), time: '19:00', place: 'FitCognix Gokul Road, rooftop', mapQuery: 'Gokul Road Hubballi', branchId: 'hbl-gok', hostId: 't-deepa', capacity: 50, going: crowd(22, 60), waitlist: [], level: 'Everyone', notes: 'Bring one high-protein dish (veg or non-veg, labelled). Zumba warm-up at 7.' },
  ]
}

// ---------- Success stories ----------
/** A consented before/after placeholder: a styled card, not a photo (the demo ships no real member photos). */
export function storyArt(label: string, kg: number, tone: 'before' | 'after') {
  const bg = tone === 'before' ? '#2a2a2e' : '#1d2610'
  const fg = tone === 'before' ? '#a9a8a1' : '#d4ff3a'
  const body = tone === 'before'
    ? '<ellipse cx="120" cy="190" rx="54" ry="70"/><circle cx="120" cy="92" r="30"/>'
    : '<path d="M84 260 L92 150 Q120 128 148 150 L156 260 Z"/><circle cx="120" cy="96" r="28"/>'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300"><rect width="240" height="300" fill="${bg}"/><g fill="${fg}" opacity=".22">${body}</g><text x="16" y="30" font-family="Arial" font-size="15" font-weight="700" fill="${fg}" letter-spacing="2">${label.toUpperCase()}</text><text x="16" y="284" font-family="Arial Narrow,Arial" font-size="34" font-weight="700" fill="${fg}">${kg} kg</text></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export function createStories(now = new Date()): SuccessStory[] {
  const s = (id: string, memberId: string, name: string, branchId: string, goal: string, weeks: number, beforeKg: number, afterKg: number, quote: string, status: SuccessStory['status'], ago: number, photos = true, reviewer = 'Kiran Angadi', cheers = 0): SuccessStory => ({
    id, memberId, name, branchId, goal, weeks, beforeKg, afterKg, quote, status, cheers,
    beforeImg: storyArt('Before', beforeKg, 'before'), afterImg: storyArt('After', afterKg, 'after'),
    consent: { photos, quote: true, at: iso(addDays(now, -ago - 1)) },
    reviewer: status === 'approved' ? reviewer : undefined, createdAt: iso(addDays(now, -ago)),
  })
  return [
    s('st1', 'm1012', 'Akshata B.', 'hbl-vid', 'Fat loss', 16, 74, 63.5, 'I stopped crash dieting. Jolada rotti, dal and three strength days a week — that’s it. Kiran sir fixed my squat in week two and I haven’t missed a Monday since.', 'approved', 21, true, 'Kiran Angadi', 128),
    s('st2', 'm1044', 'Manjunath H.', 'hbl-gok', 'Weight gain', 20, 58, 66, 'Five meals, a lot of ragi mudde and progressive overload. Santosh kept me honest with the logbook.', 'approved', 40, false, 'Santosh Patil', 87),
    s('st3', 'm1090', 'Spoorti K.', 'dwd-sap', 'Transformation', 12, 69, 64, 'After my second baby I wanted strength back, not just a number. The plank ladder and Sunday walks did it.', 'approved', 9, true, 'Ananya Rao', 54),
    s('st4', 'm1131', 'Irfan M.', 'hbl-vid', 'Fat loss', 14, 97, 86.5, 'Never thought I would enjoy kickboxing at 38. Lost 10 kg and my BP readings are better — my doctor is happy.', 'pending', 1, true),
  ]
}

// ---------- Messaging ----------
export function createThreads(now = new Date()): Thread[] {
  const ts = (daysAgo: number, h: number, m = 0) => { const d = addDays(now, -daysAgo); d.setHours(h, m, 0, 0); return d.toISOString() }
  return [
    {
      id: 'th-me-kiran', memberId: 'me', staffId: 't-kiran', messages: [
        { id: 'tm1', from: 'member', text: 'Sir, left knee felt a bit off on the last set of squats yesterday. Not pain, just a pinch.', ts: ts(2, 19, 12), read: true },
        { id: 'tm2', from: 'staff', text: 'Thanks for telling me. Keep squats at RPE 7 this week and add box squats to depth. If it turns into pain, stop and we’ll check it together on Thursday.', ts: ts(2, 20, 5), read: true },
        { id: 'tm3', from: 'staff', text: 'Also — great job on 17 visits this month. Saturday PT is moved to 7:30 am, ok?', ts: ts(0, 8, 40), read: false },
      ],
    },
    {
      id: 'th-me-shweta', memberId: 'me', staffId: 'd-shweta', messages: [
        { id: 'tm4', from: 'staff', text: 'Hi Rahul, I’ve put up your dietitian plan under Nutrition → Weekly plan. Try it for two weeks and tell me what doesn’t fit your office days.', ts: ts(1, 11, 0), read: false },
      ],
    },
    { id: 'th-1004-kiran', memberId: 'm1004', staffId: 't-kiran', messages: [{ id: 'tm5', from: 'member', text: 'Can I shift tomorrow’s PT to 6 pm? Office meeting.', ts: ts(0, 9, 15), read: false }] },
    { id: 'th-1009-kiran', memberId: 'm1009', staffId: 't-kiran', messages: [{ id: 'tm6', from: 'member', text: 'Scan done — 1.4 kg down! Thank you.', ts: ts(1, 18, 30), read: true }, { id: 'tm7', from: 'staff', text: 'Brilliant. Same plan, add one walk on Sunday.', ts: ts(1, 19, 0), read: true }] },
    { id: 'th-1023-shweta', memberId: 'm1023', staffId: 'd-shweta', messages: [{ id: 'tm8', from: 'member', text: 'Ma’am, is buttermilk ok at night?', ts: ts(0, 7, 50), read: false }] },
  ]
}

// ---------- Inbox ----------
export function createInbox(now = new Date()): InboxItem[] {
  const ts = (daysAgo: number, h: number) => { const d = addDays(now, -daysAgo); d.setHours(h, 0, 0, 0); return d.toISOString() }
  return [
    { id: 'in1', ts: ts(0, 8), kind: 'message', title: 'Kiran Angadi sent a message', body: 'Saturday PT is moved to 7:30 am, ok?', link: '/messages', read: false },
    { id: 'in2', ts: ts(1, 11), kind: 'plan', title: 'Your dietitian plan is ready', body: 'Shweta Desai wrote a 2,100 kcal plan for you.', link: '/nutrition?tab=plan', read: false },
    { id: 'in3', ts: ts(1, 17), kind: 'event', title: 'Sunday run club at Unkal Lake', body: '5 and 10 km groups, 6:00 am. 9 places left — RSVP in Community.', link: '/community', read: false },
    { id: 'in4', ts: ts(3, 10), kind: 'renewal', title: 'Membership ends in 19 days', body: 'Renew early with NEWYEAR15 for 15 % off the quarterly plan.', link: '/membership', read: true },
    { id: 'in5', ts: ts(5, 7), kind: 'challenge', title: 'Halfway there!', body: '30-day 10k steps — 15 of 30 days done.', link: '/community', read: true },
  ]
}

// ---------- Broadcast history ----------
export function createBroadcasts(now = new Date()): Broadcast[] {
  const at = (daysAgo: number, h: number) => { const d = addDays(now, -daysAgo); d.setHours(h, 0, 0, 0); return d.toISOString() }
  const sent = (id: string, title: string, body: string, segment: Broadcast['segment'], branchId: string, channels: Broadcast['channels'], audience: number, daysAgo: number, promo = false): Broadcast => ({
    id, title, body, segment, branchId, channels, promo, audience, createdAt: at(daysAgo, 9), createdBy: 'Owner', status: 'sent', sentAt: at(daysAgo, 10), ...simulateDelivery(audience, channels, id),
  })
  const future = new Date(now)
  future.setDate(future.getDate() + 2)
  future.setHours(7, 0, 0, 0)
  return [
    { id: 'bc-sched', title: 'Sunday run club is on', body: 'See you at Unkal Lake, 6:00 am. Bring a bottle — we’ll have water and bananas at the finish.', segment: 'all', branchId: 'hbl-vid', channels: ['push', 'inapp'], promo: false, audience: 0, createdAt: at(0, 9), createdBy: 'Owner', scheduledFor: future.toISOString(), status: 'scheduled' },
    sent('bc1', 'Renew early, save 15 %', 'Your membership ends this week. Use NEWYEAR15 at checkout for 15 % off the quarterly plan.', 'expiring7', 'all', ['whatsapp', 'push', 'inapp'], 38, 2, true),
    sent('bc2', 'We miss you!', 'It has been a while. Book any class this week and your first PT check-in is on us.', 'inactive14', 'all', ['whatsapp', 'inapp'], 151, 5, true),
    sent('bc3', 'Zumba moves to Studio B', 'From Monday the 7 pm Zumba runs in Studio B (first floor). Same time, more space.', 'classBookers', 'hbl-gok', ['push', 'inapp'], 64, 8),
    sent('bc4', 'Diwali timings', 'Open 6–10 am only on Diwali day. Regular hours from the next morning.', 'all', 'all', ['push', 'whatsapp', 'inapp'], 852, 30),
  ]
}

// ---------- Dietitian ----------
export interface Dietitian { id: string; name: string; credential: string; branchIds: string[] }
export const DIETITIANS: Dietitian[] = [{ id: 'd-shweta', name: 'Shweta Desai', credential: 'Registered dietitian · M.Sc. Food & Nutrition', branchIds: ['hbl-vid', 'hbl-gok', 'dwd-sap'] }]
export const DIETITIAN_BY_ID = Object.fromEntries(DIETITIANS.map((d) => [d.id, d])) as Record<string, Dietitian>
/** Staff names for threads (trainers come from seed TRAINERS). */
export const dietitianMembers = (roster: RosterMember[]) => roster.filter((m) => m.id === 'me' || (m.planId === 'm12' || m.planId === 'm6') && Number(m.id.slice(1)) % 7 === 0).slice(0, 40)

export function createDietPlans(now = new Date()): DietitianPlan[] {
  return [{
    id: 'dp1', memberId: 'me', dietitianId: 'd-shweta', title: 'Office-day fat loss · 2,100 kcal · non-veg', kcal: 2100, protein: 150, createdAt: iso(addDays(now, -1)), active: true,
    content: '## Weekdays (office)\n- **7:00** — 2 boiled eggs + 1 multigrain toast, black coffee\n- **10:30** — 1 guava or apple + 10 almonds\n- **13:30** — 2 jolada rotti, chicken or soya curry (1 bowl), kosambari, buttermilk\n- **17:00** — roasted chana 40 g + green tea\n- **20:30** — 1 cup rice, dal, palya, curd 150 g\n\n## Weekends\n- Swap lunch for 1 plate bisi bele bath + raita; keep dinner light (soup + paneer bhurji).\n\n## Notes\n- Water 3–3.5 L. Last caffeine before 4 pm.\n- One cheat meal a week, not a cheat day.',
  }]
}

/** Synthetic food log for roster members (the demo only logs real meals for Rahul). */
export function demoMeals(memberId: string, days = 7, todayIso = today()): MealLog[] {
  let seed = 0
  for (const c of memberId) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
  const r = rng(seed)
  const pick = (cats: string[]) => { const list = FOODS.filter((f) => cats.includes(f.cat)); return list[Math.floor(r() * list.length)] }
  const out: MealLog[] = []
  for (let d = 0; d < days; d++) {
    const date = iso(addDays(todayIso, -d))
    if (r() < (d === 0 ? 0.45 : 0.12)) continue // a skipped day (today: many haven't logged yet)
    out.push({ id: `${memberId}-${d}-b`, date, slot: 'breakfast', foodId: pick(['Breakfast']).id, qty: 1 })
    if (r() < 0.6) out.push({ id: `${memberId}-${d}-b2`, date, slot: 'breakfast', foodId: pick(['Protein']).id, qty: 1 })
    out.push({ id: `${memberId}-${d}-l1`, date, slot: 'lunch', foodId: pick(['Rice & Roti']).id, qty: 1 + Math.round(r()) })
    out.push({ id: `${memberId}-${d}-l2`, date, slot: 'lunch', foodId: pick(['Curry & Dal', 'Protein']).id, qty: 1 })
    if (r() < 0.7) out.push({ id: `${memberId}-${d}-s`, date, slot: 'snack', foodId: pick(['Snacks', 'Fruits', 'Drinks', 'Sweets']).id, qty: 1 })
    out.push({ id: `${memberId}-${d}-d1`, date, slot: 'dinner', foodId: pick(['Rice & Roti']).id, qty: 1 })
    out.push({ id: `${memberId}-${d}-d2`, date, slot: 'dinner', foodId: pick(['Curry & Dal', 'Protein', 'Sides']).id, qty: 1 })
    if (r() < 0.55) out.push({ id: `${memberId}-${d}-d3`, date, slot: 'dinner', foodId: pick(['Protein']).id, qty: 1 })
  }
  return out
}

export function createConsents(s: Pick<State, 'healthConsent'>, at = today()): Consents {
  return { health: { granted: !!s.healthConsent, at }, photos: { granted: true, at }, ai: { granted: true, at }, marketing: { granted: false, at } }
}

/** Body-composition scan values on monthly scans (Rahul's seeded history). */
export const SCAN_WEEKS: Record<number, { muscleKg: number; visceralFat: number }> = { 0: { muscleKg: 33.1, visceralFat: 12 }, 4: { muscleKg: 33.4, visceralFat: 11 }, 8: { muscleKg: 33.8, visceralFat: 10 }, 10: { muscleKg: 33.9, visceralFat: 9 } }
