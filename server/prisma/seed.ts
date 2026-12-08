/**
 * Seeds reference data (branches, plans, foods, exercises, programmes, class timetable, challenges, badges, coupons)
 * and a demo studio (owner, admin, front desk, six trainers, ~40 members with memberships, visits, workouts, meals).
 * Reference content comes from prisma/data/*.json, copied from the web prototype by `npm run sync:data`.
 * Safe to re-run: reference data is upserted; demo data is created only once.
 * SEED_DEMO=false skips the demo studio.
 */
import { PrismaClient, type Diet, type Goal, type MealSlot } from '@prisma/client'
import { readFileSync } from 'fs'
import { join } from 'path'
import { CHALLENGE_TEMPLATES } from '../src/community/engagement.controller'

const prisma = new PrismaClient()
const data = <T>(f: string): T => JSON.parse(readFileSync(join(__dirname, 'data', f), 'utf8'))
const DAY = 86_400_000
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
const day = (offset: number) => new Date(new Date(`${istToday()}T00:00:00.000Z`).getTime() + offset * DAY)
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

const BRANCHES = [
  { id: 'hbl-vid', code: 'HBL', name: 'Vidyanagar', city: 'Hubballi', address: '2nd floor, Vidyanagar Main Rd, Hubballi 580021', gstin: '29AAJFF4821K1Z4', phone: '+918362000001', model: 'COMPANY' as const, royaltyPct: 0, priceFactor: 1, partnerName: null },
  { id: 'hbl-gok', code: 'HBG', name: 'Gokul Road', city: 'Hubballi', address: 'Gokul Rd, near Akshay Park, Hubballi 580030', gstin: '29AAJFF4821K1Z4', phone: '+918362000002', model: 'COMPANY' as const, royaltyPct: 0, priceFactor: 0.95, partnerName: null },
  { id: 'dwd-sap', code: 'DWD', name: 'Saptapur', city: 'Dharwad', address: 'Saptapur Main Rd, Dharwad 580001', gstin: '29ABCFS7712M1ZO', phone: '+918362000003', model: 'FRANCHISE' as const, royaltyPct: 8, priceFactor: 0.9, partnerName: 'Praveen Hubli' },
]
/** Phase 5: one manager per branch, front desk and housekeeping, and pay terms for every staff user (₹ → paise). */
const MANAGERS = [
  { phone: '+919845000031', name: 'Raghavendra Joshi', code: 'HBL' },
  { phone: '+919845000032', name: 'Shilpa Desai', code: 'HBG' },
  { phone: '+919845000033', name: 'Fatima Nadaf', code: 'DWD' },
]
const TRAINER_PHONES: Record<string, string> = { 't-kiran': '+919845000002', 't-pooja': '+919845000012', 't-imran': '+919845000013', 't-deepa': '+919845000014', 't-santosh': '+919845000015', 't-ananya': '+919845000016' }
const BADGES = [
  { code: 'first-workout', name: 'First rep', description: 'Logged your first workout', icon: 'dumbbell' },
  { code: 'workouts-10', name: 'Ten down', description: '10 workouts logged', icon: 'flame' },
  { code: 'workouts-50', name: 'Half century', description: '50 workouts logged', icon: 'trophy' },
  { code: 'first-pr', name: 'New PR', description: 'Set a personal record', icon: 'trending-up' },
  { code: 'checkins-30', name: 'Regular', description: '30 check-ins at the studio', icon: 'calendar-check' },
  { code: 'streak-7', name: 'Week streak', description: 'Trained or checked in 7 days in a row', icon: 'zap' },
  { code: 'challenge-done', name: 'Finisher', description: 'Completed a challenge', icon: 'medal' },
  { code: 'referral', name: 'Squad builder', description: 'Referred a friend who joined', icon: 'users' },
]

type WebFood = { id: string; name: string; serving: string; kcal: number; p: number; c: number; f: number; diet: string; cat: string }
type WebEx = { id: string; name: string; muscle: string; equipment: string; level: number; cues: string[]; mistake: string }
type WebProg = { id: string; name: string; level: string; goals: string[]; weeks: number; perWeek: number; blurb: string; days: unknown[] }
type WebPlan = { id: string; name: string; months: number; price: number; kind: 'membership' | 'pt'; sessions?: number; perks: string[] }
type WebTrainer = { id: string; name: string; speciality: string; branchId: string; rating: number; years: number }
type WebClass = { id: string; type: string; title: string; trainerId: string; weekday: number; time: string; minutes: number; capacity: number; room: string }
type WebChallenge = { id: string; days: number; title: string; metric: string }

