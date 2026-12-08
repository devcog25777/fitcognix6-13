import { LIBRARY } from './library'
import { SCAN_WEEKS } from './community'
import type { Branch, ClassSession, MealLog, Plan, RosterMember, State, Trainer, WorkoutLog, BodyEntry, Payment } from '../lib/types'
import { addDays, iso, rng, weekdayIdx } from '../lib/util'
import { PROG_BY_ID, type Goal } from './programmes'

export const BRANCHES: Branch[] = [
  { id: 'hbl-vid', name: 'Vidyanagar', city: 'Hubballi' },
  { id: 'hbl-gok', name: 'Gokul Road', city: 'Hubballi' },
  { id: 'dwd-sap', name: 'Saptapur', city: 'Dharwad' },
]

export const TRAINERS: Trainer[] = [
  { id: 't-kiran', name: 'Kiran Angadi', speciality: 'Strength & PT', branchId: 'hbl-vid', rating: 4.9, years: 9 },
  { id: 't-pooja', name: 'Pooja Kulkarni', speciality: 'Yoga & mobility', branchId: 'hbl-vid', rating: 4.8, years: 7 },
  { id: 't-imran', name: 'Imran Mulla', speciality: 'Kickboxing & karate', branchId: 'hbl-vid', rating: 4.7, years: 11 },
  { id: 't-deepa', name: 'Deepa Shettar', speciality: 'Zumba & dance', branchId: 'hbl-gok', rating: 4.8, years: 6 },
  { id: 't-santosh', name: 'Santosh Patil', speciality: 'CrossFit & HIIT', branchId: 'hbl-gok', rating: 4.6, years: 5 },
  { id: 't-ananya', name: 'Ananya Rao', speciality: 'Nutrition & transformation', branchId: 'dwd-sap', rating: 4.9, years: 8 },
]
export const TRAINER_BY_ID = Object.fromEntries(TRAINERS.map((t) => [t.id, t])) as Record<string, Trainer>

export const PLANS: Plan[] = [
  { id: 'm1', name: 'Monthly', months: 1, price: 1799, kind: 'membership', perks: ['Gym floor access', 'All group classes', 'App + AI coach'] },
  { id: 'm3', name: 'Quarterly', months: 3, price: 4499, kind: 'membership', perks: ['Everything in Monthly', '1 body composition scan', '7-day freeze'] },
  { id: 'm6', name: 'Half-yearly', months: 6, price: 7999, kind: 'membership', perks: ['Everything in Quarterly', '2 PT intro sessions', '15-day freeze'] },
  { id: 'm12', name: 'Annual', months: 12, price: 13999, kind: 'membership', perks: ['Everything in Half-yearly', 'Diet consult every quarter', '30-day freeze', 'Guest passes ×4'] },
  { id: 'pt12', name: 'PT · 12 sessions', months: 1, price: 7200, kind: 'pt', sessions: 12, perks: ['1:1 with a certified coach', 'Custom programme', 'Weekly check-in'] },
  { id: 'pt24', name: 'PT · 24 sessions', months: 2, price: 12999, kind: 'pt', sessions: 24, perks: ['Everything in PT 12', 'Diet plan reviewed by coach', 'Monthly assessment'] },
]
export const PLAN_BY_ID = Object.fromEntries(PLANS.map((p) => [p.id, p])) as Record<string, Plan>

const FIRST_M = ['Rahul', 'Vinay', 'Manjunath', 'Basavaraj', 'Prakash', 'Sachin', 'Abhishek', 'Naveen', 'Siddharth', 'Arjun', 'Mahesh', 'Shivakumar', 'Irfan', 'Rohit', 'Karthik', 'Suresh', 'Anand', 'Vijay', 'Yusuf', 'Pavan']
const FIRST_F = ['Sneha', 'Akshata', 'Kavya', 'Shruti', 'Priya', 'Ankita', 'Bhagya', 'Divya', 'Meghana', 'Sahana', 'Ayesha', 'Rashmi', 'Nikita', 'Spoorti', 'Lakshmi', 'Pallavi']
const LAST = ['Hiremath', 'Patil', 'Kulkarni', 'Joshi', 'Desai', 'Angadi', 'Bellad', 'Hosamani', 'Shettar', 'Naik', 'Gadag', 'Madiwalar', 'Huded', 'Kamat', 'Pujar', 'Mulla', 'Jahagirdar', 'Torvi', 'Bhat', 'Kattimani']
const GOALS: Goal[] = ['fat_loss', 'weight_gain', 'strength', 'bodybuilding', 'transformation', 'general']

