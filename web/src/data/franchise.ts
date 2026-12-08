import type { AttendanceMark, BranchFact, BranchModel, OnboardingStep, StaffRole, TransferStatus } from '../lib/branchOps'
import { branchPnl, payslip, transferQuote } from '../lib/branchOps'
import type { Branch, Coupon, Referral, RosterMember, State } from '../lib/types'
import { addDays, iso, rng } from '../lib/util'
import { BRANCHES, PLAN_BY_ID, TRAINERS } from './seed'

/* ───────────── Types ───────────── */

export interface BranchProfile {
  id: string
  name: string
  city: string
  model: BranchModel
  royaltyPct: number
  status: 'live' | 'onboarding'
  openedOn: string
  partner?: string
  gstin: string
  sqft: number
  /** Monthly list price multiplier vs the Vidyanagar flagship (used for transfer quotes) */
  priceFactor: number
  /** Fixed monthly costs, ₹ */
  costs: Record<string, number>
  /** Renewal rate over the last 90 days, % (from the analytics warehouse) */
  renewalPct: number
}

export interface StaffMember {
  id: string
  name: string
  role: StaffRole
  branchId: string
  phone: string
  basic: number
  allowances: number
  ptRate: number
  pf: boolean
  joined: string
  /** PT sessions delivered last month (commission) */
  ptLastMonth: number
}

export interface PayrollRun { branchId: string; month: string; status: 'draft' | 'approved' | 'paid'; approvedOn?: string; paidOn?: string }

export interface Transfer {
  id: string
  memberId: string
  memberName: string
  from: string
  to: string
  requestedOn: string
  requestedBy: string
  reason: string
  status: TransferStatus
  daysLeft: number
  daysCarried: number
  topUp: number
  fee: number
  keepAllDays: boolean
  decidedBy?: string
  decidedOn?: string
}

export interface FranchiseApplication {
  id: string
  name: string
  city: string
  partner: string
  phone: string
  gstin: string
  model: BranchModel
  royaltyPct: number
  createdOn: string
  steps: Partial<Record<OnboardingStep, boolean>>
  liveBranchId?: string
}

export interface FranchiseState {
  profiles: BranchProfile[]
  staff: StaffMember[]
  /** staffId → date → mark */
  attendance: Record<string, Record<string, AttendanceMark>>
  payroll: PayrollRun[]
  transfers: Transfer[]
  applications: FranchiseApplication[]
}

/** The demo branch manager (role "manager") runs Gokul Road. */
export const DEMO_MANAGER = { name: 'Shilpa Desai', branchId: 'hbl-gok' }

/* ───────────── Seed ───────────── */

const PROFILES: BranchProfile[] = [
  { id: 'hbl-vid', name: 'Vidyanagar', city: 'Hubballi', model: 'company', royaltyPct: 0, status: 'live', openedOn: '2019-06-14', gstin: '29AAJFF4821K1Z4', sqft: 9200, priceFactor: 1,
    costs: { Rent: 185000, 'Electricity & water': 52000, 'Equipment servicing': 21000, Marketing: 24000, 'Housekeeping supplies': 9000, 'Software & payments': 7500 }, renewalPct: 68 },
  { id: 'hbl-gok', name: 'Gokul Road', city: 'Hubballi', model: 'company', royaltyPct: 0, status: 'live', openedOn: '2022-01-10', gstin: '29AAJFF4821K1Z4', sqft: 6400, priceFactor: 0.95,
    costs: { Rent: 82000, 'Electricity & water': 24000, 'Equipment servicing': 9000, Marketing: 14000, 'Housekeeping supplies': 5000, 'Software & payments': 4200 }, renewalPct: 61 },
  { id: 'dwd-sap', name: 'Saptapur', city: 'Dharwad', model: 'franchise', royaltyPct: 8, status: 'live', openedOn: '2024-08-02', partner: 'Praveen Hubli', gstin: '29ABCFS7712M1ZO', sqft: 4800, priceFactor: 0.9,
    costs: { Rent: 32000, 'Electricity & water': 11000, 'Equipment servicing': 4000, Marketing: 6000, 'Housekeeping supplies': 2600, 'Software & payments': 2400 }, renewalPct: 72 },
]

const S = (id: string, name: string, role: StaffRole, branchId: string, basic: number, allowances: number, ptRate: number, joined: string, ptLastMonth = 0): StaffMember => ({
  id, name, role, branchId, phone: `+91 9${String(Math.abs(hash(id)) % 1e9).padStart(9, '4')}`, basic, allowances, ptRate, pf: true, joined, ptLastMonth,
})
function hash(s: string) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h }

