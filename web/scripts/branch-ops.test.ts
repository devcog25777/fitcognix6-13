// Phase 5 multi-branch maths: `npm run test:branches`
import { branchPnl, canDecideTransfer, gstinValid, karnatakaPT, onboardingProgress, payslip, scoreBranches, transferQuote, visibleBranches, type AttendanceMark } from '../src/lib/branchOps'
import { applyCoupon, createCoupons, createFranchise, hydrateTransfers, monthDays, payrollCost, pnlFor } from '../src/data/franchise'
import { createSeed } from '../src/data/seed'

let failed = 0
const ok = (c: boolean, msg: string) => { if (!c) { failed++; console.error('✗', msg) } else console.log('✓', msg) }
const month = (p: number, a = 0, l = 0, h = 0, o = 4): AttendanceMark[] => [...Array(p).fill('P'), ...Array(a).fill('A'), ...Array(l).fill('L'), ...Array(h).fill('H'), ...Array(o).fill('O')]

// Access
const all = ['hbl-vid', 'hbl-gok', 'dwd-sap']
ok(visibleBranches('owner', 'hbl-vid', all).length === 3, 'owner sees every branch')
ok(JSON.stringify(visibleBranches('manager', 'hbl-gok', all, ['dwd-sap'])) === '["hbl-gok"]', 'manager sees only their branch, even with extra grants')
ok(visibleBranches('admin', 'hbl-vid', all, ['dwd-sap']).length === 2, 'admin gets extra branches')
ok(canDecideTransfer('manager', 'hbl-gok', 'hbl-gok') && !canDecideTransfer('manager', 'hbl-gok', 'hbl-vid') && canDecideTransfer('owner', 'x', 'hbl-vid'), 'destination manager or owner decides transfers')

// Payroll
const full = payslip({ terms: { basic: 20000, allowances: 6000, ptRate: 300, pf: true }, marks: month(26), ptSessions: 10 })
ok(full.gross === 29000 && full.pf === 1800 && full.esi === 0 && full.professionalTax === 200 && full.net === 27000, `full month: gross ₹29,000, PF capped ₹1,800, PT ₹200, net ₹27,000 (got ${full.net})`)
const lop = payslip({ terms: { basic: 12000, allowances: 3000, ptRate: 0, pf: true }, marks: month(24, 2), ptSessions: 0 })
ok(lop.lopDays === 2 && lop.gross === 14000 && lop.esi === 105 && lop.professionalTax === 0, `2 days LOP on ₹15k → ₹14,000 gross, ESI ₹105 (got ${lop.gross}, ${lop.esi})`)
const half = payslip({ terms: { basic: 15000, allowances: 0, ptRate: 0, pf: false }, marks: month(25, 0, 0, 2), ptSessions: 0 })
ok(half.payableDays === 30 && half.pf === 0, 'half days count 0.5; PF off when not enrolled')
ok(karnatakaPT(24999) === 0 && karnatakaPT(25000) === 200, 'Karnataka PT slab at ₹25,000')

// P&L
const pnl = branchPnl({ membership: 1180000, pt: 0, other: 0, expenses: { Rent: 200000 }, payroll: 300000, model: 'franchise', royaltyPct: 8 })
ok(pnl.netRevenue === 1000000 && pnl.gst === 180000 && pnl.royalty === 80000 && pnl.ebitda === 420000 && pnl.marginPct === 42, 'franchise P&L: GST out, 8% royalty, EBITDA ₹4.2L @ 42%')
ok(branchPnl({ membership: 118000, pt: 0, other: 0, expenses: {}, payroll: 0, model: 'company', royaltyPct: 8 }).royalty === 0, 'no royalty for company-owned')