function makeRoster(now: Date): RosterMember[] {
  const r = rng(77)
  const out: RosterMember[] = []
  for (let n = 0; n < 860; n++) {
    const female = r() < 0.42
    const first = (female ? FIRST_F : FIRST_M)[Math.floor(r() * (female ? FIRST_F.length : FIRST_M.length))]
    const last = LAST[Math.floor(r() * LAST.length)]
    const planRoll = r()
    const planId = planRoll < 0.34 ? 'm1' : planRoll < 0.66 ? 'm3' : planRoll < 0.8 ? 'm6' : 'm12'
    const months = PLAN_BY_ID[planId].months
    const joined = addDays(now, -Math.floor(20 + r() * 420))
    const expires = addDays(now, Math.floor(-25 + r() * months * 30))
    const lastVisitAgo = r() < 0.18 ? Math.floor(14 + r() * 30) : Math.floor(r() * 6)
    const goal = GOALS[Math.floor(r() * GOALS.length)]
    const startWeight = Math.round((female ? 58 : 70) + r() * 26)
    const delta = goal === 'weight_gain' ? 1 + r() * 4 : -(r() * 7)
    const branchRoll = r()
    out.push({
      id: `m${1000 + n}`,
      name: `${first} ${last}`,
      phone: `+91 9${Math.floor(100000000 + r() * 899999999)}`,
      gender: female ? 'female' : 'male',
      goal,
      planId,
      joined: iso(joined),
      expires: iso(expires),
      lastVisit: iso(addDays(now, -lastVisitAgo)),
      visits30: lastVisitAgo > 13 ? Math.floor(r() * 3) : Math.floor(6 + r() * 18),
      trainerId: TRAINERS[Math.floor(r() * TRAINERS.length)].id,
      branchId: branchRoll < 0.55 ? 'hbl-vid' : branchRoll < 0.82 ? 'hbl-gok' : 'dwd-sap',
      due: r() < 0.14 ? [1799, 4499, 2250, 900][Math.floor(r() * 4)] : 0,
      startWeight,
      currentWeight: Math.round((startWeight + delta) * 10) / 10,
    })
  }
  out[0] = { ...out[0], id: 'me', name: 'Rahul Hiremath', gender: 'male', goal: 'fat_loss', planId: 'm3', trainerId: 't-kiran', branchId: 'hbl-vid', startWeight: 86.4, currentWeight: 81.2, due: 0, lastVisit: iso(now), visits30: 17, joined: iso(addDays(now, -74)), expires: iso(addDays(now, 16)) }
  return out
}

const C = (id: string, type: ClassSession['type'], title: string, trainerId: string, weekday: number, time: string, minutes: number, capacity: number, filled: number, room: string): ClassSession => ({
  id, type, title, trainerId, weekday, time, minutes, capacity,
  booked: Array.from({ length: filled }, (_, k) => `m${1001 + ((k * 7 + weekday * 3) % 140)}`),
  waitlist: [], room,
})