async function reference() {
  for (const b of BRANCHES) {
    const existing = await prisma.branch.findUnique({ where: { code: b.code } })
    const { id: _webId, ...row } = b
    if (existing) await prisma.branch.update({ where: { code: b.code }, data: { name: b.name, city: b.city, address: b.address, gstin: b.gstin, phone: b.phone, model: b.model, royaltyPct: b.royaltyPct, priceFactor: b.priceFactor, partnerName: b.partnerName } })
    else await prisma.branch.create({ data: row })
  }
  for (const f of data<WebFood[]>('foods.json')) {
    const row = { name: f.name, serving: f.serving, kcal: f.kcal, protein: f.p, carbs: f.c, fat: f.f, diet: f.diet.toUpperCase() as Diet, category: f.cat }
    await prisma.food.upsert({ where: { id: f.id }, create: { id: f.id, ...row }, update: row })
  }
  for (const e of data<WebEx[]>('exercises.json')) {
    const row = { name: e.name, muscle: e.muscle, equipment: e.equipment, level: e.level, cues: e.cues, mistake: e.mistake }
    await prisma.exercise.upsert({ where: { id: e.id }, create: { id: e.id, ...row }, update: row })
  }
  for (const p of data<WebProg[]>('programmes.json')) {
    const row = { name: p.name, level: p.level, goals: p.goals.map((g) => g.toUpperCase() as Goal), weeks: p.weeks, perWeek: p.perWeek, blurb: p.blurb, days: p.days as object[] }
    await prisma.programme.upsert({ where: { id: p.id }, create: { id: p.id, ...row }, update: row })
  }
  for (const p of data<WebPlan[]>('plans.json')) {
    const row = { code: p.id.toUpperCase(), name: p.name, kind: p.kind === 'pt' ? ('PT' as const) : ('MEMBERSHIP' as const), months: p.months, sessions: p.sessions ?? null, pricePaise: p.price * 100, perks: p.perks, freezeDays: { m3: 7, m6: 15, m12: 30 }[p.id] ?? 0 }
    const existing = await prisma.plan.findFirst({ where: { branchId: null, code: row.code } })
    if (existing) await prisma.plan.update({ where: { id: existing.id }, data: row })
    else await prisma.plan.create({ data: { id: p.id, ...row } })
  }
  for (const b of BADGES) await prisma.badge.upsert({ where: { code: b.code }, create: b, update: b })
  for (const c of data<WebChallenge[]>('challenges.json')) {
    const row = { title: c.title, days: c.days, metric: c.metric, startsOn: day(-7) }
    await prisma.challenge.upsert({ where: { code: c.id }, create: { code: c.id, ...row }, update: { title: c.title, days: c.days, metric: c.metric } })
  }
  for (const c of [
    { code: 'WELCOME10', kind: 'PERCENT' as const, value: 10, planCodes: ['M3', 'M6', 'M12'] },
    { code: 'HUBLI500', kind: 'FLAT' as const, value: 50000, planCodes: ['M6', 'M12'], maxUses: 100 },
  ]) await prisma.coupon.upsert({ where: { code: c.code }, create: c, update: {} })
}