const STAFF: StaffMember[] = [
  S('st-raghu', 'Raghavendra Joshi', 'manager', 'hbl-vid', 34000, 14000, 0, '2019-05-20'),
  ...TRAINERS.map((t) => S(`st-${t.id}`, t.name, 'trainer', t.branchId, 16000 + t.years * 900, 6000, 300, `${2026 - t.years}-04-01`, t.id === 't-kiran' ? 38 : t.id === 't-ananya' ? 26 : Math.round(8 + t.years * 1.4))),
  S('st-vikram', 'Vikram Kattimani', 'trainer', 'dwd-sap', 17500, 5000, 250, '2024-07-15', 14),
  S('st-nisha', 'Nisha Bellad', 'front_desk', 'hbl-vid', 14000, 3500, 0, '2021-02-01'),
  S('st-arif', 'Arif Sanadi', 'front_desk', 'hbl-vid', 13000, 3000, 0, '2023-09-11'),
  S('st-gangamma', 'Gangamma Talawar', 'housekeeping', 'hbl-vid', 11000, 1500, 0, '2019-07-01'),
  S('st-shilpa', DEMO_MANAGER.name, 'manager', 'hbl-gok', 30000, 12000, 0, '2021-12-01'),
  S('st-mohan', 'Mohan Hugar', 'front_desk', 'hbl-gok', 13000, 3000, 0, '2022-01-05'),
  S('st-renuka', 'Renuka Madar', 'housekeeping', 'hbl-gok', 10500, 1500, 0, '2022-01-05'),
  S('st-fatima', 'Fatima Nadaf', 'manager', 'dwd-sap', 26000, 9000, 0, '2024-07-01'),
  S('st-sunil', 'Sunil Kalaghatagi', 'front_desk', 'dwd-sap', 12500, 2500, 0, '2024-07-20'),
]

/** Calendar days of a month as ISO dates (month = YYYY-MM), cut at `until` when given. */
export function monthDays(month: string, until?: string) {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(y, m, 0).getDate()
  const out = Array.from({ length: n }, (_, d) => `${month}-${String(d + 1).padStart(2, '0')}`)
  return until ? out.filter((d) => d <= until) : out
}
export const monthOf = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 7) : iso(d).slice(0, 7))
export const prevMonth = (month: string, back = 1) => { const [y, m] = month.split('-').map(Number); return monthOf(new Date(y, m - 1 - back, 1)) }

function seedAttendance(now: Date) {
  const today = iso(now)
  const cur = monthOf(now)
  const days = [...monthDays(prevMonth(cur)), ...monthDays(cur, today)]
  const out: Record<string, Record<string, AttendanceMark>> = {}
  STAFF.forEach((st, k) => {
    const r = rng(500 + k * 17)
    const row: Record<string, AttendanceMark> = {}
    for (const d of days) {
      // Today's roll call is left open for the front desk and housekeeping so the demo has something to mark.
      if (d === today && (st.role === 'front_desk' || st.role === 'housekeeping')) continue
      const sunday = new Date(d + 'T00:00:00').getDay() === 0
      const x = r()
      row[d] = sunday ? 'O' : x < 0.045 ? 'A' : x < 0.085 ? 'L' : x < 0.11 ? 'H' : 'P'
    }
    out[st.id] = row
  })
  return out
}

export function createFranchise(now = new Date()): FranchiseState {
  const t = (n: number) => iso(addDays(now, n))
  const last = prevMonth(monthOf(now))
  return {
    profiles: structuredClone(PROFILES),
    staff: structuredClone(STAFF),
    attendance: seedAttendance(now),
    payroll: [
      { branchId: 'hbl-vid', month: prevMonth(last), status: 'paid', approvedOn: `${last}-01`, paidOn: `${last}-01` },
      { branchId: 'hbl-gok', month: prevMonth(last), status: 'paid', approvedOn: `${last}-01`, paidOn: `${last}-02` },
      { branchId: 'dwd-sap', month: prevMonth(last), status: 'paid', approvedOn: `${last}-02`, paidOn: `${last}-03` },
      { branchId: 'hbl-vid', month: last, status: 'approved', approvedOn: t(-2) },
    ],
    transfers: [
      { id: 'tr1', memberId: 'm1012', memberName: '', from: 'hbl-vid', to: 'dwd-sap', requestedOn: t(-3), requestedBy: 'Raghavendra Joshi', reason: 'Moved to Dharwad for work', status: 'requested', daysLeft: 0, daysCarried: 0, topUp: 0, fee: 500, keepAllDays: false },
      { id: 'tr2', memberId: 'm1027', memberName: '', from: 'dwd-sap', to: 'hbl-gok', requestedOn: t(-1), requestedBy: 'Fatima Nadaf', reason: 'Closer to new office on Gokul Road', status: 'requested', daysLeft: 0, daysCarried: 0, topUp: 0, fee: 500, keepAllDays: false },
      { id: 'tr0', memberId: 'm1040', memberName: '', from: 'hbl-gok', to: 'hbl-vid', requestedOn: t(-16), requestedBy: 'Shilpa Desai', reason: 'Wants the Vidyanagar combat room', status: 'completed', daysLeft: 41, daysCarried: 38, topUp: 0, fee: 500, keepAllDays: false, decidedBy: 'Raghavendra Joshi', decidedOn: t(-15) },
    ],
    applications: [
      { id: 'fa1', name: 'Tilakwadi', city: 'Belagavi', partner: 'Sanjana Kulkarni', phone: '+91 98861 22410', gstin: '29AAHFK3390Q1ZJ', model: 'franchise', royaltyPct: 8, createdOn: t(-48),
        steps: { loi: true, kyc: true, gstin: true, agreement: true, fitout: true, staff: false, plans: false, golive: false } },
      { id: 'fa2', name: 'Navanagar', city: 'Hubballi', partner: 'Imtiyaz Bagalkot', phone: '+91 99001 78342', gstin: '29AAKFB5521R1ZU', model: 'franchise', royaltyPct: 7.5, createdOn: t(-12),
        steps: { loi: true, kyc: true } },
    ],
  }
}

