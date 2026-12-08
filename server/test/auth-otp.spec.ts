import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { createTestApp, prismaMock, type PrismaMock } from './helpers'

describe('auth: phone OTP → JWT', () => {
  let app: INestApplication
  let prisma: PrismaMock
  const phone = '+919845012345'
  const user = { id: 'u1', name: 'Rahul Hiremath', role: 'MEMBER', branchId: 'b-hbl', phone, email: null, active: true, extraBranchIds: [] as string[] }

  beforeAll(async () => {
    prisma = prismaMock()
    prisma.user.findUnique.mockResolvedValue(user)
    prisma.user.update.mockResolvedValue(user)
    prisma.user.findUniqueOrThrow.mockResolvedValue({ ...user, member: { id: 'm1', onboardedAt: new Date() }, trainer: null })
    app = await createTestApp(prisma)
  })
  afterAll(async () => {
    await app.close()
  })

  const http = () => request(app.getHttpServer())

  it('rejects numbers that are not Indian mobiles', async () => {
    await http().post('/api/auth/otp/request').send({ phone: '12345' }).expect(400)
    await http().post('/api/auth/otp/request').send({}).expect(400)
  })

  it('issues a code, refuses a wrong one, accepts the right one once', async () => {
    const sent = await http().post('/api/auth/otp/request').send({ phone }).expect(201)
    expect(sent.body).toMatchObject({ sent: true, channel: 'sms' })
    const code: string = sent.body.devCode
    expect(code).toMatch(/^\d{6}$/)

    const wrong = code === '000000' ? '111111' : '000000'
    await http().post('/api/auth/otp/verify').send({ phone, code: wrong }).expect(401)

    const ok = await http().post('/api/auth/otp/verify').send({ phone, code }).expect(201)
    expect(ok.body.isNew).toBe(false)
    expect(ok.body.user).toMatchObject({ id: 'u1', role: 'MEMBER', memberId: 'm1', onboarded: true })
    const me = await http().get('/api/auth/me').set('Authorization', `Bearer ${ok.body.token}`).expect(200)
    expect(me.body).toMatchObject({ sub: 'u1', role: 'MEMBER', branchId: 'b-hbl', memberId: 'm1' })

    // The code is single-use.
    await http().post('/api/auth/otp/verify').send({ phone, code }).expect(401)
    expect(prisma.auditLog.create).toHaveBeenCalled()
  })

  it('creates the account on first login', async () => {
    const fresh = '+919900011122'
    prisma.user.findUnique.mockResolvedValueOnce(null)
    prisma.branch.findFirst.mockResolvedValueOnce({ id: 'b-dwd', code: 'DWD' })
    prisma.user.create.mockResolvedValueOnce({ ...user, id: 'u2', phone: fresh, branchId: 'b-dwd' })
    prisma.user.findUniqueOrThrow.mockResolvedValueOnce({ ...user, id: 'u2', phone: fresh, branchId: 'b-dwd', member: null, trainer: null })
    const { body } = await http().post('/api/auth/otp/request').send({ phone: fresh }).expect(201)
    const res = await http().post('/api/auth/otp/verify').send({ phone: fresh, code: body.devCode, name: 'Asha', branchCode: 'DWD' }).expect(201)
    expect(res.body.isNew).toBe(true)
    expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ phone: fresh, name: 'Asha', branchId: 'b-dwd' }) }))
  })

  it('locks out after too many wrong codes and rate-limits requests', async () => {
    const p = '+919811122233'
    const { body } = await http().post('/api/auth/otp/request').send({ phone: p }).expect(201)
    const wrong = body.devCode === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) await http().post('/api/auth/otp/verify').send({ phone: p, code: wrong }).expect(401)
    const locked = await http().post('/api/auth/otp/verify').send({ phone: p, code: body.devCode }).expect(401)
    expect(locked.body.message).toMatch(/expired/i)

    for (let i = 0; i < 4; i++) await http().post('/api/auth/otp/request').send({ phone: p }).expect(201)
    await http().post('/api/auth/otp/request').send({ phone: p }).expect(429)
  })

  it('protects routes without a valid token', async () => {
    await http().get('/api/auth/me').expect(401)
    await http().get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401)
    await http().get('/api/health').expect(200)
  })
})