function makeClasses(): ClassSession[] {
  return [
    C('c1', 'Yoga', 'Sunrise Hatha', 't-pooja', 0, '06:00', 60, 20, 14, 'Studio 2'),
    C('c2', 'HIIT', 'HIIT 45', 't-santosh', 0, '07:15', 45, 16, 16, 'Turf'),
    C('c3', 'Zumba', 'Zumba Fitness', 't-deepa', 0, '18:30', 50, 30, 21, 'Studio 1'),
    C('c4', 'PT', 'PT · Kiran', 't-kiran', 0, '19:00', 60, 1, 0, 'Floor'),
    C('c5', 'Kickboxing', 'Kickboxing Basics', 't-imran', 1, '07:00', 60, 14, 9, 'Combat room'),
    C('c6', 'CrossFit', 'WOD', 't-santosh', 1, '18:00', 60, 14, 12, 'Turf'),
    C('c7', 'Yoga', 'Power Vinyasa', 't-pooja', 1, '19:30', 60, 20, 11, 'Studio 2'),
    C('c8', 'Yoga', 'Sunrise Hatha', 't-pooja', 2, '06:00', 60, 20, 17, 'Studio 2'),
    C('c9', 'Cardio', 'Spin & Row', 't-santosh', 2, '07:00', 45, 12, 7, 'Cardio deck'),
    C('c10', 'Dance', 'Bollywood Dance', 't-deepa', 2, '18:30', 60, 25, 25, 'Studio 1'),
    C('c11', 'Karate', 'Karate · Kids 8–14', 't-imran', 2, '17:00', 60, 18, 13, 'Combat room'),
    C('c12', 'PT', 'PT · Kiran', 't-kiran', 2, '19:00', 60, 1, 0, 'Floor'),
    C('c13', 'HIIT', 'HIIT 45', 't-santosh', 3, '07:15', 45, 16, 10, 'Turf'),
    C('c14', 'Kickboxing', 'Fight Conditioning', 't-imran', 3, '19:00', 60, 14, 14, 'Combat room'),
    C('c15', 'Zumba', 'Zumba Gold', 't-deepa', 3, '10:00', 45, 25, 8, 'Studio 1'),
    C('c16', 'Yoga', 'Yin & Breath', 't-pooja', 4, '06:00', 60, 20, 9, 'Studio 2'),
    C('c17', 'CrossFit', 'WOD', 't-santosh', 4, '18:00', 60, 14, 11, 'Turf'),
    C('c18', 'Dance', 'Hip-hop Basics', 't-deepa', 4, '19:00', 60, 25, 16, 'Studio 1'),
    C('c19', 'PT', 'PT · Kiran', 't-kiran', 4, '19:00', 60, 1, 0, 'Floor'),
    C('c20', 'Cardio', 'Stair & Sled', 't-santosh', 5, '07:30', 45, 12, 6, 'Turf'),
    C('c21', 'Karate', 'Karate · Adults', 't-imran', 5, '08:30', 75, 18, 10, 'Combat room'),
    C('c22', 'Zumba', 'Saturday Zumba Party', 't-deepa', 5, '17:30', 60, 40, 33, 'Studio 1'),
    C('c23', 'Yoga', 'Sunday Long Flow', 't-pooja', 6, '07:00', 90, 24, 15, 'Studio 2'),
    C('c24', 'HIIT', 'Partner HIIT', 't-santosh', 6, '08:30', 45, 20, 12, 'Turf'),
  ]
}

function makeWorkouts(now: Date): WorkoutLog[] {
  const prog = PROG_BY_ID['shred-4']
  const r = rng(11)
  const logs: WorkoutLog[] = []
  let k = 0
  for (let ago = 70; ago >= 1; ago--) {
    const d = addDays(now, -ago)
    const wd = weekdayIdx(d)
    if (![0, 1, 3, 4].includes(wd)) continue
    if (r() < 0.12) continue
    const day = prog.days[k % prog.days.length]
    const week = Math.floor((70 - ago) / 7)
    k++
    logs.push({
      id: `w${ago}`,
      date: iso(d),
      programmeId: prog.id,
      dayName: day.name,
      minutes: Math.round(48 + r() * 22),
      entries: day.items.map((it) => {
        const base: Record<string, number> = { 'incline-db-press': 16, 'barbell-row': 45, 'db-shoulder-press': 12, 'lat-pulldown': 40, 'back-squat': 60, rdl: 50, 'bulgarian-split-squat': 10, 'calf-raise': 40, 'bench-press': 50, 'seated-row': 40, 'lateral-raise': 6, 'triceps-pushdown': 18, 'hammer-curl': 10, 'hip-thrust': 60, 'leg-press': 100, 'walking-lunge': 10, 'kb-swing': 16 }
        const kg = base[it.ex] ? Math.round((base[it.ex] + week * base[it.ex] * 0.025) * 2) / 2 : 0
        const reps = parseInt(it.reps) || 10
        return { ex: it.ex, sets: Array.from({ length: it.sets }, (_, s) => ({ reps: Math.max(1, reps - (s > 1 ? 1 : 0)), kg })) }
      }),
    })
  }
  return logs
}