async function staff() {
  const branchId = (code: string) => prisma.branch.findUniqueOrThrow({ where: { code } }).then((b) => b.id)
  const hbl = await branchId('HBL')
  const users = [
    { phone: '+919845000001', name: 'Studio Owner', role: 'OWNER' as const, branchId: hbl },
    { phone: '+919845000003', name: 'Meera Joshi', role: 'ADMIN' as const, branchId: hbl, extraBranchIds: [await branchId('HBG')] },
    { phone: '+919845000020', name: 'Front Desk Vidyanagar', role: 'FRONT_DESK' as const, branchId: hbl },
  ]
  for (const u of users) await prisma.user.upsert({ where: { phone: u.phone }, create: u, update: { role: u.role, branchId: u.branchId } })
  const trainerIdOf = async (webId: string) => (await prisma.trainerProfile.findFirst({ where: { user: { phone: TRAINER_PHONES[webId] } } }))?.id ?? null
  const byWebBranch: Record<string, string> = {}
  for (const b of BRANCHES) byWebBranch[b.id] = await branchId(b.code)
  for (const t of data<WebTrainer[]>('trainers.json')) {
    const user = await prisma.user.upsert({ where: { phone: TRAINER_PHONES[t.id] }, create: { phone: TRAINER_PHONES[t.id], name: t.name, role: 'TRAINER', branchId: byWebBranch[t.branchId] }, update: { name: t.name, role: 'TRAINER' } })
    const existing = await prisma.trainerProfile.findUnique({ where: { userId: user.id } })
    const row = { branchId: byWebBranch[t.branchId], speciality: t.speciality, years: t.years, rating: t.rating }
    if (existing) await prisma.trainerProfile.update({ where: { id: existing.id }, data: row })
    else await prisma.trainerProfile.create({ data: { id: t.id, userId: user.id, ...row } })
  }
  // Phase 5: branch managers + pay terms for every staff user
  for (const m of MANAGERS) {
    await prisma.user.upsert({ where: { phone: m.phone }, create: { phone: m.phone, name: m.name, role: 'MANAGER', branchId: await branchId(m.code) }, update: { role: 'MANAGER', branchId: await branchId(m.code) } })
  }
  const PAY: Record<string, [string, number, number, number]> = { MANAGER: ['Branch manager', 30000, 12000, 0], ADMIN: ['Operations admin', 32000, 12000, 0], FRONT_DESK: ['Front desk', 13000, 3000, 0], TRAINER: ['Trainer', 20000, 6000, 300] }
  const staffUsers = await prisma.user.findMany({ where: { role: { in: ['MANAGER', 'ADMIN', 'FRONT_DESK', 'TRAINER'] } } })
  for (const u of staffUsers) {
    const [designation, basic, allow, pt] = PAY[u.role]
    const data = { branchId: u.branchId, designation, basicPaise: basic * 100, allowancesPaise: allow * 100, ptRatePaise: pt * 100, pfEnrolled: true, active: true }
    await prisma.staffContract.upsert({ where: { userId: u.id }, create: { userId: u.id, startsOn: day(-400), ...data }, update: data })
  }
  // trainer-approved plan library (shared with every branch)
  const DIET: Record<string, 'VEGAN' | 'VEG' | 'EGG' | 'NONVEG'> = { vegan: 'VEGAN', veg: 'VEG', egg: 'EGG', nonveg: 'NONVEG' }
  type WebTemplate = { id: string; kind: string; title: string; summary: string; goals: string[]; level: string; diet?: string; kcal?: number; daysPerWeek?: number; content: string; tags: string[]; authorId: string; uses: number }
  for (const t of data<WebTemplate[]>('library.json')) {
    const row = {
      kind: t.kind, title: t.title, summary: t.summary, goals: t.goals.map((g) => g.toUpperCase()) as never, level: t.level, diet: t.diet ? DIET[t.diet] : null,
      kcal: t.kcal ?? null, daysPerWeek: t.daysPerWeek ?? null, content: t.content, tags: t.tags, branchId: null, authorId: await trainerIdOf(t.authorId),
    }
    await prisma.planTemplate.upsert({ where: { id: t.id }, create: { id: t.id, ...row, uses: t.uses }, update: row })
  }
  // weekly timetable → templates (all at Vidyanagar, as in the prototype; Gokul Road gets the Zumba/HIIT trainers' slots too)
  const trainerId = async (webId: string) => (await prisma.trainerProfile.findFirstOrThrow({ where: { user: { phone: TRAINER_PHONES[webId] } } })).id
  for (const c of data<WebClass[]>('timetable.json')) {
    const row = { branchId: hbl, trainerId: await trainerId(c.trainerId), type: c.type, title: c.title, room: c.room, weekday: c.weekday, time: c.time, minutes: c.minutes, capacity: c.capacity }
    await prisma.classTemplate.upsert({ where: { id: c.id }, create: { id: c.id, ...row }, update: row })
  }
}

