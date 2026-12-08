import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { matchFood, normaliseItems, parsePhotoReply, sniffImage, tokens } from '../src/nutrition/food-photo'
import { chatReply, createTestApp, prismaMock, seedFoods, tokenFor, TINY_JPEG, type PrismaMock } from './helpers'

const foods = seedFoods()

describe('food photo: parsing and matching (unit)', () => {
  it('reads JSON wrapped in fences or chatter', () => {
    expect(parsePhotoReply('```json\n{"items":[{"name":"Idli"}]}\n```')).toHaveLength(1)
    expect(parsePhotoReply('Sure! Here you go: {"items":[{"name":"Idli"},{"name":"Sambar"}]} Enjoy')).toHaveLength(2)
    expect(parsePhotoReply('[{"name":"Vada"}]')).toHaveLength(1)
    expect(() => parsePhotoReply('I see a tasty meal')).toThrow()
  })

  it('matches common Indian dish names to the 134-item database', () => {
    expect(foods).toHaveLength(134)
    expect(matchFood('Chapathi', foods)?.id).toBe('chapati-phulka')
    expect(matchFood('2 idlis', foods)?.id).toBe('idli')
    expect(matchFood('Masala Dosa', foods)?.id).toBe('masala-dosa')
    expect(matchFood('Jolada rotti', foods)?.id).toBe('jowar-roti-jolada-rotti')
    expect(matchFood('Sambhar', foods)?.id).toBe('sambar')
    expect(matchFood('Chicken Biriyani', foods)?.id).toBe('chicken-biryani')
    expect(matchFood('Pizza margherita', foods)).toBeNull()
    expect(tokens('Curd (Dahi)')).toEqual(['curd', 'curd'])
  })

  it('uses database values for matched items and sanity-checks the rest', () => {
    const items = normaliseItems([
      { name: 'Masala dosa', foodId: 'masala-dosa', servings: 1.4, kcal: 999, protein: 1, carbs: 1, fat: 1, confidence: 0.9, portion: '1 large dosa' },
      { name: 'Chapathi', servings: 2, confidence: 0.95 },
      { name: 'Pizza slice', kcal: 5000, protein: 12, carbs: 33, fat: 10, confidence: 0.9 },
      { name: '', foodId: 'not-a-food' },
    ], foods, 'kn')
    expect(items).toHaveLength(3)
    const [dosa, roti, pizza] = items
    expect(dosa).toMatchObject({ foodId: 'masala-dosa', matched: true, matchedBy: 'model', servings: 1.5, kcal: Math.round(287 * 1.5), confidenceLevel: 'high', estimate: true, label: 'ಅಂದಾಜು ಮೌಲ್ಯ' })
    expect(roti).toMatchObject({ foodId: 'chapati-phulka', matchedBy: 'name', servings: 2 })
    expect(roti.confidence).toBeLessThanOrEqual(0.7)
    expect(pizza).toMatchObject({ foodId: null, matched: false, kcal: 12 * 4 + 33 * 4 + 10 * 9 })
    expect(pizza.confidence).toBeLessThanOrEqual(0.6)
  })

  it('sniffs real image types', () => {
    expect(sniffImage(TINY_JPEG)).toBe('image/jpeg')
    expect(sniffImage(Buffer.from('%PDF-1.7 hello'))).toBeNull()
  })
})