function makeMeals(now: Date): MealLog[] {
  const days: [string, string, number][][] = [
    [['breakfast', 'idli', 1.5], ['breakfast', 'sambar', 1], ['breakfast', 'filter-coffee', 1], ['lunch', 'jowar-roti-jolada-rotti', 2], ['lunch', 'chicken-curry', 1], ['lunch', 'kosambari', 1], ['snack', 'whey-protein', 1], ['snack', 'banana', 1], ['dinner', 'chapati-phulka', 2], ['dinner', 'dal-tadka', 1], ['dinner', 'grilled-chicken-breast', 1]],
    [['breakfast', 'masala-omelette', 1], ['breakfast', 'multigrain-roti', 2], ['lunch', 'ragi-mudde', 1], ['lunch', 'soppu-saaru-greens-curry', 1], ['lunch', 'egg-curry', 1], ['snack', 'roasted-chana', 1], ['snack', 'buttermilk-majjige', 1], ['dinner', 'brown-rice', 1], ['dinner', 'fish-curry-mangalore-style', 1], ['dinner', 'cucumber-salad', 1]],
    [['breakfast', 'poha-avalakki', 1], ['breakfast', 'boiled-egg', 2], ['lunch', 'steamed-rice', 1], ['lunch', 'sambar', 1], ['lunch', 'chicken-sukka', 1], ['snack', 'greek-yogurt', 1], ['dinner', 'jowar-roti-jolada-rotti', 2], ['dinner', 'palak-paneer', 1]],
  ]
  const out: MealLog[] = []
  for (let ago = 6; ago >= 1; ago--) {
    const date = iso(addDays(now, -ago))
    days[ago % 3].forEach(([slot, foodId, qty], n) => out.push({ id: `ml${ago}_${n}`, date, slot: slot as MealLog['slot'], foodId, qty }))
  }
  const t = iso(now)
  ;[['breakfast', 'pesarattu', 2], ['breakfast', 'coconut-chutney', 1], ['breakfast', 'filter-coffee', 1], ['lunch', 'jowar-roti-jolada-rotti', 2], ['lunch', 'chicken-curry', 1], ['lunch', 'curd-dahi', 1]].forEach(([slot, foodId, qty], n) =>
    out.push({ id: `mlt_${n}`, date: t, slot: slot as MealLog['slot'], foodId: foodId as string, qty: qty as number }),
  )
  return out
}

function makeBody(now: Date): BodyEntry[] {
  const out: BodyEntry[] = []
  const weights = [86.4, 86.0, 85.3, 84.9, 84.6, 83.8, 83.5, 82.9, 82.2, 81.9, 81.2]
  weights.forEach((w, n) => {
    const d = addDays(now, -(10 - n) * 7)
    out.push({
      date: iso(d), weightKg: w,
      waistCm: Math.round((98 - n * 0.75) * 10) / 10, neckCm: 39, hipCm: Math.round((104 - n * 0.4) * 10) / 10,
      chestCm: Math.round((104 - n * 0.3) * 10) / 10, armCm: Math.round((35 + n * 0.08) * 10) / 10, thighCm: Math.round((60 - n * 0.25) * 10) / 10,
      ...SCAN_WEEKS[n],
    })
  })
  return out
}

