import * as server from '../../src/franchise/engine'
import * as web from '../../../web/src/lib/branchOps'
import { monthMarks } from '../../src/franchise/franchise.module'
import { pdfDocument, pdfSafe, tableFromRows } from '../../src/common/pdf'
import { invoicePdf } from '../../src/payments/invoice'
import { branchScope, inBranchScope, type AuthUser } from '../../src/common/auth.decorators'
import { can } from '../../src/common/permissions'

const month = (p: number, a = 0, l = 0, h = 0, o = 4): server.AttendanceMark[] => [...Array(p).fill('P'), ...Array(a).fill('A'), ...Array(l).fill('L'), ...Array(h).fill('H'), ...Array(o).fill('O')]

describe('phase 5 engine', () => {
  it('payroll: PF capped at the ₹15,000 wage ceiling, Karnataka PT, loss of pay and ESI', () => {
    const full = server.payslip({ terms: { basic: 20000, allowances: 6000, ptRate: 300, pf: true }, marks: month(26), ptSessions: 10 })
    expect(full).toMatchObject({ gross: 29000, pf: 1800, esi: 0, professionalTax: 200, net: 27000 })
    const lop = server.payslip({ terms: { basic: 12000, allowances: 3000, ptRate: 0, pf: true }, marks: month(24, 2), ptSessions: 0 })
    expect(lop).toMatchObject({ lopDays: 2, gross: 14000, esi: 105, professionalTax: 0 })
    expect(lop.employerCost).toBeGreaterThan(lop.gross)
  })
  it('P&L takes GST out first and charges royalty only to franchises', () => {
    const f = server.branchPnl({ membership: 1180000, pt: 0, other: 0, expenses: { Rent: 200000 }, payroll: 300000, model: 'franchise', royaltyPct: 8 })
    expect(f).toMatchObject({ netRevenue: 1000000, gst: 180000, royalty: 80000, ebitda: 420000, marginPct: 42 })
    expect(server.branchPnl({ membership: 118000, pt: 0, other: 0, expenses: {}, payroll: 0, model: 'company', royaltyPct: 8 }).royalty).toBe(0)
  })
  it('transfers carry value, not days, and refuse frozen / dues / same branch', () => {
    const base = { daysLeft: 60, fromMonthly: 1350, toMonthly: 1500, frozen: false, dues: 0, sameBranch: false, fee: 500, annual: false }
    expect(server.transferQuote(base)).toMatchObject({ ok: true, daysCarried: 54, topUp: 300, fee: 500 })
    expect(server.transferQuote({ ...base, annual: true }).fee).toBe(0)
    expect(server.transferQuote({ ...base, frozen: true }).ok).toBe(false)
    expect(server.transferQuote({ ...base, sameBranch: true }).ok).toBe(false)
  })
  it('GSTIN checksum and onboarding gate', () => {
    expect(server.gstinValid('27AAACR5055K1Z7')).toBe(true)
    expect(server.gstinValid('29AAJFF4821K1ZP')).toBe(false)
    expect(server.onboardingProgress({ loi: true, kyc: true, gstin: true, agreement: true, fitout: true, staff: true }).readyToLaunch).toBe(false)
    expect(server.onboardingProgress({ loi: true, kyc: true, gstin: true, agreement: true, fitout: true, staff: true, plans: true }).readyToLaunch).toBe(true)
  })
  it('matches the web demo maths exactly', () => {
    const terms = { basic: 17321, allowances: 4100, ptRate: 275, pf: true }
    const marks = month(22, 3, 1, 2)
    expect(server.payslip({ terms, marks, ptSessions: 17 })).toEqual(web.payslip({ terms, marks, ptSessions: 17 }))
    const pnl = { membership: 733000, pt: 41000, other: 9000, expenses: { Rent: 120000, Power: 33000 }, payroll: 210000, model: 'franchise' as const, royaltyPct: 7.5 }
    expect(server.branchPnl(pnl)).toEqual(web.branchPnl(pnl))
    const q = { daysLeft: 47, fromMonthly: 1499.67, toMonthly: 1349.7, frozen: false, dues: 0, sameBranch: false, fee: 500, annual: false }
    expect(server.transferQuote(q)).toEqual(web.transferQuote(q))
    const facts = [{ branchId: 'a', members: 10, active: 8, netRevenue: 1000, ebitda: 100, payroll: 300, checkinsPerDay: 3, classFillPct: 50, renewalPct: 60 }, { branchId: 'b', members: 5, active: 5, netRevenue: 800, ebitda: 160, payroll: 200, checkinsPerDay: 2, classFillPct: 40, renewalPct: 70 }]
    expect(server.scoreBranches(facts)).toEqual(web.scoreBranches(facts))
    expect(server.ONBOARDING_STEPS).toEqual(web.ONBOARDING_STEPS)
  })
  it('unmarked Sundays are weekly offs, other unmarked days loss of pay', () => {
    const marks = monthMarks('2026-11', [{ date: new Date('2026-11-02T00:00:00Z'), status: 'PRESENT' }, { date: new Date('2026-11-03T00:00:00Z'), status: 'HALF_DAY' }])
    expect(marks).toHaveLength(30)
    expect(marks[0]).toBe('O') // 1 Nov 2026 is a Sunday
    expect(marks.slice(1, 4)).toEqual(['P', 'H', 'A'])
  })
})

