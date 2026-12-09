import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { createTestApp, prismaMock, tokenFor, type PrismaMock } from './helpers'
import { RedisService } from '../src/common/redis.service'
import { revokedKey } from '../src/common/jwt.guard'

/** Phase 6 HTTP surface: messaging, broadcasts, dietitian, privacy, stories, group activities, AI consent. */
describe('community, engagement and trust API (Phase 6)', () => {
  let app: INestApplication
  let prisma: PrismaMock
  let member: string, other: string, trainer: string, otherTrainer: string, dietitian: string, owner: string, manager: string
  const http = () => request(app.getHttpServer())
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

  beforeAll(async () => {
    prisma = prismaMock()
    app = await createTestApp(prisma)
    member = tokenFor(app, { sub: 'u-rahul', role: 'MEMBER', branchId: 'b-vid', memberId: 'm-rahul' })
    other = tokenFor(app, { sub: 'u-asha', role: 'MEMBER', branchId: 'b-vid', memberId: 'm-asha' })
    trainer = tokenFor(app, { sub: 'u-kiran', role: 'TRAINER', branchId: 'b-vid', memberId: undefined, trainerId: 't-kiran' })
    otherTrainer = tokenFor(app, { sub: 'u-imran', role: 'TRAINER', branchId: 'b-vid', memberId: undefined, trainerId: 't-imran' })
    dietitian = tokenFor(app, { sub: 'u-shweta', role: 'DIETITIAN', branchId: 'b-vid', memberId: undefined })
    owner = tokenFor(app, { sub: 'u-owner', role: 'OWNER', branchId: 'b-vid', memberId: undefined })
    manager = tokenFor(app, { sub: 'u-shilpa', role: 'MANAGER', branchId: 'b-gok', memberId: undefined })
  })
  afterAll(async () => { await app.close() })
  beforeEach(() => {
    jest.clearAllMocks()
    prisma.memberProfile.findUnique.mockImplementation(async (a: unknown) => {
      const id = (a as { where: { id: string } }).where.id
      if (id === 'm-rahul') return { id, userId: 'u-rahul', branchId: 'b-vid', trainerId: 't-kiran', dietitianId: 'u-shweta', trainer: { userId: 'u-kiran' }, isMinor: false, dob: null }
      if (id === 'm-asha') return { id, userId: 'u-asha', branchId: 'b-vid', trainerId: 't-imran', dietitianId: null, trainer: { userId: 'u-imran' }, isMinor: false, dob: null }
      return null
    })
    prisma.user.findUnique.mockResolvedValue({ id: 'u-x', name: 'Kiran Angadi', role: 'DIETITIAN', active: true, devices: [], consents: [] })
    prisma.notification.create.mockImplementation(async (a: unknown) => ({ id: 'n1', ...(a as { data: object }).data }))
  })

  // ---------------------------------------------------------------- messaging
  it('members message only their own trainer or dietitian', async () => {
    await http().post('/api/messages/threads').set(auth(member)).send({ staffUserId: 'u-imran' }).expect(403)
    prisma.messageThread.upsert.mockResolvedValueOnce({ id: 'th1', memberId: 'm-rahul', staffUserId: 'u-kiran' })
    await http().post('/api/messages/threads').set(auth(member)).send({ staffUserId: 'u-kiran' }).expect(201)
    expect(prisma.messageThread.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId_staffUserId: { memberId: 'm-rahul', staffUserId: 'u-kiran' } } }))
    prisma.messageThread.upsert.mockResolvedValueOnce({ id: 'th2', memberId: 'm-rahul', staffUserId: 'u-shweta' })
    await http().post('/api/messages/threads').set(auth(dietitian)).send({ memberId: 'm-rahul' }).expect(201)
    await http().post('/api/messages/threads').set(auth(otherTrainer)).send({ memberId: 'm-rahul' }).expect(403)
  })

  it('only the two participants read a thread; reading clears the reader’s unread count', async () => {
    prisma.messageThread.findUnique.mockResolvedValue({ id: 'th1', memberId: 'm-rahul', staffUserId: 'u-kiran', memberUnread: 2, staffUnread: 1 })
    prisma.message.findMany.mockResolvedValueOnce([{ id: 'x2' }, { id: 'x1' }])
    const r = await http().get('/api/messages/threads/th1').set(auth(member)).expect(200)
    expect(r.body).toMatchObject({ side: 'member', thread: { memberUnread: 0, staffUnread: 1 } })
    expect(r.body.messages.map((m: { id: string }) => m.id)).toEqual(['x1', 'x2'])
    expect(prisma.message.updateMany).toHaveBeenCalledWith({ where: { threadId: 'th1', fromMember: false, readAt: null }, data: { readAt: expect.any(Date) } })
    expect(prisma.messageThread.update).toHaveBeenCalledWith({ where: { id: 'th1' }, data: { memberUnread: 0 } })
    await http().get('/api/messages/threads/th1').set(auth(other)).expect(403)
    await http().get('/api/messages/threads/th1').set(auth(otherTrainer)).expect(403)
    await http().get('/api/messages/threads/th1').set(auth(owner)).expect(403)
  })

  it('a member message bumps the trainer’s unread count, carries safety flags and notifies the trainer', async () => {
    prisma.messageThread.findUnique.mockResolvedValue({ id: 'th1', memberId: 'm-rahul', staffUserId: 'u-kiran', memberUnread: 0, staffUnread: 0 })
    prisma.message.create.mockImplementationOnce(async (a: unknown) => ({ id: 'msg1', ...(a as { data: object }).data }))
    prisma.messageThread.update.mockResolvedValueOnce({})
    const r = await http().post('/api/messages/threads/th1').set(auth(member)).send({ body: 'I had chest pain during squats yesterday' }).expect(201)
    expect(r.body).toMatchObject({ fromMember: true, flags: ['chest_pain'] })
    expect(prisma.messageThread.update).toHaveBeenCalledWith({ where: { id: 'th1' }, data: expect.objectContaining({ staffUnread: { increment: 1 } }) })
    expect(prisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'u-kiran', channel: 'IN_APP', template: 'message' }) }))
  })

  // ---------------------------------------------------------------- notifications
  it('inbox unread count and read-all use in-app rows', async () => {
    prisma.notification.count.mockResolvedValueOnce(3)
    expect((await http().get('/api/notifications/unread-count').set(auth(member)).expect(200)).body).toEqual({ unread: 3 })
    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { userId: 'u-rahul', channel: 'IN_APP', readAt: null } })
    await http().post('/api/notifications/read-all').set(auth(member)).expect(201)
  })

  it('broadcasts: members cannot send, managers stay in their branch, past schedules are refused', async () => {
    const dto = { title: 'Run club', body: 'Sunday 6 am at Unkal Lake', segment: 'all', channels: ['PUSH', 'IN_APP'] }
    await http().post('/api/notifications/broadcasts').set(auth(member)).send(dto).expect(403)
    await http().post('/api/notifications/broadcasts').set(auth(manager)).send({ ...dto, branch: 'b-vid' }).expect(403)
    await http().post('/api/notifications/broadcasts').set(auth(owner)).send({ ...dto, scheduledFor: '2020-01-01T00:00:00Z' }).expect(400)
    await http().post('/api/notifications/broadcasts').set(auth(owner)).send({ ...dto, channels: ['FAX'] }).expect(400)
    await http().post('/api/notifications/broadcasts').set(auth(owner)).send({ ...dto, segment: 'branch' }).expect(400)
  })

  it('broadcasts: scheduled ones are stored, immediate ones are claimed once and delivered per channel', async () => {
    const future = new Date(Date.now() + 3600_000).toISOString()
    prisma.broadcast.create.mockImplementation(async (a: unknown) => ({ id: 'bc1', status: 'SCHEDULED', ...(a as { data: object }).data }))
    const s = await http().post('/api/notifications/broadcasts').set(auth(manager)).send({ title: 'Diwali timings', body: 'Open 6–10 am only', segment: 'expiring7', channels: ['WHATSAPP', 'IN_APP'], scheduledFor: future }).expect(201)
    expect(s.body).toMatchObject({ status: 'SCHEDULED', branchId: 'b-gok', segment: 'expiring7' })

    prisma.broadcast.updateMany.mockResolvedValueOnce({ count: 1 })
    prisma.broadcast.findUniqueOrThrow.mockResolvedValueOnce({ id: 'bc1', segment: 'all', branchId: null, channels: ['IN_APP'], title: 'Hi', body: 'Hello all', promo: false })
    prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }, { id: 'u2' }])
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', name: 'A', devices: [], consents: [] })
    prisma.notification.create.mockImplementation(async (a: unknown) => ({ id: 'n', ...(a as { data: object }).data }))
    prisma.broadcast.update.mockImplementationOnce(async (a: unknown) => ({ id: 'bc1', status: 'SENT', ...(a as { data: object }).data }))
    const now = await http().post('/api/notifications/broadcasts').set(auth(owner)).send({ title: 'Hi', body: 'Hello all', segment: 'all', channels: ['IN_APP'] }).expect(201)
    expect(now.body).toMatchObject({ audience: 2, delivered: { IN_APP: 2 } })
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ role: 'MEMBER', deletedAt: null }) }))
    // a second dispatch of the same row is a no-op
    prisma.broadcast.updateMany.mockResolvedValueOnce({ count: 0 })
    prisma.broadcast.findMany.mockResolvedValueOnce([{ id: 'bc1' }])
    expect((await http().post('/api/notifications/broadcasts/run-due').set(auth(owner)).expect(201)).body).toEqual({ sent: 0 })
  })

  it('promotional notifications skip members without marketing consent', async () => {
    prisma.broadcast.updateMany.mockResolvedValueOnce({ count: 1 })
    prisma.broadcast.findUniqueOrThrow.mockResolvedValueOnce({ id: 'bc2', segment: 'all', branchId: null, channels: ['IN_APP'], title: 'Sale', body: '15 % off', promo: true })
    prisma.broadcast.create.mockImplementationOnce(async (a: unknown) => ({ id: 'bc2', ...(a as { data: object }).data }))
    prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }, { id: 'u2' }])
    prisma.user.findUnique.mockImplementation(async (a: unknown) => ((a as { where: { id: string } }).where.id === 'u1'
      ? { id: 'u1', name: 'A', devices: [], consents: [{ kind: 'MARKETING', granted: true }] }
      : { id: 'u2', name: 'B', devices: [], consents: [] }))
    prisma.broadcast.update.mockImplementationOnce(async (a: unknown) => ({ id: 'bc2', ...(a as { data: object }).data }))
    const r = await http().post('/api/notifications/broadcasts').set(auth(owner)).send({ title: 'Sale', body: '15 % off', segment: 'all', channels: ['IN_APP'], promo: true }).expect(201)
    expect(r.body.delivered).toMatchObject({ IN_APP: 1, skipped: 1 })
  })

  // ---------------------------------------------------------------- dietitian
  it('dietitians see only their assigned members and write safe plans', async () => {
    await http().get('/api/dietitian/members/m-asha/meals').set(auth(dietitian)).expect(403)
    prisma.mealLog.findMany.mockResolvedValueOnce([])
    await http().get('/api/dietitian/members/m-rahul/meals').set(auth(dietitian)).expect(200)
    const plan = { memberId: 'm-rahul', title: 'Office-day plan', kcal: 2100, protein: 150, content: 'Breakfast: 2 idli, sambar, 2 boiled eggs. Lunch: 2 jolada rotti, dal, palya.' }
    await http().post('/api/dietitian/plans').set(auth(dietitian)).send({ ...plan, kcal: 1000 }).expect(400)
    await http().post('/api/dietitian/plans').set(auth(dietitian)).send({ ...plan, content: plan.content + ' Take metformin 500 mg after lunch.' }).expect(400)
    await http().post('/api/dietitian/plans').set(auth(dietitian)).send({ ...plan, memberId: 'm-asha' }).expect(403)
    prisma.dietitianPlan.create.mockImplementationOnce(async (a: unknown) => ({ id: 'dp1', ...(a as { data: object }).data }))
    const r = await http().post('/api/dietitian/plans').set(auth(dietitian)).send(plan).expect(201)
    expect(r.body).toMatchObject({ memberId: 'm-rahul', dietitianId: 'u-shweta', kcal: 2100 })
    await http().post('/api/dietitian/plans').set(auth(member)).send(plan).expect(403)
    await http().post('/api/dietitian/plans').set(auth(trainer)).send(plan).expect(403)
  })

  it('dietitians cannot use trainer / admin surfaces', async () => {
    await http().get('/api/members').set(auth(dietitian)).expect(403)
    await http().get('/api/notifications/broadcasts').set(auth(dietitian)).expect(403)
    await http().get('/api/stories/pending').set(auth(dietitian)).expect(403)
  })

  // ---------------------------------------------------------------- privacy
  it('account deletion needs the typed DELETE and anonymises the user', async () => {
    await http().delete('/api/privacy/account').set(auth(member)).send({ confirm: 'yes' }).expect(400)
    prisma.progressPhoto.findMany.mockResolvedValueOnce([])
    const r = await http().delete('/api/privacy/account').set(auth(member)).send({ confirm: 'DELETE' }).expect(200)
    expect(r.body.deleted).toBe(true)
    expect(prisma.bodyMetric.deleteMany).toHaveBeenCalledWith({ where: { memberId: 'm-rahul' } })
    expect(prisma.messageThread.deleteMany).toHaveBeenCalledWith({ where: { memberId: 'm-rahul' } })
    expect(prisma.payment.deleteMany).not.toHaveBeenCalled()
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u-rahul' }, data: expect.objectContaining({ name: 'Deleted member', phone: null, active: false, deletedAt: expect.any(Date) }) })
    // Every token of the deleted account stops working at once.
    await http().get('/api/auth/me').set(auth(member)).expect(401)
    await app.get(RedisService).del(revokedKey('u-rahul'))
  })

  it('a token issued before onboarding still erases the member profile', async () => {
    const early = tokenFor(app, { sub: 'u-early', role: 'MEMBER', memberId: undefined })
    prisma.memberProfile.findUnique.mockResolvedValueOnce({ id: 'm-early' })
    prisma.progressPhoto.findMany.mockResolvedValueOnce([])
    await http().delete('/api/privacy/account').set(auth(early)).send({ confirm: 'DELETE' }).expect(200)
    expect(prisma.mealLog.deleteMany).toHaveBeenCalledWith({ where: { memberId: 'm-early' } })
    await http().get('/api/auth/me').set(auth(early)).expect(401)
  })

  it('privacy centre lists consents with AI on and marketing off by default; export works', async () => {
    prisma.consentRecord.findMany.mockResolvedValueOnce([{ kind: 'PHOTOS', granted: false, createdAt: new Date() }])
    const c = await http().get('/api/privacy/consents').set(auth(member)).expect(200)
    expect(c.body).toMatchObject({ PHOTOS: { granted: false }, AI_PROCESSING: { granted: true }, MARKETING: { granted: false } })
    prisma.user.findUniqueOrThrow.mockResolvedValueOnce({ id: 'u-rahul', name: 'Rahul' })
    prisma.memberProfile.findUnique.mockResolvedValueOnce({ id: 'm-rahul', body: [] })
    prisma.waterLog.findMany.mockResolvedValueOnce([])
    const e = await http().get('/api/privacy/export').set(auth(member)).expect(200)
    expect(e.body).toMatchObject({ user: { id: 'u-rahul' }, member: { id: 'm-rahul' } })
  })

  // ---------------------------------------------------------------- AI consent + minors
  it('AI respects withdrawn AI consent and never drafts diet plans for under-18s', async () => {
    prisma.memberProfile.findUniqueOrThrow.mockResolvedValueOnce({ id: 'm-teen', isMinor: true, dob: null, guardianConsent: true, user: { lang: 'EN' }, body: [], programme: null })
    const minor = tokenFor(app, { sub: 'u-teen', role: 'MEMBER', branchId: 'b-vid', memberId: 'm-teen' })
    await http().post('/api/ai/plans/generate').set(auth(minor)).send({ kind: 'diet' }).expect(403)
    prisma.consentRecord.findFirst.mockResolvedValueOnce({ kind: 'AI_PROCESSING', granted: false })
    await http().post('/api/ai/complete').set(auth(member)).send({ task: 'chat', messages: [{ role: 'user', content: 'hi' }] }).expect(403)
  })

  // ---------------------------------------------------------------- stories
  it('stories need quote consent; trainers approve only their own members’; public list hides photos without consent', async () => {
    const story = { weeks: 12, beforeKg: 84, afterKg: 78, quote: 'Three strength days and jolada rotti did it for me.', consentPhotos: true }
    await http().post('/api/stories').set(auth(member)).send({ ...story, consentQuote: false }).expect(400)
    prisma.memberProfile.findUniqueOrThrow.mockResolvedValueOnce({ id: 'm-rahul', branchId: 'b-vid', goal: 'FAT_LOSS', user: { name: 'Rahul Hiremath', consents: [{ granted: false }] } })
    prisma.successStory.create.mockImplementationOnce(async (a: unknown) => ({ id: 'st1', ...(a as { data: object }).data }))
    const s = await http().post('/api/stories').set(auth(member)).send({ ...story, consentQuote: true }).expect(201)
    expect(s.body).toMatchObject({ displayName: 'Rahul H.', consentPhotos: false, consentQuote: true })

    prisma.successStory.findUnique.mockResolvedValue({ id: 'st1', member: { trainerId: 't-kiran', branchId: 'b-vid', userId: 'u-rahul' } })
    await http().patch('/api/stories/st1/review').set(auth(otherTrainer)).send({ status: 'APPROVED' }).expect(403)
    await http().patch('/api/stories/st1/review').set(auth(member)).send({ status: 'APPROVED' }).expect(403)
    prisma.successStory.update.mockResolvedValueOnce({ id: 'st1', status: 'APPROVED' })
    await http().patch('/api/stories/st1/review').set(auth(trainer)).send({ status: 'APPROVED' }).expect(200)

    prisma.successStory.findMany.mockResolvedValueOnce([
      { id: 'a', status: 'APPROVED', consentQuote: true, consentPhotos: false, beforePhotoId: 'p1', afterPhotoId: 'p2' },
      { id: 'b', status: 'APPROVED', consentQuote: true, consentPhotos: true, beforePhotoId: 'p3', afterPhotoId: 'p4' },
    ])
    const pub = await http().get('/api/stories').set(auth(other)).expect(200)
    expect(pub.body[0].beforePhotoId).toBeUndefined()
    expect(pub.body[1].beforePhotoId).toBe('p3')
  })

  // ---------------------------------------------------------------- group activities
  it('RSVP fills places then the waitlist; cancelling promotes the first in line', async () => {
    prisma.groupEvent.findUnique.mockResolvedValue({ id: 'ev1', active: true, capacity: 2, title: 'Sunday run club', startsAt: new Date(Date.now() + 86_400_000) })
    prisma.eventRsvp.findUnique.mockResolvedValueOnce(null)
    prisma.eventRsvp.count.mockResolvedValueOnce(2)
    expect((await http().post('/api/events/ev1/rsvp').set(auth(member)).expect(201)).body).toEqual({ status: 'WAITLIST', already: false })
    prisma.eventRsvp.findUnique.mockResolvedValueOnce(null)
    prisma.eventRsvp.count.mockResolvedValueOnce(1)
    expect((await http().post('/api/events/ev1/rsvp').set(auth(other)).expect(201)).body).toEqual({ status: 'GOING', already: false })

    prisma.eventRsvp.findUnique.mockResolvedValueOnce({ status: 'GOING' })
    prisma.eventRsvp.findFirst.mockResolvedValueOnce({ memberId: 'm-asha', status: 'WAITLIST' })
    const c = await http().delete('/api/events/ev1/rsvp').set(auth(member)).expect(200)
    expect(c.body).toEqual({ cancelled: true, promoted: true })
    expect(prisma.eventRsvp.update).toHaveBeenCalledWith({ where: { eventId_memberId: { eventId: 'ev1', memberId: 'm-asha' } }, data: { status: 'GOING' } })
    await http().post('/api/events').set(auth(member)).send({ kind: 'run', title: 'Run', startsAt: new Date(Date.now() + 86_400_000).toISOString(), place: 'Unkal Lake', capacity: 10 }).expect(403)
  })

  // ---------------------------------------------------------------- body composition
  it('body composition is optional and range-checked', async () => {
    prisma.memberProfile.findUniqueOrThrow.mockResolvedValue({ id: 'm-rahul', gender: 'male', heightCm: 176 })
    prisma.bodyMetric.upsert.mockImplementation(async (a: unknown) => ({ id: 'bm', ...(a as { create: object }).create }))
    await http().post('/api/progress').set(auth(member)).send({ date: '2026-12-09', weightKg: 81, muscleKg: 95 }).expect(400)
    await http().post('/api/progress').set(auth(member)).send({ date: '2026-12-09', weightKg: 81, visceralFat: 70 }).expect(400)
    const ok = await http().post('/api/progress').set(auth(member)).send({ date: '2026-12-09', weightKg: 81, muscleKg: 33.9, visceralFat: 9 }).expect(201)
    expect(ok.body).toMatchObject({ muscleKg: 33.9, visceralFat: 9 })
    await http().post('/api/progress').set(auth(member)).send({ date: '2026-12-09', weightKg: 81 }).expect(201)
  })
})