// Transfers
const base = { daysLeft: 60, fromMonthly: 1500, toMonthly: 1500, frozen: false, dues: 0, sameBranch: false, fee: 500, annual: false }
ok(transferQuote(base).daysCarried === 60 && transferQuote(base).topUp === 0, 'same price → same days')
const dear = transferQuote({ ...base, fromMonthly: 1350, toMonthly: 1500 })
ok(dear.daysCarried === 54 && dear.topUp === 300, `dearer branch → 54 days or ₹300 top-up (got ${dear.daysCarried}, ${dear.topUp})`)
ok(transferQuote({ ...base, fromMonthly: 1500, toMonthly: 1350 }).daysCarried === 66, 'cheaper branch → more days')
ok(!transferQuote({ ...base, frozen: true }).ok && !transferQuote({ ...base, dues: 900 }).ok && !transferQuote({ ...base, sameBranch: true }).ok && !transferQuote({ ...base, daysLeft: 0 }).ok, 'frozen, dues, same branch and expired are refused')
ok(transferQuote({ ...base, annual: true }).fee === 0, 'fee waived on annual plans')

// Onboarding + GSTIN
ok(gstinValid('27AAACR5055K1Z7') && gstinValid('29AAJFF4821K1Z4') && !gstinValid('29AAJFF4821K1ZP') && !gstinValid('29AAJFF4821K1Z'), 'GSTIN format + checksum')
const p = onboardingProgress({ loi: true, kyc: true, gstin: true, agreement: true, fitout: true, staff: true, plans: true })
ok(p.readyToLaunch && p.next === 'golive' && p.pct === 88, 'go-live unlocks after seven steps')
ok(!onboardingProgress({ loi: true }).readyToLaunch, 'not ready with one step')

// Analytics
const sc = scoreBranches([
  { branchId: 'a', members: 100, active: 80, netRevenue: 200000, ebitda: 40000, payroll: 60000, checkinsPerDay: 50, classFillPct: 70, renewalPct: 60 },
  { branchId: 'b', members: 50, active: 45, netRevenue: 100000, ebitda: 30000, payroll: 30000, checkinsPerDay: 20, classFillPct: 60, renewalPct: 70 },
])
ok(sc.find((x) => x.branchId === 'b')!.rank === 1 && sc[0].share === 66.7 && sc[0].revenuePerMember === 2500, 'ranks by margin, computes share and revenue per member')

// Demo data
const seed = createSeed()
const f = createFranchise()
hydrateTransfers(f, seed.roster)
ok(f.transfers.filter((t) => t.status === 'requested').every((t) => t.daysLeft > 0 && t.memberName), 'seeded transfer requests are quoted')
const last = new Date(); last.setDate(1); last.setMonth(last.getMonth() - 1)
const m = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`
ok(monthDays(m).length >= 28, 'month days')
for (const b of ['hbl-vid', 'hbl-gok', 'dwd-sap']) {
  const x = pnlFor(seed.roster, f, b, m)!
  ok(x.netRevenue > 0 && payrollCost(f, b, m) > 0, `${b}: net ₹${Math.round(x.netRevenue).toLocaleString('en-IN')}, EBITDA ₹${Math.round(x.ebitda).toLocaleString('en-IN')} (${x.marginPct}%)`)
}
const coupons = createCoupons()
const today = new Date().toISOString().slice(0, 10)
ok(JSON.stringify(applyCoupon(coupons[0], 'm3', 4499, 'hbl-vid', today)) === '{"discount":675}', 'NEWYEAR15 takes 15% off quarterly')
ok('error' in applyCoupon(coupons[0], 'm1', 1799, 'hbl-vid', today), 'NEWYEAR15 not valid on monthly')
ok('error' in applyCoupon(coupons[2], 'm3', 4499, 'hbl-vid', today), 'branch coupon refused at another branch')
ok('error' in applyCoupon(coupons[3], 'm3', 4499, 'hbl-vid', today), 'expired coupon refused')

if (failed) { console.error(`${failed} branch-ops check(s) failed`); process.exit(1) }
console.log('all branch-ops checks passed')