async function generateSessions(days = 14) {
  const templates = await prisma.classTemplate.findMany({ where: { active: true } })
  let n = 0
  for (let i = -7; i < days; i++) {
    const d = day(i)
    const iso = d.toISOString().slice(0, 10)
    const weekday = (d.getUTCDay() + 6) % 7
    for (const t of templates.filter((x) => x.weekday === weekday)) {
      const startsAt = new Date(`${iso}T${t.time}:00+05:30`)
      if (await prisma.classSession.findFirst({ where: { templateId: t.id, startsAt } })) continue
      await prisma.classSession.create({ data: { branchId: t.branchId, trainerId: t.trainerId, type: t.type, title: t.title, room: t.room, startsAt, minutes: t.minutes, capacity: t.capacity, templateId: t.id } })
      n++
    }
  }
  return n
}

const FIRST_M = ['Vinay', 'Manjunath', 'Basavaraj', 'Prakash', 'Sachin', 'Abhishek', 'Naveen', 'Siddharth', 'Arjun', 'Mahesh', 'Irfan', 'Karthik']
const FIRST_F = ['Sneha', 'Akshata', 'Kavya', 'Shruti', 'Priya', 'Ankita', 'Bhagya', 'Divya', 'Meghana', 'Sahana', 'Ayesha']
const LAST = ['Hiremath', 'Patil', 'Kulkarni', 'Joshi', 'Desai', 'Angadi', 'Bellad', 'Hosamani', 'Shettar', 'Naik', 'Pujar', 'Torvi']
const GOALS: Goal[] = ['FAT_LOSS', 'WEIGHT_GAIN', 'STRENGTH', 'BODYBUILDING', 'TRANSFORMATION', 'GENERAL']

async function capture(memberId: string, branchId: string, planCode: string, when: Date, seq: number, branchCode: string) {
  const plan = await prisma.plan.findFirstOrThrow({ where: { code: planCode, branchId: null } })
  const taxable = Math.round(plan.pricePaise / 1.18)
  const tax = plan.pricePaise - taxable
  const ist = new Date(when.getTime() + 5.5 * 3600_000)
  const fy = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1
  return prisma.payment.create({
    data: {
      branchId, memberId, planId: plan.id, amountPaise: plan.pricePaise, listPricePaise: plan.pricePaise, taxablePaise: taxable, cgstPaise: Math.floor(tax / 2), sgstPaise: tax - Math.floor(tax / 2),
      status: 'CAPTURED', razorpayOrderId: `order_seed_${memberId.slice(-6)}_${seq}`, razorpayPaymentId: `pay_seed_${memberId.slice(-6)}_${seq}`, method: seq % 3 ? 'upi' : 'card',
      capturedAt: when, createdAt: when, invoiceNo: `FCX/${branchCode}/${String(fy).slice(2)}-${String(fy + 1).slice(2)}/S${String(seq).padStart(4, '0')}`,
    },
  })
}