function makePayments(now: Date): Payment[] {
  return [
    { id: 'p1', date: iso(addDays(now, -74)), planId: 'm3', amount: 4499, method: 'UPI · rahul.h@okaxis', ref: 'pay_Nx81hQ2LmB7cRt', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0412' },
    { id: 'p2', date: iso(addDays(now, -74)), planId: 'pt12', amount: 7200, method: 'Card · HDFC ···· 4417', ref: 'pay_Nx81kV9TpA2eWd', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0413' },
    { id: 'p0', date: iso(addDays(now, -170)), planId: 'm1', amount: 1799, method: 'UPI · rahul.h@okaxis', ref: 'pay_MZ3c0aLq1vHt9P', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0118' },
  ]
}

const LIVE_MODES: Record<string, 'online' | 'hybrid'> = { c7: 'hybrid', c15: 'online', c16: 'online', c18: 'hybrid', c23: 'hybrid' }
/** Online/hybrid classes in the demo timetable (also used to backfill older saves). */
export const withLiveModes = (cs: ClassSession[]) => cs.map((c) => (LIVE_MODES[c.id] && !c.mode ? { ...c, mode: LIVE_MODES[c.id] } : c))

export function createSeed(): State {
  const now = new Date()
  return {
    version: 4,
    role: 'member',
    lang: 'en',
    theme: 'dark',
    branchId: 'all',
    profile: {
      id: 'me', name: 'Rahul Hiremath', phone: '+91 98450 31277', gender: 'male', age: 31, heightCm: 176, weightKg: 81.2,
      goal: 'fat_loss', level: 'intermediate', diet: 'nonveg',
      parq: {}, doctorFlag: false, onboarded: true,
      memberCode: 'FCX-HBL-04127', branchId: 'hbl-vid', joined: iso(addDays(now, -74)),
      programmeId: 'shred-4', trainerId: 't-kiran', targetKcal: 2100, targetProtein: 150, waterGoal: 10,
    },
    workouts: makeWorkouts(now),
    meals: makeMeals(now),
    water: Object.fromEntries(Array.from({ length: 35 }, (_, n) => [iso(addDays(now, -n)), n === 0 ? 5 : [9, 10, 8, 10, 7, 9, 10][n % 7]])),
    readiness: Array.from({ length: 6 }, (_, n) => ({ date: iso(addDays(now, -n - 1)), sleepH: [7, 6.5, 7.5, 8, 6, 7][n], soreness: [3, 2, 2, 3, 4, 2][n], energy: [4, 3, 4, 4, 3, 4][n], stress: [2, 3, 2, 2, 3, 2][n] })),
    reports: [],
    library: structuredClone(LIBRARY),
    body: makeBody(now),
    classes: withLiveModes(makeClasses()).map((c) => (c.id === 'c7' || c.id === 'c13' ? { ...c, booked: [...c.booked, 'me'] } : c)),
    membership: { planId: 'm3', start: iso(addDays(now, -74)), end: iso(addDays(now, 16)), status: 'active', ptLeft: 5 },
    payments: makePayments(now),
    roster: makeRoster(now),
    aiPlans: [
      { id: 'ap1', kind: 'diet', memberId: 'me', title: 'Fat-loss diet · 2,100 kcal · non-veg', createdAt: iso(addDays(now, -2)), provider: 'Pollinations · openai-fast', review: 'pending',
        content: 'Breakfast — 2 pesarattu + coconut chutney (1 tbsp) + filter coffee, less sugar\nMid-morning — 1 guava + 10 almonds\nLunch — 2 jolada rotti, chicken curry (1 bowl), kosambari, buttermilk\nEvening — whey in toned milk, or roasted chana 40 g\nDinner — 1 cup brown rice, fish curry, cucumber salad\n\nProtein ≈ 148 g · Carbs ≈ 210 g · Fat ≈ 62 g' },
      { id: 'ap2', kind: 'workout', memberId: 'me', title: 'Shred 4 · week 9–10 adjustments', createdAt: iso(addDays(now, -9)), provider: 'Gemini · gemini-3.5-flash-lite', review: 'approved', reviewer: 'Kiran Angadi', note: 'Good. Keep squat at RPE 8, no grinding.',
        content: 'Upper A — add a 4th set on rows; keep presses at 8–10.\nLower A — back squat 4×6 at RPE 8; RDL 3×10.\nUpper B — swap cable fly for push-ups to failure ×2.\nLower B — hip thrust 4×10; finish with 10 min easy row.' },
    ],
    chat: [],
    sessions: [
      { id: 's1', trainerId: 't-kiran', memberId: 'me', date: iso(addDays(now, -3)), kind: 'PT', notes: 'Squat depth improving. Cue: brace before descent. Left knee caves on rep 6+.' },
      { id: 's2', trainerId: 't-kiran', memberId: 'm1004', date: iso(addDays(now, -2)), kind: 'PT', notes: 'Deadlift 100 kg × 5 clean. Bump 2.5 kg next week.' },
      { id: 's3', trainerId: 't-kiran', memberId: 'm1009', date: iso(addDays(now, -1)), kind: 'Assessment', notes: 'Monthly scan: −1.4 kg, waist −2 cm.' },
    ],
    challenges: [
      { id: 'ch7', days: 7, title: '7-day hydration', metric: '10 glasses a day', joinedOn: iso(addDays(now, -4)), doneDays: 3 },
      { id: 'ch30', days: 30, title: '30-day 10k steps', metric: '10,000 steps daily', joinedOn: iso(addDays(now, -18)), doneDays: 15 },
      { id: 'ch90', days: 90, title: '90-day transformation', metric: 'Train 4× a week, log meals', doneDays: 0 },
    ],
    checkins: Array.from({ length: 30 }, (_, n) => iso(addDays(now, -n))).filter((_, n) => n !== 0 && n !== 13 && n !== 21),
  }
}