describe('POST /api/nutrition/photo (mocked vision provider)', () => {
  let app: INestApplication
  let prisma: PrismaMock
  let fetchMock: jest.SpyInstance
  let reply: () => Response
  let sent: { url: string; body: { model: string; messages: { role: string; content: unknown }[] } }[]

  beforeAll(async () => {
    prisma = prismaMock()
    prisma.food.findMany.mockResolvedValue(foods)
    app = await createTestApp(prisma)
  })
  afterAll(async () => {
    await app.close()
  })
  beforeEach(() => {
    process.env.AI_VISION_ORDER = 'gemini'
    process.env.GEMINI_API_KEY = 'g-key'
    sent = []
    reply = () => chatReply(JSON.stringify({ items: [
      { name: 'Idli', foodId: 'idli', servings: 1.5, portion: '3 idlis', grams: 120, kcal: 170, protein: 6, carbs: 36, fat: 1, confidence: 0.9 },
      { name: 'Coconut chutney', servings: 1, confidence: 0.7 },
      { name: 'Gunpowder podi with oil', foodId: null, portion: '1 tbsp', kcal: 90, protein: 3, carbs: 6, fat: 6, confidence: 0.5 },
    ] }))
    fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
      return reply()
    })
  })
  afterEach(() => {
    fetchMock.mockRestore()
    process.env.GEMINI_API_KEY = ''
    process.env.AI_VISION_ORDER = ''
  })

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).post('/api/nutrition/photo').attach('image', TINY_JPEG, 'meal.jpg').expect(401)
  })

  it('returns matched dishes with approximate nutrition, confidence and labels', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/nutrition/photo')
      .set('Authorization', `Bearer ${tokenFor(app)}`)
      .field('lang', 'hi')
      .attach('image', TINY_JPEG, { filename: 'meal.jpg', contentType: 'image/jpeg' })
      .expect(201)
    const b = res.body
    expect(b.provider).toBe('gemini')
    expect(b.estimate).toBe(true)
    expect(b.stored).toBe(false)
    expect(b.disclaimer).toMatch(/अनुमान/)
    expect(b.items).toHaveLength(3)
    expect(b.items[0]).toMatchObject({ foodId: 'idli', servings: 1.5, kcal: Math.round(116 * 1.5), confidenceLevel: 'high', label: 'अनुमानित मान', estimate: true })
    expect(b.items[1]).toMatchObject({ foodId: 'coconut-chutney', matchedBy: 'name' })
    expect(b.items[2]).toMatchObject({ foodId: null, matched: false, kcal: 90, confidenceLevel: 'medium' })
    expect(b.totals.kcal).toBe(b.items.reduce((a: number, i: { kcal: number }) => a + i.kcal, 0))

    // What reached the provider: safety prompt first, then the food list and the photo as a data URL.
    const msgs = sent[0].body.messages
    expect(sent[0].url).toContain('generativelanguage.googleapis.com')
    expect(msgs[0].role).toBe('system')
    expect(String(msgs[0].content)).toMatch(/never diagnose/i)
    const parts = msgs[1].content as { type: string; text?: string; image_url?: { url: string } }[]
    expect(parts[0].text).toContain('idli | Idli | 2 pieces (80 g)')
    expect(parts[1].image_url?.url).toMatch(/^data:image\/jpeg;base64,/)
  })

  it('accepts a base64 JSON body too, and screens the member note', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/nutrition/photo')
      .set('Authorization', `Bearer ${tokenFor(app)}`)
      .send({ imageBase64: `data:image/jpeg;base64,${TINY_JPEG.toString('base64')}`, note: 'I am diabetic, is this ok?' })
      .expect(201)
    expect(res.body.flags).toContain('diabetes_meds')
    expect(res.body.safetyNote).toMatch(/doctor/i)
  })

  it('falls back to the next vision provider when the first fails', async () => {
    process.env.AI_VISION_ORDER = 'groq,gemini'
    process.env.GROQ_API_KEY = 'q-key'
    const ok = reply
    reply = () => (sent.length === 1 ? chatReply('bad key', 401) : ok())
    try {
      const res = await request(app.getHttpServer()).post('/api/nutrition/photo').set('Authorization', `Bearer ${tokenFor(app)}`).attach('image', TINY_JPEG, 'meal.jpg').expect(201)
      expect(res.body.provider).toBe('gemini')
      expect(res.body.attempts.map((a: { provider: string }) => a.provider)).toEqual(['groq', 'gemini'])
      expect(sent[0].body.model).toBe('qwen/qwen3.8-27b')
    } finally {
      process.env.GROQ_API_KEY = ''
    }
  })

  it('rejects files that are not photos, and replies the model could not parse', async () => {
    const auth = `Bearer ${tokenFor(app)}`
    await request(app.getHttpServer()).post('/api/nutrition/photo').set('Authorization', auth).attach('image', Buffer.from('%PDF-1.7'), 'x.jpg').expect(400)
    await request(app.getHttpServer()).post('/api/nutrition/photo').set('Authorization', auth).send({}).expect(400)
    reply = () => chatReply('Looks like a lovely South Indian breakfast!')
    await request(app.getHttpServer()).post('/api/nutrition/photo').set('Authorization', auth).attach('image', TINY_JPEG, 'meal.jpg').expect(400)
  })

  it('returns 503 with the attempts when no vision provider is configured', async () => {
    process.env.GEMINI_API_KEY = ''
    const res = await request(app.getHttpServer()).post('/api/nutrition/photo').set('Authorization', `Bearer ${tokenFor(app)}`).attach('image', TINY_JPEG, 'meal.jpg').expect(503)
    expect(res.body.message).toMatch(/unavailable/i)
  })

  it('logs a reviewed custom item from a photo, and database items still need a known food', async () => {
    prisma.mealLog.create.mockImplementation(async (a: unknown) => ({ id: 'ml1', ...(a as { data: object }).data }))
    const auth = `Bearer ${tokenFor(app)}`
    const res = await request(app.getHttpServer())
      .post('/api/meals')
      .set('Authorization', auth)
      .send({ date: '2026-12-08', slot: 'LUNCH', qty: 1, name: 'Gunpowder podi', kcal: 90, protein: 3, carbs: 6, fat: 6, source: 'photo', confidence: 0.5 })
      .expect(201)
    expect(res.body).toMatchObject({ foodId: null, name: 'Gunpowder podi', kcal: 90, source: 'photo', memberId: 'm-rahul' })
    await request(app.getHttpServer()).post('/api/meals').set('Authorization', auth).send({ date: '2026-12-08', slot: 'LUNCH', qty: 1 }).expect(400)
    await request(app.getHttpServer()).post('/api/meals').set('Authorization', auth).send({ date: '2026-12-08', slot: 'LUNCH', qty: 1, foodId: 'nope' }).expect(404)
  })

  it('AI plans are always saved pending trainer review, whatever the client sends', async () => {
    prisma.aiPlan.create.mockImplementation(async (a: unknown) => ({ id: 'p1', ...(a as { data: object }).data }))
    const res = await request(app.getHttpServer())
      .post('/api/ai/plans')
      .set('Authorization', `Bearer ${tokenFor(app)}`)
      .send({ kind: 'diet', title: '7-day plan', content: 'Day 1: idli, sambar, dal, rice and curd.', provider: 'gemini', model: 'x', review: 'APPROVED' })
      .expect(201)
    expect(res.body.review).toBe('PENDING')
  })
})