async function demo() {
  if (await prisma.user.findUnique({ where: { phone: '+919845012345' } })) return console.log('demo studio already seeded')
  const r = rng(77)
  const branches = await prisma.branch.findMany()
  const trainers = await prisma.trainerProfile.findMany()
  const plans = await prisma.plan.findMany({ where: { kind: 'MEMBERSHIP', branchId: null } })
  let seq = 1

  // Rahul — the web demo member
  const hbl = branches.find((b) => b.code === 'HBL')!
  const rahulUser = await prisma.user.create({ data: { phone: '+919845012345', email: 'rahul.demo@fitcognix.in', name: 'Rahul Hiremath', branchId: hbl.id } })
  const rahul = await prisma.memberProfile.create({
    data: {
      userId: rahulUser.id, branchId: hbl.id, memberCode: 'HBL-10001', gender: 'male', dob: new Date('1996-03-14'), heightCm: 176, goal: 'FAT_LOSS', level: 'intermediate', diet: 'NONVEG',
      targetKcal: 2150, targetProtein: 150, parq: {}, trainerId: trainers.find((t) => t.id === 't-kiran')?.id ?? trainers[0].id, programmeId: 'shred-4', referralCode: 'FCXRAHUL1', onboardedAt: day(-74), waterGoal: 10,
    },
  })
  await prisma.consentRecord.createMany({ data: (['TERMS', 'PRIVACY', 'HEALTH_DATA', 'PARQ', 'PHOTOS', 'WHATSAPP'] as const).map((kind) => ({ userId: rahulUser.id, kind, granted: true, createdAt: day(-74) })) })
  await prisma.healthQuestionnaire.create({ data: { memberId: rahul.id, answers: {}, doctorFlag: false, createdAt: day(-74) } })
  const pay = await capture(rahul.id, hbl.id, 'M3', day(-74), seq++, hbl.code)
  await prisma.membership.create({ data: { branchId: hbl.id, memberId: rahul.id, planId: pay.planId!, startsOn: day(-74), endsOn: day(16), status: 'ACTIVE', ptLeft: 4 } })
  for (let w = 0; w <= 10; w++) {
    const kg = Math.round((86.4 - w * 0.52 + (r() - 0.5) * 0.4) * 10) / 10
    const waist = Math.round((98 - w * 0.6) * 10) / 10
    const bf = 495 / (1.0324 - 0.19077 * Math.log10(waist - 39) + 0.15456 * Math.log10(176)) - 450
    await prisma.bodyMetric.create({ data: { memberId: rahul.id, date: day(-70 + w * 7), weightKg: kg, waistCm: waist, neckCm: 39, bmi: Math.round((kg / 1.76 ** 2) * 10) / 10, bodyFatPct: Math.round(bf * 10) / 10 } })
  }
  const prog = await prisma.programme.findUniqueOrThrow({ where: { id: 'shred-4' } })
  const days = prog.days as { name: string; items: { ex: string; sets: number; reps: string }[] }[]
  let k = 0
  for (let ago = 70; ago >= 1; ago--) {
    const d = day(-ago)
    if (![0, 1, 3, 4].includes((d.getUTCDay() + 6) % 7) || r() < 0.12) continue
    const pd = days[k++ % days.length]
    const week = Math.floor((70 - ago) / 7)
    await prisma.workoutLog.create({
      data: {
        memberId: rahul.id, branchId: hbl.id, date: d, programmeId: prog.id, dayName: pd.name, minutes: Math.round(48 + r() * 22),
        entries: pd.items.map((it) => ({ ex: it.ex, sets: Array.from({ length: it.sets }, () => ({ reps: parseInt(it.reps) || 10, kg: Math.round((30 + week * 1.2) * 2) / 2 })) })),
      },
    })
    await prisma.attendance.create({ data: { branchId: hbl.id, memberId: rahul.id, checkedIn: new Date(d.getTime() + (13 + r() * 3) * 3600_000) } })
  }
  const meals: [MealSlot, string, number][] = [['BREAKFAST', 'idli', 1.5], ['BREAKFAST', 'sambar', 1], ['LUNCH', 'jowar-roti-jolada-rotti', 2], ['LUNCH', 'chicken-curry', 1], ['SNACK', 'whey-protein', 1], ['DINNER', 'chapati-phulka', 2], ['DINNER', 'dal-tadka', 1]]
  for (let ago = 6; ago >= 0; ago--) for (const [slot, foodId, qty] of meals.slice(0, ago === 0 ? 4 : 7)) await prisma.mealLog.create({ data: { memberId: rahul.id, date: day(-ago), slot, foodId, qty } })
  for (let ago = 6; ago >= 0; ago--) await prisma.waterLog.create({ data: { memberId: rahul.id, date: day(-ago), glasses: ago === 0 ? 4 : 7 + Math.floor(r() * 4) } })
  await prisma.aiPlan.create({ data: { memberId: rahul.id, kind: 'diet', title: '7-day meal plan · high protein', content: '> Draft written by AI — Reviewed by trainer: pending.\n\n**Monday** — Pesarattu + chutney; jowar roti, chicken sukka, kosambari; whey + guava; brown rice, fish curry, salad.', provider: 'pollinations', model: 'openai-fast' } })

  // the rest of the studio
  for (let n = 0; n < 40; n++) {
    const female = r() < 0.42
    const name = `${(female ? FIRST_F : FIRST_M)[Math.floor(r() * (female ? FIRST_F.length : FIRST_M.length))]} ${LAST[Math.floor(r() * LAST.length)]}`
    const b = branches[r() < 0.55 ? 0 : r() < 0.6 ? 1 : 2] ?? hbl
    const branchTrainers = trainers.filter((t) => t.branchId === b.id)
    const user = await prisma.user.create({ data: { phone: `+9199000${String(10000 + n).padStart(5, '0')}`, name, branchId: b.id } })
    const joined = -Math.floor(20 + r() * 300)
    const m = await prisma.memberProfile.create({
      data: {
        userId: user.id, branchId: b.id, memberCode: `${b.code}-${10002 + n}`, gender: female ? 'female' : 'male', dob: new Date(Date.UTC(1975 + Math.floor(r() * 30), Math.floor(r() * 12), 1 + Math.floor(r() * 27))),
        heightCm: female ? 156 + Math.round(r() * 14) : 166 + Math.round(r() * 16), goal: GOALS[Math.floor(r() * GOALS.length)], diet: (['VEG', 'NONVEG', 'EGG', 'VEG'] as Diet[])[Math.floor(r() * 4)],
        trainerId: (branchTrainers[0] ?? trainers[0]).id, targetKcal: female ? 1700 : 2200, targetProtein: female ? 90 : 130, onboardedAt: day(joined), doctorFlag: r() < 0.08, referralCode: `FCXD${n}${Math.floor(r() * 1e4)}`,
      },
    })
    const plan = plans[Math.floor(r() * plans.length)]
    const end = Math.floor(-25 + r() * plan.months * 30)
    const p = await capture(m.id, b.id, plan.code, day(end - plan.months * 30), seq++, b.code)
    await prisma.membership.create({ data: { branchId: b.id, memberId: m.id, planId: p.planId!, startsOn: day(end - plan.months * 30), endsOn: day(end), status: end < 0 ? 'EXPIRED' : 'ACTIVE' } })
    const inactive = r() < 0.2
    const visits = inactive ? Math.floor(r() * 2) : 4 + Math.floor(r() * 14)
    for (let v = 0; v < visits; v++) {
      const ago = inactive ? 16 + Math.floor(r() * 20) : Math.floor(r() * 30)
      await prisma.attendance.create({ data: { branchId: b.id, memberId: m.id, checkedIn: new Date(day(-ago).getTime() + (0.5 + r() * 15) * 3600_000) } })
    }
  }
  for (let mth = 0; mth < 6; mth++) {
    const month = new Date(Date.UTC(day(0).getUTCFullYear(), day(0).getUTCMonth() - mth, 1))
    for (const b of branches) {
      await prisma.expense.createMany({
        data: [
          { branchId: b.id, month, category: 'Rent', amountPaise: (b.code === 'HBL' ? 35000 : 22000) * 100 },
          { branchId: b.id, month, category: 'Salaries', amountPaise: (b.code === 'HBL' ? 60000 : 38000) * 100 },
          { branchId: b.id, month, category: 'Electricity', amountPaise: Math.round(6000 + r() * 3000) * 100 },
        ],
      })
    }
  }
  // book some upcoming classes so the timetable shows occupancy
  const upcoming = await prisma.classSession.findMany({ where: { startsAt: { gte: new Date() } }, take: 30 })
  const members = await prisma.memberProfile.findMany({ select: { id: true }, take: 40 })
  for (const s of upcoming) {
    const seats = Math.min(s.capacity, Math.floor(r() * s.capacity * 0.9))
    for (let i = 0; i < seats && i < members.length; i++) await prisma.booking.create({ data: { sessionId: s.id, memberId: members[(i * 7 + s.capacity) % members.length].id } }).catch(() => undefined)
  }
  console.log('Seeded demo studio: Rahul (+919845012345) and 40 members')
}

