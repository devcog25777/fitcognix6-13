/**
 * Phase 5 — multi-branch scale: payroll, branch P&L, transfer valuation, franchise onboarding and
 * cross-branch scoring. Mirrors web/src/lib/branchOps.ts line for line (test/unit/franchise.spec.ts
 * checks both agree). Money is in rupees here; the database stores paise — convert at the edges.
 */

export type BranchModel = 'company' | 'franchise'
export type StaffRole = 'manager' | 'trainer' | 'front_desk' | 'housekeeping'
export type AttendanceMark = 'P' | 'A' | 'L' | 'H' | 'O' // present, absent, paid leave, half day, weekly off
export type TransferStatus = 'requested' | 'approved' | 'rejected' | 'completed' | 'cancelled'

/* ───────────────────────── Access ───────────────────────── */

export type ScopeRole = 'owner' | 'manager' | 'admin' | 'trainer' | 'front_desk' | 'member'

/**
 * Which branches a caller may see. The owner sees every branch; a branch manager (and every
 * other staff role) only their own; admins also get any extra branches they were given.
 */
export function visibleBranches(role: ScopeRole, ownBranch: string, all: string[], extra: string[] = []): string[] {
  if (role === 'owner') return [...all]
  if (role === 'admin') return all.filter((b) => b === ownBranch || extra.includes(b))
  return all.filter((b) => b === ownBranch)
}

/* ───────────────────────── Payroll ───────────────────────── */

export interface SalaryTerms {
  /** Monthly basic pay, ₹ */
  basic: number
  /** Monthly house-rent and other fixed allowances, ₹ */
  allowances: number
  /** Commission per personal-training session delivered, ₹ */
  ptRate: number
  pf: boolean
}

export interface PayslipInput {
  terms: SalaryTerms
  /** Attendance marks for each calendar day of the month (missing day = absent). */
  marks: AttendanceMark[]
  ptSessions: number
}

