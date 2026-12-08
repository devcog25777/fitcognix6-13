import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { createTestApp, prismaMock, tokenFor, type PrismaMock } from './helpers'

/** Phase 5 HTTP surface: role-based branch access on P&L, analytics, payroll, transfers and onboarding. */
describe('multi-branch API', () => {
  let app: INestApplication
  let prisma: PrismaMock
  let owner: string, manager: string, member: string, frontDesk: string
  const http = () => request(app.getHttpServer())

  beforeAll(async () => {
    prisma = prismaMock()
    app = await createTestApp(prisma)
    owner = tokenFor(app, { sub: 'u-owner', role: 'OWNER', branchId: 'b-vid', memberId: undefined })
    manager = tokenFor(app, { sub: 'u-shilpa', role: 'MANAGER', branchId: 'b-gok', memberId: undefined })
    frontDesk = tokenFor(app, { sub: 'u-desk', role: 'FRONT_DESK', branchId: 'b-vid', memberId: undefined })
    member = tokenFor(app, { sub: 'u-rahul', role: 'MEMBER', branchId: 'b-vid', memberId: 'm-rahul' })
  })
  afterAll(async () => { await app.close() })
  beforeEach(() => {
    prisma.branch.findUnique.mockImplementation(async (a: unknown) => {
      const id = (a as { where: { id?: string } }).where.id
      return { id, name: id === 'b-gok' ? 'Gokul Road' : id === 'b-dwd' ? 'Saptapur' : 'Vidyanagar', code: 'X', model: id === 'b-dwd' ? 'FRANCHISE' : 'COMPANY', royaltyPct: id === 'b-dwd' ? 8 : 0, priceFactor: id === 'b-dwd' ? 0.9 : 1, status: 'LIVE', active: true }
    })
    prisma.payment.findMany.mockResolvedValue([{ amountPaise: 118000_00, plan: { kind: 'MEMBERSHIP' } }])
    prisma.expense.findMany.mockResolvedValue([{ category: 'Rent', amountPaise: 20000_00 }])
    prisma.payrollRun.findUnique.mockResolvedValue({ employerPaise: 30000_00 })
  })

  it('branch P&L: manager gets their own branch, is refused another', async () => {
    const ok = await http().get('/api/branches/b-gok/pnl?month=2026-11').set('Authorization', `Bearer ${manager}`).expect(200)
    expect(ok.body).toMatchObject({ branchId: 'b-gok', netRevenue: 100000, payroll: 30000, ebitda: 50000, royalty: 0, payrollEstimated: false })
    await http().get('/api/branches/b-vid/pnl?month=2026-11').set('Authorization', `Bearer ${manager}`).expect(403)
  })

  it('branch P&L: owner sees a franchise branch with royalty', async () => {
    const r = await http().get('/api/branches/b-dwd/pnl?month=2026-11').set('Authorization', `Bearer ${owner}`).expect(200)
    expect(r.body).toMatchObject({ royalty: 8000, ebitda: 42000 })
  })

  it('members and front desk cannot read P&L', async () => {
    await http().get('/api/branches/b-vid/pnl').set('Authorization', `Bearer ${member}`).expect(403)
    await http().get('/api/branches/b-vid/pnl').set('Authorization', `Bearer ${frontDesk}`).expect(403)
  })

  it('cross-branch analytics: owner unscoped, manager pinned, manager asking for another branch refused', async () => {
    prisma.branchMonthlyFact.findMany.mockResolvedValue([])
    await http().get('/api/analytics/branches').set('Authorization', `Bearer ${owner}`).expect(200)
    expect(prisma.branchMonthlyFact.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.not.objectContaining({ branchId: expect.anything() }) }))
    await http().get('/api/analytics/branches').set('Authorization', `Bearer ${manager}`).expect(200)
    expect(prisma.branchMonthlyFact.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ branchId: 'b-gok' }) }))
    await http().get('/api/analytics/branches?branch=b-vid').set('Authorization', `Bearer ${manager}`).expect(403)
    await http().post('/api/analytics/branches/rebuild').set('Authorization', `Bearer ${manager}`).expect(403)
  })

  it('franchise onboarding is owner-only and validates the GSTIN checksum', async () => {
    const dto = { code: 'BGM', name: 'Tilakwadi', city: 'Belagavi', address: 'Congress Rd, Belagavi', partnerName: 'Sanjana K', partnerPhone: '+919886122410', gstin: '29AAHFK3390Q1ZX' }
    await http().post('/api/franchise/applications').set('Authorization', `Bearer ${manager}`).send(dto).expect(403)
    await http().post('/api/franchise/applications').set('Authorization', `Bearer ${owner}`).send(dto).expect(400)
    prisma.branch.findUnique.mockResolvedValueOnce(null)
    prisma.franchiseApplication.create.mockResolvedValueOnce({ id: 'fa1', code: 'BGM', city: 'Belagavi' })
    await http().post('/api/franchise/applications').set('Authorization', `Bearer ${owner}`).send({ ...dto, gstin: '29AAHFK3390Q1ZJ' }).expect(201)
  })

  it('go-live refuses an application that has not finished onboarding', async () => {
    prisma.franchiseApplication.findUnique.mockResolvedValueOnce({ id: 'fa1', branchId: null, steps: { loi: '2026-12-01', kyc: '2026-12-02' } })
    const r = await http().post('/api/franchise/applications/fa1/go-live').set('Authorization', `Bearer ${owner}`).send({}).expect(400)
    expect(r.body.message).toContain('next: gstin')
  })

  it('payroll: a manager runs payroll for their own branch only; admins cannot run it', async () => {
    await http().post('/api/payroll/runs').set('Authorization', `Bearer ${manager}`).send({ branchId: 'b-vid', month: '2026-11' }).expect(403)
    prisma.payrollRun.findUnique.mockResolvedValueOnce(null)
    prisma.staffContract.findMany.mockResolvedValueOnce([{ userId: 'u-mohan', designation: 'Front desk', basicPaise: 13000_00, allowancesPaise: 3000_00, ptRatePaise: 0, pfEnrolled: true, user: { id: 'u-mohan', name: 'Mohan', role: 'FRONT_DESK', trainer: null } }])
    prisma.staffAttendance.findMany.mockResolvedValueOnce(Array.from({ length: 30 }, (_, d) => ({ date: new Date(Date.UTC(2026, 10, d + 1)), status: new Date(Date.UTC(2026, 10, d + 1)).getUTCDay() === 0 ? 'WEEK_OFF' : 'PRESENT' })))
    prisma.payrollRun.create.mockImplementationOnce(async (a: unknown) => ({ id: 'run1', status: 'DRAFT', ...(a as { data: object }).data }))
    const r = await http().post('/api/payroll/runs').set('Authorization', `Bearer ${manager}`).send({ branchId: 'b-gok', month: '2026-11' }).expect(201)
    expect(r.body.payslips[0]).toMatchObject({ gross: 16000, pf: 1560, esi: 120, professionalTax: 0, net: 14320 })
    expect(prisma.payslip.createMany).toHaveBeenCalled()
    const admin = tokenFor(app, { sub: 'u-meera', role: 'ADMIN', branchId: 'b-vid', memberId: undefined })
    await http().post('/api/payroll/runs').set('Authorization', `Bearer ${admin}`).send({ branchId: 'b-vid', month: '2026-11' }).expect(403)
  })

  it('transfers: members request for themselves; only the destination branch decides', async () => {
    prisma.memberProfile.findUnique.mockResolvedValue({ id: 'm-rahul', userId: 'u-rahul', branchId: 'b-vid', memberships: [{ id: 'ms1', status: 'ACTIVE', endsOn: new Date(Date.now() + 60 * 86_400_000), plan: { pricePaise: 4499_00, months: 3 } }] })
    const q = await http().get('/api/transfers/quote?to=b-dwd').set('Authorization', `Bearer ${member}`).expect(200)
    expect(q.body).toMatchObject({ ok: true, fromBranchId: 'b-vid', toBranchId: 'b-dwd', fee: 500 })
    expect(q.body.daysCarried).toBeGreaterThan(q.body.daysLeft) // cheaper branch → more days

    prisma.memberTransfer.findFirst.mockResolvedValueOnce(null)
    prisma.memberTransfer.create.mockImplementationOnce(async (a: unknown) => ({ id: 't1', ...(a as { data: object }).data }))
    const t = await http().post('/api/transfers').set('Authorization', `Bearer ${member}`).send({ toBranchId: 'b-dwd', reason: 'Moved' }).expect(201)
    expect(t.body).toMatchObject({ memberId: 'm-rahul', fromBranchId: 'b-vid', toBranchId: 'b-dwd', feePaise: 50000 })

    prisma.memberTransfer.findUnique.mockResolvedValue({ id: 't1', memberId: 'm-rahul', fromBranchId: 'b-vid', toBranchId: 'b-dwd', status: 'REQUESTED', keepAllDays: false })
    await http().post('/api/transfers/t1/decide').set('Authorization', `Bearer ${manager}`).send({ approve: true }).expect(403)
    await http().post('/api/transfers/t1/decide').set('Authorization', `Bearer ${member}`).send({ approve: true }).expect(403)
    prisma.memberProfile.update.mockResolvedValueOnce({ id: 'm-rahul', userId: 'u-rahul' })
    prisma.memberTransfer.update.mockImplementationOnce(async (a: unknown) => ({ id: 't1', ...(a as { data: object }).data }))
    const done = await http().post('/api/transfers/t1/decide').set('Authorization', `Bearer ${owner}`).send({ approve: true }).expect(201)
    expect(done.body.status).toBe('COMPLETED')
    expect(prisma.membership.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ms1' }, data: expect.objectContaining({ branchId: 'b-dwd' }) }))
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-rahul' }, data: { branchId: 'b-dwd' } })
  })

  it('reports export as PDF', async () => {
    prisma.memberProfile.findMany.mockResolvedValueOnce([])
    const r = await http().get('/api/reports/export/members?format=pdf').set('Authorization', `Bearer ${owner}`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))) }).expect(200)
    expect(r.headers['content-type']).toContain('application/pdf')
    expect((r.body as Buffer).subarray(0, 8).toString()).toBe('%PDF-1.4')
  })
})