/** Phase 5 demo: last month's staff attendance, monthly expenses, a franchise in onboarding and a pending transfer. Created once. */
async function phase5Demo() {
  if (await prisma.franchiseApplication.count()) return
  const r = rng(55)
  const staffUsers = await prisma.user.findMany({ where: { contract: { isNot: null } }, select: { id: true, branchId: true } })
  const today = new Date(`${istToday()}T00:00:00.000Z`)
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))
  for (let d = new Date(first); d < today; d = new Date(d.getTime() + DAY)) {
    const sunday = d.getUTCDay() === 0
    await prisma.staffAttendance.createMany({ data: staffUsers.map((u) => { const x = r(); return { userId: u.id, branchId: u.branchId, date: d, status: sunday ? 'WEEK_OFF' as const : x < 0.05 ? 'ABSENT' as const : x < 0.09 ? 'LEAVE' as const : x < 0.12 ? 'HALF_DAY' as const : 'PRESENT' as const } }), skipDuplicates: true })
  }
  const COSTS: Record<string, [string, number][]> = {
    HBL: [['Rent', 185000], ['Electricity & water', 52000], ['Equipment servicing', 21000], ['Marketing', 24000]],
    HBG: [['Rent', 82000], ['Electricity & water', 24000], ['Equipment servicing', 9000], ['Marketing', 14000]],
    DWD: [['Rent', 32000], ['Electricity & water', 11000], ['Equipment servicing', 4000], ['Marketing', 6000]],
  }
  for (const b of await prisma.branch.findMany()) {
    for (const [category, rupees] of COSTS[b.code] ?? []) {
      for (const k of [1, 2, 3]) await prisma.expense.create({ data: { branchId: b.id, month: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - k, 1)), category, amountPaise: rupees * 100 } })
    }
  }
  await prisma.franchiseApplication.create({ data: { code: 'BGM', name: 'Tilakwadi', city: 'Belagavi', address: 'Congress Rd, Tilakwadi, Belagavi 590006', partnerName: 'Sanjana Kulkarni', partnerPhone: '+919886122410', gstin: '29AAHFK3390Q1ZJ', royaltyPct: 8, steps: { loi: istToday(), kyc: istToday(), gstin: istToday(), agreement: istToday(), fitout: istToday() } } })
  const dwd = await prisma.branch.findUniqueOrThrow({ where: { code: 'DWD' } })
  const mover = await prisma.memberProfile.findFirst({ where: { branchId: { not: dwd.id }, memberships: { some: { status: 'ACTIVE', endsOn: { gt: new Date(Date.now() + 20 * DAY) } } } } })
  if (mover) await prisma.memberTransfer.create({ data: { memberId: mover.id, fromBranchId: mover.branchId, toBranchId: dwd.id, reason: 'Moved to Dharwad for work', daysLeft: 30, daysCarried: 33, feePaise: 50000 } })
  console.log('Seeded Phase 5: staff attendance, expenses, franchise application, a pending transfer')
}