export interface Payslip {
  workingDays: number
  payableDays: number
  lopDays: number
  earnedFixed: number
  commission: number
  gross: number
  pf: number
  esi: number
  professionalTax: number
  deductions: number
  net: number
  /** Employer cost = gross + employer PF (12%) + employer ESI (3.25%) */
  employerCost: number
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** Karnataka professional tax (from Apr 2023): ₹200 a month once gross pay is ₹25,000 or more. */
export const karnatakaPT = (gross: number) => (gross >= 25000 ? 200 : 0)

/**
 * Pays for weekly offs and holidays plus present / paid-leave days; half days count 0.5; absences are
 * loss of pay. PF is 12% of earned basic capped at the ₹15,000 wage ceiling; ESI (0.75% employee, 3.25%
 * employer) only applies while gross is ₹21,000 or less.
 */
export function payslip({ terms, marks, ptSessions }: PayslipInput): Payslip {
  const days = marks.length || 30
  const offs = marks.filter((m) => m === 'O').length
  const workingDays = days - offs
  const payable = marks.reduce((a, m) => a + (m === 'P' || m === 'L' || m === 'O' ? 1 : m === 'H' ? 0.5 : 0), 0)
  const ratio = days ? payable / days : 0
  const basic = r2(terms.basic * ratio)
  const earnedFixed = r2((terms.basic + terms.allowances) * ratio)
  const commission = r2(Math.max(0, ptSessions) * terms.ptRate)
  const gross = r2(earnedFixed + commission)
  const pfBase = Math.min(basic, 15000)
  const pf = terms.pf ? Math.round(pfBase * 0.12) : 0
  const esiApplies = gross > 0 && gross <= 21000
  const esi = esiApplies ? Math.ceil(gross * 0.0075) : 0
  const professionalTax = karnatakaPT(gross)
  const deductions = pf + esi + professionalTax
  return {
    workingDays, payableDays: payable, lopDays: r2(days - payable), earnedFixed, commission, gross, pf, esi, professionalTax, deductions,
    net: r2(gross - deductions),
    employerCost: r2(gross + (terms.pf ? Math.round(pfBase * 0.12) : 0) + (esiApplies ? Math.ceil(gross * 0.0325) : 0)),
  }
}

/* ───────────────────────── Branch P&L ───────────────────────── */

export interface PnlInput {
  /** GST-inclusive collections, ₹ */
  membership: number
  pt: number
  other: number
  /** Operating expenses by category, ₹ (rent, utilities, marketing…) */
  expenses: Record<string, number>
  /** Employer cost of staff from payroll, ₹ */
  payroll: number
  model: BranchModel
  /** Franchise royalty on net revenue, % */
  royaltyPct: number
}

export interface Pnl {
  collections: number
  gst: number
  netRevenue: number
  opex: number
  payroll: number
  royalty: number
  ebitda: number
  marginPct: number
  lines: { label: string; amount: number; kind: 'revenue' | 'tax' | 'cost' | 'result' }[]
}

/** Prices are GST-inclusive at 18%, so net revenue is collections ÷ 1.18. Royalty only applies to franchise branches. */
export function branchPnl(i: PnlInput): Pnl {
  const collections = i.membership + i.pt + i.other
  const netRevenue = r2(collections / 1.18)
  const gst = r2(collections - netRevenue)
  const opex = r2(Object.values(i.expenses).reduce((a, b) => a + b, 0))
  const royalty = i.model === 'franchise' ? r2((netRevenue * i.royaltyPct) / 100) : 0
  const ebitda = r2(netRevenue - opex - i.payroll - royalty)
  const lines: Pnl['lines'] = [
    { label: 'Memberships', amount: i.membership, kind: 'revenue' },
    { label: 'Personal training', amount: i.pt, kind: 'revenue' },
    { label: 'Other income', amount: i.other, kind: 'revenue' },
    { label: 'GST collected (18%)', amount: -gst, kind: 'tax' },
    { label: 'Staff payroll', amount: -i.payroll, kind: 'cost' },
    ...Object.entries(i.expenses).map(([label, amount]) => ({ label, amount: -amount, kind: 'cost' as const })),
    ...(royalty ? [{ label: `Franchise royalty (${i.royaltyPct}%)`, amount: -royalty, kind: 'cost' as const }] : []),
    { label: 'EBITDA', amount: ebitda, kind: 'result' },
  ]
  return { collections, gst, netRevenue, opex, payroll: i.payroll, royalty, ebitda, marginPct: netRevenue ? Math.round((ebitda / netRevenue) * 1000) / 10 : 0, lines }
}

/* ───────────────────────── Transfers ───────────────────────── */

export interface TransferQuoteInput {
  /** Days left on the membership on the transfer date */
  daysLeft: number
  /** Monthly list price of the member's plan at the source and destination branches, ₹ */
  fromMonthly: number
  toMonthly: number
  frozen: boolean
  dues: number
  sameBranch: boolean
  /** Flat admin fee, ₹. Waived for annual plans. */
  fee: number
  annual: boolean
}

export interface TransferQuote {
  ok: boolean
  reason?: string
  /** Value of the unused days at the source price, ₹ */
  credit: number
  /** Days the member gets at the destination if they pay nothing extra */
  daysCarried: number
  /** One-off payment to keep every remaining day when the destination costs more, ₹ */
  topUp: number
  fee: number
}

/**
 * Remaining value moves with the member. Cheaper branch → more days; dearer branch → fewer days,
 * or pay the difference (topUp) to keep them all. Frozen memberships and unpaid dues block a move.
 */
export function transferQuote(i: TransferQuoteInput): TransferQuote {
  const fee = i.annual ? 0 : i.fee
  const empty = { credit: 0, daysCarried: 0, topUp: 0, fee }
  if (i.sameBranch) return { ok: false, reason: 'Already at this branch', ...empty }
  if (i.frozen) return { ok: false, reason: 'Resume the frozen membership first', ...empty }
  if (i.dues > 0) return { ok: false, reason: 'Clear pending dues first', ...empty }
  if (i.daysLeft <= 0) return { ok: false, reason: 'Membership has expired — renew at the new branch', ...empty }
  const fromDaily = i.fromMonthly / 30
  const toDaily = i.toMonthly / 30
  const credit = Math.round(i.daysLeft * fromDaily)
  const daysCarried = toDaily > 0 ? Math.floor(credit / toDaily) : i.daysLeft
  const topUp = toDaily > fromDaily ? Math.round(i.daysLeft * (toDaily - fromDaily)) : 0
  return { ok: true, credit, daysCarried: Math.max(0, daysCarried), topUp, fee }
}

/** Who may act on a transfer: the source branch requests, the destination branch accepts; the owner can do both. */
export function canDecideTransfer(role: ScopeRole, ownBranch: string, toBranch: string) {
  return role === 'owner' || ((role === 'manager' || role === 'admin') && ownBranch === toBranch)
}

/* ───────────────────────── Franchise onboarding ───────────────────────── */

export const ONBOARDING_STEPS = ['loi', 'kyc', 'gstin', 'agreement', 'fitout', 'staff', 'plans', 'golive'] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]
export const STEP_LABEL: Record<OnboardingStep, string> = {
  loi: 'Letter of intent & franchise fee',
  kyc: 'Partner KYC (PAN, Aadhaar)',
  gstin: 'GSTIN registered & verified',
  agreement: 'Franchise agreement signed',
  fitout: 'Fit-out & equipment audit',
  staff: 'Manager + trainers hired and certified',
  plans: 'Local plan prices approved',
  golive: 'Soft launch & QR door code issued',
}

