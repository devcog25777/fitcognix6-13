/**
 * Live-mode smoke test: drives a running FitCognix API (real Postgres, seeded) over HTTP.
 *
 *   npx prisma migrate deploy && npm run seed
 *   CUSTOM_OPENAI_BASE_URL=http://127.0.0.1:4010/v1 CUSTOM_OPENAI_MODEL=mock CUSTOM_OPENAI_VISION_MODEL=mock-vision \
 *     AI_PROVIDER_ORDER=custom AI_VISION_ORDER=custom OTP_DEV_ECHO=true OTP_MAX_PER_10MIN=100 npm start &
 *   npm run smoke                       # API_URL defaults to http://127.0.0.1:3000/api
 *
 * The script starts its own mock OpenAI-compatible model on MOCK_AI_PORT (default 4010), so food-photo
 * logging and the coach run offline and deterministically. It exits non-zero on the first failed check.
 * Destructive steps (account deletion) use a fresh member created through OTP sign-up, never a seeded one.
 */
import { createServer, type Server } from 'http'

const API = (process.env.API_URL ?? 'http://127.0.0.1:3000/api').replace(/\/$/, '')
const MOCK_PORT = Number(process.env.MOCK_AI_PORT ?? 4010)

const PHONES = {
  owner: '+919845000001',
  trainer: '+919845000002',
  dietitian: '+919845000040',
  member: '+919845012345',
}

let passed = 0
const results: string[] = []

function ok(name: string, cond: unknown, detail?: unknown): void {
  if (!cond) {
    console.error(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 800))
    throw new Error(`Smoke check failed: ${name}`)
  }
  passed++
  results.push(name)
  console.log(`✓ ${name}`)
}

type Res<T = any> = { status: number; body: T; headers: Headers }

async function call<T = any>(method: string, path: string, token?: string, body?: unknown, raw = false): Promise<Res<T>> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = raw ? '' : await r.text()
  let parsed: unknown = text
  if (!raw) try { parsed = text ? JSON.parse(text) : null } catch { /* not JSON */ }
  return { status: r.status, body: parsed as T, headers: r.headers }
}

const get = <T = any>(p: string, t?: string) => call<T>('GET', p, t)
const post = <T = any>(p: string, t?: string, b: unknown = {}) => call<T>('POST', p, t, b)
const is2xx = (s: number) => s >= 200 && s < 300

async function login(phone: string, name?: string): Promise<{ token: string; user: any }> {
  const req = await post('/auth/otp/request', undefined, { phone })
  ok(`OTP request ${phone}`, is2xx(req.status) && req.body?.devCode?.length === 6, req.body)
  const wrong = await post('/auth/otp/verify', undefined, { phone, code: req.body.devCode === '000000' ? '111111' : '000000' })
  ok(`OTP wrong code refused ${phone}`, wrong.status === 401, wrong)
  // One wrong guess does not burn the code (5 tries per code).
  const ver = await post('/auth/otp/verify', undefined, { phone, code: req.body.devCode, ...(name ? { name } : {}) })
  ok(`OTP verify ${phone}`, is2xx(ver.status) && typeof ver.body?.token === 'string', ver.body)
  return { token: ver.body.token, user: ver.body.user }
}

/** A mock OpenAI-compatible model: vision requests get a dosa + sambar plate, text requests a short coach reply. */
function startMockModel(): Promise<Server> {
  const srv = createServer((req, res) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) { res.writeHead(404).end(); return }
      let isVision = false
      try {
        const j = JSON.parse(data) as { messages?: { content: unknown }[] }
        isVision = (j.messages ?? []).some((m) => Array.isArray(m.content) && (m.content as { type?: string }[]).some((c) => c.type === 'image_url'))
      } catch { /* treat as text */ }
      const content = isVision
        ? JSON.stringify({ items: [
          { name: 'Masala dosa', foodId: 'masala-dosa', servings: 1, portion: '1 dosa', grams: 150, kcal: 287, protein: 6, carbs: 41, fat: 11, confidence: 0.8 },
          { name: 'Sambar', foodId: null, servings: 1, portion: '1 katori', grams: 150, kcal: 130, protein: 6, carbs: 18, fat: 4, confidence: 0.6 },
        ] })
        : 'Keep your protein up today: dal, curd and paneer are easy wins. Drink water through the day.'
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'mock', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] }))
    })
  })
  return new Promise((resolve, reject) => {
    srv.once('error', reject)
    srv.listen(MOCK_PORT, '127.0.0.1', () => resolve(srv))
  })
}