describe('branch scope', () => {
  const mgr: AuthUser = { sub: 'u', role: 'MANAGER', branchId: 'b-gok', branches: ['b-vid'] }
  const owner: AuthUser = { sub: 'o', role: 'OWNER', branchId: 'b-vid' }
  it('pins a manager to their own branch, even with extra grants', () => {
    expect(branchScope(mgr)).toEqual({ branchId: 'b-gok' })
    expect(branchScope(mgr, 'all')).toEqual({ branchId: 'b-gok' })
    expect(() => branchScope(mgr, 'b-vid')).toThrow('only sees their own branch')
    expect(inBranchScope(mgr, 'b-vid')).toBe(false)
  })
  it('lets the owner see everything', () => {
    expect(branchScope(owner)).toEqual({})
    expect(branchScope(owner, 'b-gok')).toEqual({ branchId: 'b-gok' })
  })
  it('permissions: payroll for managers, cross-branch analytics and onboarding for the owner only', () => {
    expect(can('MANAGER', 'payroll.manage')).toBe(true)
    expect(can('ADMIN', 'payroll.manage')).toBe(false)
    expect(can('MANAGER', 'analytics.cross')).toBe(false)
    expect(can('MANAGER', 'franchise.onboard')).toBe(false)
    expect(can('OWNER', 'analytics.cross') && can('OWNER', 'franchise.onboard')).toBe(true)
    expect(can('FRONT_DESK', 'transfers.request') && !can('FRONT_DESK', 'transfers.decide')).toBe(true)
  })
})

describe('pdf writer', () => {
  it('writes a valid, paginated PDF with a correct xref', () => {
    const rows = Array.from({ length: 140 }, (_, n) => ({ name: `Member ${n}`, plan: 'Quarterly', due: n * 10 }))
    const buf = pdfDocument({ title: 'Members report', subtitle: 'test', tables: [tableFromRows(rows)] })
    const s = buf.toString('latin1')
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(Number(s.match(/\/Count (\d+)/)![1])).toBeGreaterThan(1)
    const xref = Number(s.match(/startxref\n(\d+)/)![1])
    expect(s.slice(xref, xref + 4)).toBe('xref')
    // every object offset in the xref table points at "<n> 0 obj"
    const offs = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
    offs.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
  })
  it('keeps text WinAnsi-safe', () => {
    expect(pdfSafe('₹4,499 — paid')).toBe('Rs. 4,499 - paid')
    expect(pdfSafe('ರಾಹುಲ್')).toMatch(/^\?+$/)
  })
  it('GST invoice PDF carries the discount and the CGST/SGST split', () => {
    const pdf = invoicePdf({
      invoiceNo: 'FCX/HBL/26-27/0001', date: new Date('2026-12-08T10:00:00Z'), seller: { name: 'FitCognix Fitness LLP', gstin: '29AAJFF4821K1Z4', address: 'Hubballi', branch: 'Vidyanagar' },
      buyer: { name: 'Rahul Hiremath', phone: '+919845012345', email: null, memberCode: 'HBL-10001' }, item: { name: 'Quarterly' }, sac: '999723', placeOfSupply: 'Karnataka (29)',
      listPrice: 4499, discount: 675, coupon: 'NEWYEAR15', taxable: 3240.68, cgst: 291.66, sgst: 291.66, igst: 0, total: 3824, method: 'upi', ref: 'pay_x',
    }).toString('latin1')
    expect(pdf).toContain('(Discount \\(NEWYEAR15\\))')
    expect(pdf).toContain('CGST 9%')
    expect(pdf).toContain('GSTIN 29AAJFF4821K1Z4')
  })
})