/** Phase 6 demo: dietitian, challenge templates, group activities, a success story, a message thread and broadcast history. Created once. */
async function phase6Demo() {
  if (await prisma.groupEvent.count()) return
  const branchId = (code: string) => prisma.branch.findUniqueOrThrow({ where: { code } }).then((b) => b.id)
  const hbl = await branchId('HBL')
  const dwd = await branchId('DWD')
  const shweta = await prisma.user.upsert({ where: { phone: '+919845000040' }, create: { phone: '+919845000040', name: 'Shweta Desai', role: 'DIETITIAN', branchId: hbl }, update: { role: 'DIETITIAN' } })
  const rahul = await prisma.memberProfile.findFirst({ where: { user: { phone: '+919845012345' } }, include: { trainer: true } })
  const members = await prisma.memberProfile.findMany({ where: { branchId: hbl }, take: 12, orderBy: { memberCode: 'asc' } })
  await prisma.memberProfile.updateMany({ where: { id: { in: members.map((m) => m.id) } }, data: { dietitianId: shweta.id } })
  for (const t of CHALLENGE_TEMPLATES) {
    await prisma.challenge.upsert({ where: { code: t.id }, create: { code: t.id, template: t.id, title: t.title, days: t.days, metric: t.metric, startsOn: day(-7) }, update: { template: t.id } })
  }
  const at = (days: number, h: number, m = 0) => { const d = new Date(Date.now() + days * DAY); d.setUTCHours(h - 5, m - 30, 0, 0); return d }
  const host = rahul?.trainer?.userId ?? shweta.id
  const events = [
    { kind: 'run', title: 'Sunday run club · 5 / 10 km', startsAt: at(4, 6), place: 'Unkal Lake, Hubballi (main gate)', mapQuery: 'Unkal Lake Hubballi', branchId: hbl, capacity: 40, level: 'All paces', notes: 'Two groups: 5 km easy and 10 km steady.' },
    { kind: 'yoga', title: 'Sunrise yoga by the lake', startsAt: at(3, 6, 30), place: 'Unkal Lake garden, Hubballi', mapQuery: 'Unkal Lake garden Hubballi', branchId: hbl, capacity: 25, level: 'Beginner friendly', notes: 'Bring a mat and a towel.' },
    { kind: 'trek', title: 'Kalghatgi forest trek', startsAt: at(11, 5, 30), place: 'Kalghatgi (bus from FitCognix Vidyanagar)', mapQuery: 'Kalghatgi Karnataka', branchId: hbl, capacity: 20, level: 'Moderate · 9 km', notes: 'Shared bus leaves the studio at 5:30.' },
    { kind: 'cycle', title: 'Dharwad university loop ride', startsAt: at(10, 6, 15), place: 'Karnatak University gate, Dharwad', mapQuery: 'Karnatak University Dharwad', branchId: dwd, capacity: 18, level: '20 km · easy', notes: 'Helmets compulsory.' },
  ]
  for (const e of events) {
    const row = await prisma.groupEvent.create({ data: { ...e, hostId: host } })
    const going = members.slice(0, Math.min(members.length, Math.floor(e.capacity / 3)))
    await prisma.eventRsvp.createMany({ data: going.map((m) => ({ eventId: row.id, memberId: m.id, status: 'GOING' as const })), skipDuplicates: true })
  }
  if (members[1]) {
    await prisma.successStory.create({ data: { memberId: members[1].id, branchId: hbl, displayName: 'Akshata B.', goal: 'FAT_LOSS', weeks: 16, beforeKg: 74, afterKg: 63.5, quote: 'I stopped crash dieting. Jolada rotti, dal and three strength days a week — that’s it.', consentQuote: true, consentPhotos: false, consentAt: new Date(), status: 'APPROVED', reviewedAt: new Date() } })
  }
  if (rahul?.trainer) {
    const th = await prisma.messageThread.create({ data: { memberId: rahul.id, staffUserId: rahul.trainer.userId, memberUnread: 1 } })
    await prisma.message.createMany({ data: [
      { threadId: th.id, fromMember: true, senderUserId: rahul.userId, body: 'Left knee felt a bit off on the last set of squats yesterday. Not pain, just a pinch.', readAt: new Date() },
      { threadId: th.id, fromMember: false, senderUserId: rahul.trainer.userId, body: 'Keep squats at RPE 7 this week and add box squats to depth. If it turns into pain, stop and we’ll check it on Thursday.' },
    ] })
    await prisma.memberProfile.update({ where: { id: rahul.id }, data: { dietitianId: shweta.id } })
  }
  const owner = await prisma.user.findUniqueOrThrow({ where: { phone: '+919845000001' } })
  await prisma.broadcast.create({ data: { branchId: null, segment: 'all', channels: ['PUSH', 'WHATSAPP', 'IN_APP'], title: 'Diwali timings', body: 'Open 6–10 am only on Diwali day.', status: 'SENT', sentAt: new Date(Date.now() - 30 * DAY), audience: 40, delivered: { PUSH: 31, WHATSAPP: 33, IN_APP: 40, skipped: 0 }, createdById: owner.id } })
  console.log('Seeded Phase 6: dietitian Shweta (+919845000040), challenge templates, group activities, a story, a message thread, broadcast history')
}

async function main() {
  await reference()
  await staff()
  const n = await generateSessions(14)
  console.log(`Reference data ready; ${n} class sessions generated`)
  if (process.env.SEED_DEMO !== 'false') {
    await demo()
    await phase5Demo()
    await phase6Demo()
  }
  console.log('Logins (OTP, dev code echoed when OTP_DEV_ECHO=true): owner +919845000001 · admin +919845000003 · managers +919845000031/32/33 · front desk +919845000020 · trainer Kiran +919845000002 · dietitian +919845000040 · member Rahul +919845012345')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