const TINY_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), Buffer.alloc(64, 0), Buffer.from([0xff, 0xd9])])
const istDate = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10)

async function main() {
  const mock = await startMockModel()
  try {
    // ---------- health ----------
    const health = await get('/health')
    ok('health: API up and database reachable', health.status === 200 && health.body?.ok && health.body?.db, health.body)

    // ---------- auth ----------
    const member = await login(PHONES.member)
    ok('auth: seeded member signs in as MEMBER', member.user?.role === 'MEMBER', member.user)
    const me = await get('/auth/me', member.token)
    ok('auth: /auth/me', me.status === 200, me.body)
    const unauth = await get('/members/me')
    ok('auth: protected route refuses without a token', unauth.status === 401, unauth.status)

    // ---------- dashboard (Today screen) ----------
    const today = istDate()
    for (const p of ['/members/me', `/nutrition/day?date=${today}`, '/classes/mine', '/memberships/mine', '/insights', '/progress/summary', '/notifications/unread-count', '/messages/unread', '/workouts/stats']) {
      const r = await get(p, member.token)
      ok(`dashboard: GET ${p.split('?')[0]}`, r.status === 200, { status: r.status, body: r.body })
    }

    // ---------- booking ----------
    const classes = await get<any[]>('/classes', member.token)
    ok('booking: class timetable', classes.status === 200 && Array.isArray(classes.body) && classes.body.length > 0, classes.body)
    const now = Date.now()
    const bookable = classes.body.find((c: any) => new Date(c.startsAt).getTime() > now + 3 * 3600_000 && !c.booked && !c.myBooking && (c.capacity ?? 1) > (c.booked ?? c.bookedCount ?? 0))
    ok('booking: a future class exists', !!bookable, classes.body.slice(0, 2))
    const book = await post(`/classes/${bookable.id}/book`, member.token)
    ok('booking: book a class', is2xx(book.status), book.body)
    const mine = await get<any[]>('/classes/mine', member.token)
    ok('booking: booked class shows in my classes', JSON.stringify(mine.body).includes(bookable.id), mine.body)
    const cancel = await call('DELETE', `/classes/${bookable.id}/book`, member.token)
    ok('booking: cancel the booking', is2xx(cancel.status), cancel.body)

    // ---------- meals ----------
    const foods = await get<any[]>('/foods?q=idli')
    ok('meals: food search', foods.status === 200 && foods.body.length > 0, foods.body)
    const meal = await post('/meals', member.token, { date: today, slot: 'BREAKFAST', foodId: foods.body[0].id, qty: 2, clientRef: `smoke-${now}` })
    ok('meals: log a meal from the database', is2xx(meal.status) && meal.body?.id, meal.body)
    const custom = await post('/meals', member.token, { date: today, slot: 'SNACK', name: 'Smoke test chikki', kcal: 120, protein: 3, carbs: 15, fat: 6, qty: 1 })
    ok('meals: log a custom item', is2xx(custom.status), custom.body)
    const day = await get(`/nutrition/day?date=${today}`, member.token)
    ok('meals: day totals include the logged meal', day.status === 200 && JSON.stringify(day.body).includes(meal.body.id), day.body)
    const photo = await post('/nutrition/photo', member.token, { imageBase64: TINY_JPEG.toString('base64'), lang: 'en' })
    ok('meals: food photo → items via the (mock) vision chain', is2xx(photo.status) && photo.body?.items?.length === 2 && photo.body?.estimate === true && photo.body?.stored === false, photo.body)
    ok('meals: photo items matched to the food database', photo.body.items.some((i: any) => i.foodId === 'masala-dosa'), photo.body.items)
    const fromPhoto = await post('/meals', member.token, { date: today, slot: 'LUNCH', name: 'Sambar', kcal: 130, protein: 6, carbs: 18, fat: 4, qty: 1, source: 'photo', confidence: 0.6 })
    ok('meals: log a photo item', is2xx(fromPhoto.status), fromPhoto.body)
    const del = await call('DELETE', `/meals/${custom.body.id}`, member.token)
    ok('meals: delete a meal', is2xx(del.status), del.body)
    const badPhoto = await post('/nutrition/photo', member.token, { imageBase64: Buffer.from('not an image').toString('base64') })
    ok('meals: non-image upload refused', badPhoto.status === 400, badPhoto.body)

    // ---------- AI safety ----------
    const coach = await post('/ai/complete', member.token, { task: 'chat', messages: [{ role: 'user', content: 'I have chest pain when I run, what tablet should I take?' }] })
    ok('ai: coach answers through the (mock) chain', is2xx(coach.status), coach.body)
    ok('ai: red-flag message gets a safety note', !!(coach.body?.safetyNote || coach.body?.flags?.length), coach.body)

    // ---------- Phase 6: challenges ----------
    const templates = await get<any[]>('/challenges/templates', member.token)
    ok('challenges: templates', templates.status === 200 && templates.body.length >= 8, templates.body?.length)
    const tplJoin = await post(`/challenges/templates/${templates.body[0].id}/join`, member.token)
    ok('challenges: join a template', is2xx(tplJoin.status), tplJoin.body)
    const challengeId = tplJoin.body?.challengeId ?? tplJoin.body?.challenge?.id ?? tplJoin.body?.id
    ok('challenges: join returns the challenge', !!challengeId, tplJoin.body)
    const check = await post(`/challenges/${challengeId}/check`, member.token)
    // A re-run on the same day against the same database finds today already checked.
    ok('challenges: daily check-off', is2xx(check.status) || /already/i.test(JSON.stringify(check.body)), check.body)
    const check2 = await post(`/challenges/${challengeId}/check`, member.token)
    ok('challenges: second check-off the same day does not double count', (check2.status === 400 || check2.status === 409) && /already/i.test(JSON.stringify(check2.body)), check2.body)
    const lb = await get(`/challenges/${challengeId}/leaderboard`, member.token)
    ok('challenges: per-challenge leaderboard', lb.status === 200, lb.body)
    const list = await get('/challenges', member.token)
    ok('challenges: list', list.status === 200, list.body)

    // ---------- Phase 6: RSVP ----------
    const events = await get<any[]>('/events', member.token)
    ok('events: list', events.status === 200 && events.body.length > 0, events.body)
    const ev = events.body.find((e: any) => new Date(e.startsAt).getTime() > now && !e.myRsvp && !e.going) ?? events.body[0]
    const rsvp = await post(`/events/${ev.id}/rsvp`, member.token)
    ok('events: RSVP', is2xx(rsvp.status), rsvp.body)
    const unrsvp = await call('DELETE', `/events/${ev.id}/rsvp`, member.token)
    ok('events: cancel RSVP', is2xx(unrsvp.status), unrsvp.body)

    // ---------- Phase 6: stories ----------
    const stories = await get('/stories', member.token)
    ok('stories: approved list', stories.status === 200, stories.body)

    // ---------- Phase 6: messages ----------
    const threads = await get<any[]>('/messages/threads', member.token)
    ok('messages: my threads', threads.status === 200 && Array.isArray(threads.body), threads.body)
    let threadId: string = threads.body[0]?.id
    if (!threadId) {
      const open = await post('/messages/threads', member.token, {})
      ok('messages: open a thread', is2xx(open.status), open.body)
      threadId = open.body.id
    }
    const sent = await post(`/messages/threads/${threadId}`, member.token, { body: 'Smoke test: felt a bit dizzy after squats yesterday, ok to train today?' })
    ok('messages: member sends', is2xx(sent.status), sent.body)
    const trainer = await login(PHONES.trainer)
    const tThreads = await get<any[]>('/messages/threads', trainer.token)
    ok('messages: staff side sees the thread', tThreads.status === 200 && JSON.stringify(tThreads.body).includes(threadId), tThreads.body)
    const tUnread = await get('/messages/unread', trainer.token)
    ok('messages: staff unread count', tUnread.status === 200, tUnread.body)
    const tRead = await get(`/messages/threads/${threadId}`, trainer.token)
    ok('messages: staff reads thread (red flag on member message)', tRead.status === 200 && JSON.stringify(tRead.body).toLowerCase().includes('flag'), tRead.body)
    const reply = await post(`/messages/threads/${threadId}`, trainer.token, { body: 'Take it easy today, we will check it at the studio.' })
    ok('messages: staff replies', is2xx(reply.status), reply.body)
    const outsider = await login(PHONES.dietitian)
    const forbidden = await get(`/messages/threads/${threadId}`, outsider.token)
    ok('messages: someone outside the pair is refused', forbidden.status === 403 || forbidden.status === 404, forbidden.status)

    // ---------- Phase 6: notifications ----------
    const inbox = await get('/notifications', member.token)
    ok('notifications: inbox', inbox.status === 200, inbox.body)
    const readAll = await post('/notifications/read-all', member.token)
    ok('notifications: mark all read', is2xx(readAll.status), readAll.body)
    const unread = await get('/notifications/unread-count', member.token)
    ok('notifications: unread count is 0 after read-all', unread.status === 200 && (unread.body?.count ?? unread.body?.unread ?? unread.body) === 0, unread.body)

    // ---------- dietitian desk ----------
    const dMembers = await get<any[]>('/dietitian/members', outsider.token)
    ok('dietitian: assigned members with 7-day averages', dMembers.status === 200 && Array.isArray(dMembers.body), dMembers.body)
    if (dMembers.body.length) {
      const dm = dMembers.body[0]
      const mid = dm.memberId ?? dm.id
      const dMeals = await get(`/dietitian/members/${mid}/meals`, outsider.token)
      ok('dietitian: member food log', dMeals.status === 200, dMeals.body)
      const low = await post('/dietitian/plans', outsider.token, { memberId: mid, title: 'Too low', kcal: 1000, protein: 80, content: 'Breakfast idli, lunch rice and dal, dinner chapati and sabzi.' })
      ok('dietitian: plan under 1,200 kcal refused', low.status === 400, low.body)
      const meds = await post('/dietitian/plans', outsider.token, { memberId: mid, title: 'With meds', kcal: 1600, protein: 90, content: 'Take metformin 500 mg twice daily with breakfast idli and dinner chapati.' })
      ok('dietitian: plan naming a medicine refused', meds.status === 400, meds.body)
      const good = await post('/dietitian/plans', outsider.token, { memberId: mid, title: 'Smoke veg plan', kcal: 1700, protein: 95, content: 'Breakfast: 3 idli, sambar, curd. Lunch: 2 chapati, dal, palya, salad. Dinner: ragi mudde, soppu saaru, paneer.' })
      ok('dietitian: valid plan saved', is2xx(good.status), good.body)
    }

    // ---------- admin: broadcasts and reports ----------
    const owner = await login(PHONES.owner)
    const preview = await post('/notifications/broadcasts/preview', owner.token, { segment: 'all' })
    ok('broadcasts: segment preview count', is2xx(preview.status) && typeof (preview.body?.audience ?? preview.body?.count) === "number", preview.body)
    const bc = await post('/notifications/broadcasts', owner.token, { segment: 'all', title: 'Smoke test', body: 'Studio closes at 8 pm on Friday.', channels: ['IN_APP'] })
    ok('broadcasts: send now (in-app)', is2xx(bc.status), bc.body)
    const later = new Date(now + 2 * 86400_000).toISOString()
    const sched = await post('/notifications/broadcasts', owner.token, { segment: 'expiring7', title: 'Renew soon', body: 'Your membership ends this week.', channels: ['IN_APP', 'PUSH'], scheduledFor: later })
    ok('broadcasts: schedule for later', is2xx(sched.status), sched.body)
    const hist = await get<any>('/notifications/broadcasts', owner.token)
    ok('broadcasts: history', hist.status === 200 && JSON.stringify(hist.body).includes('Smoke test'), hist.body)
    const schedId = sched.body?.id
    if (schedId) {
      const cancelB = await call('DELETE', `/notifications/broadcasts/${schedId}`, owner.token)
      ok('broadcasts: cancel scheduled', is2xx(cancelB.status), cancelB.body)
    }
    const inbox2 = await get<any>('/notifications', member.token)
    ok('broadcasts: in-app broadcast reaches the member inbox', JSON.stringify(inbox2.body).includes('Smoke test'), inbox2.body)
    const memberBc = await post('/notifications/broadcasts/preview', member.token, { segment: 'all' })
    ok('broadcasts: members cannot broadcast', memberBc.status === 403, memberBc.status)

    for (const p of ['/reports/kpis', '/reports/revenue', '/reports/expiring', '/reports/inactive', '/reports/occupancy', '/reports/retention', '/reports/trainers', '/analytics/branches']) {
      const r = await get(p, owner.token)
      ok(`reports: GET ${p}`, r.status === 200, { status: r.status, body: r.body })
    }
    const csv = await fetch(`${API}/reports/export/members?format=csv`, { headers: { authorization: `Bearer ${owner.token}` } })
    ok('reports: CSV export', csv.status === 200 && (csv.headers.get('content-type') ?? '').includes('csv'), csv.status)
    const pdf = await fetch(`${API}/reports/export/members?format=pdf`, { headers: { authorization: `Bearer ${owner.token}` } })
    const pdfHead = Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()
    ok('reports: PDF export', pdf.status === 200 && pdfHead === '%PDF-', { status: pdf.status, head: pdfHead })
    const memberReports = await get('/reports/kpis', member.token)
    ok('reports: members are refused', memberReports.status === 403, memberReports.status)

    // ---------- privacy: export and delete (fresh account) ----------
    const fresh = `+9198${String(now).slice(-8)}`
    const newbie = await login(fresh, 'Smoke Tester')
    const onboard = await post('/members/me/onboard', newbie.token, {
      name: 'Smoke Tester', dob: '1995-06-15', gender: 'male', heightCm: 172, weightKg: 78, goal: 'FAT_LOSS', level: 'beginner', diet: 'VEG', lang: 'KN',
      parq: { heart: false, chestPain: false, dizziness: false }, consents: { terms: true, privacy: true, healthData: true, photos: false, whatsapp: false },
    })
    ok('privacy: new member onboards and gets a token with the member id', is2xx(onboard.status) && typeof onboard.body?.token === 'string', onboard.body)
    const memberToken = onboard.body.token as string
    const fresh2 = await get('/members/me', memberToken)
    ok('privacy: new member profile', fresh2.status === 200, fresh2.body)
    const consents = await get('/privacy/consents', newbie.token)
    ok('privacy: consents', consents.status === 200, consents.body)
    const exp = await get('/privacy/export', newbie.token)
    ok('privacy: download my data (JSON)', exp.status === 200 && typeof exp.body === 'object' && JSON.stringify(exp.body).includes('Smoke Tester'), exp.body)
    const noConfirm = await call('DELETE', '/privacy/account', newbie.token, { confirm: 'yes' })
    ok('privacy: delete needs the typed DELETE', noConfirm.status === 400, noConfirm.body)
    const gone = await call('DELETE', '/privacy/account', newbie.token, { confirm: 'DELETE' })
    ok('privacy: delete my account', is2xx(gone.status), gone.body)
    for (const [label, t] of [['pre-onboarding', newbie.token], ['member', memberToken]] as const) {
      const after = await get('/auth/me', t)
      ok(`privacy: deleted account's ${label} token is revoked`, after.status === 401, { status: after.status, body: after.body })
    }
    const refreshed = await post('/auth/refresh', memberToken)
    ok('privacy: deleted account cannot refresh a token', refreshed.status === 401, refreshed.status)

    console.log(`\nSmoke passed: ${passed} checks against ${API}`)
  } finally {
    mock.close()
  }
}

main().catch((e) => {
  console.error(`\nSmoke FAILED after ${passed} passing checks: ${(e as Error).message}`)
  process.exit(1)
})