/** Fills in names and quotes for the seeded transfer requests once the roster exists. */
export function hydrateTransfers(f: FranchiseState, roster: RosterMember[], now = new Date()) {
  const today = iso(now)
  for (const tr of f.transfers) {
    const m = roster.find((x) => x.id === tr.memberId)
    if (!m) continue
    tr.memberName = m.name
    if (tr.status === 'requested') {
      // Seeded requests: make sure the member is at the source branch, in good standing, with time left.
      m.branchId = tr.from
      m.due = 0
      if (m.expires <= today) m.expires = iso(addDays(now, 55))
      const q = quoteFor(f, m, tr.to, now)
      tr.daysLeft = q.daysLeft
      tr.daysCarried = q.daysCarried
      tr.topUp = q.topUp
      tr.fee = q.fee
    }
  }
}

export function quoteFor(f: FranchiseState, m: RosterMember, to: string, now = new Date()) {
  const plan = PLAN_BY_ID[m.planId]
  const from = f.profiles.find((p) => p.id === m.branchId)
  const dest = f.profiles.find((p) => p.id === to)
  const monthly = plan.price / plan.months
  const daysLeft = Math.max(0, Math.round((new Date(m.expires + 'T00:00:00').getTime() - new Date(iso(now) + 'T00:00:00').getTime()) / 86400000))
  return { daysLeft, monthlyFrom: monthly * (from?.priceFactor ?? 1), monthlyTo: monthly * (dest?.priceFactor ?? 1), annual: plan.months >= 12, ...quoteCore(daysLeft, monthly * (from?.priceFactor ?? 1), monthly * (dest?.priceFactor ?? 1), m, to, plan.months >= 12) }
}
function quoteCore(daysLeft: number, fromMonthly: number, toMonthly: number, m: RosterMember, to: string, annual: boolean) {
  return transferQuote({ daysLeft, fromMonthly, toMonthly, frozen: false, dues: m.due, sameBranch: m.branchId === to, fee: 500, annual })
}

/* ───────────── Derived numbers (P&L, payroll, analytics) ───────────── */

export function marksFor(f: FranchiseState, staffId: string, month: string, until?: string): AttendanceMark[] {
  const row = f.attendance[staffId] ?? {}
  return monthDays(month, until).map((d) => row[d] ?? 'A')
}

export function payslipFor(f: FranchiseState, st: StaffMember, month: string) {
  return payslip({ terms: { basic: st.basic, allowances: st.allowances, ptRate: st.ptRate, pf: st.pf }, marks: marksFor(f, st.id, month), ptSessions: st.ptLastMonth })
}

/** Employer payroll cost for a branch and month. Months with no attendance on record assume full attendance. */
export function payrollCost(f: FranchiseState, branchId: string, month: string) {
  return f.staff.filter((s) => s.branchId === branchId).reduce((a, st) => {
    const marks = f.attendance[st.id] && Object.keys(f.attendance[st.id]).some((d) => d.startsWith(month)) ? marksFor(f, st.id, month) : monthDays(month).map((d) => (new Date(d + 'T00:00:00').getDay() === 0 ? 'O' : 'P') as AttendanceMark)
    return a + payslip({ terms: st, marks, ptSessions: st.ptLastMonth }).employerCost
  }, 0)
}