/** 15-character GSTIN: 2-digit state, PAN, entity number, Z, checksum. Karnataka is state 29. */
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export function gstinValid(g: string) {
  if (!GSTIN_RE.test(g)) return false
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let sum = 0
  for (let n = 0; n < 14; n++) {
    const v = chars.indexOf(g[n]) * (n % 2 ? 2 : 1)
    sum += Math.floor(v / 36) + (v % 36)
  }
  return chars[(36 - (sum % 36)) % 36] === g[14]
}

export function onboardingProgress(done: Partial<Record<OnboardingStep, boolean>>) {
  const complete = ONBOARDING_STEPS.filter((s) => done[s]).length
  const next = ONBOARDING_STEPS.find((s) => !done[s]) ?? null
  // Go-live is only allowed once every earlier step is ticked.
  const readyToLaunch = ONBOARDING_STEPS.slice(0, -1).every((s) => done[s])
  return { complete, total: ONBOARDING_STEPS.length, pct: Math.round((complete / ONBOARDING_STEPS.length) * 100), next, readyToLaunch }
}

/* ───────────────────────── Cross-branch analytics ───────────────────────── */

export interface BranchFact {
  branchId: string
  members: number
  active: number
  netRevenue: number
  ebitda: number
  payroll: number
  checkinsPerDay: number
  classFillPct: number
  renewalPct: number
}

export interface BranchScore extends BranchFact {
  revenuePerMember: number
  marginPct: number
  staffCostPct: number
  activePct: number
  rank: number
  share: number
}

/** Adds per-member and percentage KPIs, revenue share, and ranks branches by EBITDA margin (ties → revenue). */
export function scoreBranches(facts: BranchFact[]): BranchScore[] {
  const total = facts.reduce((a, f) => a + f.netRevenue, 0)
  const rows = facts.map((f) => ({
    ...f,
    revenuePerMember: f.active ? Math.round(f.netRevenue / f.active) : 0,
    marginPct: f.netRevenue ? Math.round((f.ebitda / f.netRevenue) * 1000) / 10 : 0,
    staffCostPct: f.netRevenue ? Math.round((f.payroll / f.netRevenue) * 1000) / 10 : 0,
    activePct: f.members ? Math.round((f.active / f.members) * 100) : 0,
    share: total ? Math.round((f.netRevenue / total) * 1000) / 10 : 0,
    rank: 0,
  }))
  ;[...rows].sort((a, b) => b.marginPct - a.marginPct || b.netRevenue - a.netRevenue).forEach((r, n) => { r.rank = n + 1 })
  return rows
}