/** Collections for a branch and month from the roster: each member with a live plan in that month pays its monthly equivalent. */
export function collections(roster: RosterMember[], f: FranchiseState, branchId: string, month: string) {
  const start = `${month}-01`
  const days = monthDays(month)
  const end = days[days.length - 1]
  const live = roster.filter((m) => m.branchId === branchId && m.joined <= end && m.expires >= start)
  const membership = Math.round(live.reduce((a, m) => a + PLAN_BY_ID[m.planId].price / PLAN_BY_ID[m.planId].months, 0))
  const pt = f.staff.filter((s) => s.branchId === branchId && s.role === 'trainer').reduce((a, s) => a + s.ptLastMonth * 600, 0)
  return { membership, pt, other: Math.round(membership * 0.04), members: live.length }
}

export function pnlFor(roster: RosterMember[], f: FranchiseState, branchId: string, month: string) {
  const p = f.profiles.find((x) => x.id === branchId)
  if (!p) return null
  const c = collections(roster, f, branchId, month)
  return branchPnl({ membership: c.membership, pt: c.pt, other: c.other, expenses: p.costs, payroll: Math.round(payrollCost(f, branchId, month)), model: p.model, royaltyPct: p.royaltyPct })
}

export function factsFor(roster: RosterMember[], classes: State['classes'], f: FranchiseState, month: string, today: string): BranchFact[] {
  return f.profiles.filter((p) => p.status === 'live').map((p) => {
    const ms = roster.filter((m) => m.branchId === p.id)
    const pnl = pnlFor(roster, f, p.id, month)!
    const trainerIds = TRAINERS.filter((t) => t.branchId === p.id).map((t) => t.id)
    const cls = classes.filter((c) => trainerIds.includes(c.trainerId) && c.type !== 'PT')
    const cap = cls.reduce((a, c) => a + c.capacity, 0)
    return {
      branchId: p.id, members: ms.length, active: ms.filter((m) => m.expires >= today).length, netRevenue: pnl.netRevenue, ebitda: pnl.ebitda, payroll: pnl.payroll,
      checkinsPerDay: Math.round(ms.reduce((a, m) => a + m.visits30, 0) / 30), classFillPct: cap ? Math.round((cls.reduce((a, c) => a + c.booked.length, 0) / cap) * 100) : 0, renewalPct: p.renewalPct,
    }
  })
}

/* ───────────── Coupons and referrals ───────────── */

export function createCoupons(now = new Date()): Coupon[] {
  const t = (n: number) => iso(addDays(now, n))
  return [
    { code: 'NEWYEAR15', kind: 'percent', value: 15, validTill: t(40), maxUses: 200, used: 37, plans: ['m3', 'm6', 'm12'], active: true },
    { code: 'FIT500', kind: 'flat', value: 500, validTill: t(20), maxUses: 100, used: 12, plans: [], active: true },
    { code: 'DHARWAD10', kind: 'percent', value: 10, validTill: t(30), maxUses: 80, used: 9, plans: [], active: true, branchId: 'dwd-sap' },
    { code: 'DIWALI20', kind: 'percent', value: 20, validTill: t(-30), maxUses: 150, used: 150, plans: [], active: false },
  ]
}

export function createReferral(now = new Date()): Referral {
  const t = (n: number) => iso(addDays(now, n))
  return {
    code: 'FCXRAHUL7', rewardDays: 15,
    invites: [
      { id: 'rf1', name: 'Vinay Patil', phone: '+91 98450 11872', date: t(-40), status: 'rewarded' },
      { id: 'rf2', name: 'Sneha Desai', phone: '+91 97411 30219', date: t(-6), status: 'joined' },
      { id: 'rf3', name: 'Arjun Naik', phone: '+91 99860 44105', date: t(-2), status: 'invited' },
    ],
  }
}

/** Applies a coupon to a GST-inclusive price. Returns the discount in ₹ or an error message. */
export function applyCoupon(c: Coupon | undefined, planId: string, price: number, branchId: string, today: string): { discount: number } | { error: string } {
  if (!c) return { error: 'Coupon not found' }
  if (!c.active || c.validTill < today) return { error: 'This coupon has expired' }
  if (c.used >= c.maxUses) return { error: 'This coupon has been fully used' }
  if (c.plans.length && !c.plans.includes(planId)) return { error: 'Not valid on this plan' }
  if (c.branchId && c.branchId !== branchId) return { error: 'Not valid at your branch' }
  const discount = c.kind === 'percent' ? Math.round((price * c.value) / 100) : Math.min(price, c.value)
  return { discount }
}

/** All branches the app knows: the three seeded ones plus franchises that went live in the demo. */
export function allBranches(f?: FranchiseState): Branch[] {
  const extra = (f?.profiles ?? []).filter((p) => p.status === 'live' && !BRANCHES.some((b) => b.id === p.id)).map((p) => ({ id: p.id, name: p.name, city: p.city }))
  return [...BRANCHES, ...extra]
}
