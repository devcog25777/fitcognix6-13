import { ServiceUnavailableException } from '@nestjs/common'
import { AiService, classify } from '../../src/ai/ai.service'
import { DEFAULT_ORDER, DEFAULT_VISION_ORDER, loadProviders, loadVisionProviders } from '../../src/ai/providers'
import { SAFETY_SYSTEM } from '../../src/ai/safety'
import { RedisService } from '../../src/common/redis.service'
import type { SettingsService } from '../../src/common/settings.service'
import { chatReply, prismaMock } from '../helpers'

const HOSTS: Record<string, string> = {
  'generativelanguage.googleapis.com': 'gemini',
  'api.groq.com': 'groq',
  'openrouter.ai': 'openrouter',
  'api.cerebras.ai': 'cerebras',
  'api.mistral.ai': 'mistral',
  'localhost:11434': 'ollama',
}
const providerOf = (url: string) => HOSTS[new URL(url).host] ?? new URL(url).host

function settings(values: Record<string, unknown> = {}): SettingsService {
  return { get: jest.fn(async (k: string, fb: unknown) => (k in values ? values[k] : fb)), set: jest.fn() } as unknown as SettingsService
}

describe('AI provider fallback chain', () => {
  let fetchMock: jest.SpyInstance
  let calls: { provider: string; body: { model: string; messages: { role: string; content: unknown }[] } }[]
  let script: Record<string, () => Response>

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'g-key'
    process.env.GROQ_API_KEY = 'q-key'
    process.env.OPENROUTER_API_KEY = 'o-key'
    process.env.CEREBRAS_API_KEY = 'c-key'
    calls = []
    script = {}
    fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
      const provider = providerOf(String(input))
      calls.push({ provider, body: JSON.parse(String(init?.body)) })
      return (script[provider] ?? (() => chatReply(`hello from ${provider}`)))()
    })
  })
  afterEach(() => {
    fetchMock.mockRestore()
    for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'CEREBRAS_API_KEY', 'AI_PROVIDER_ORDER', 'AI_VISION_ORDER', 'OLLAMA_BASE_URL']) process.env[k] = ''
  })

  const service = (s = settings()) => new AiService(new RedisService(), prismaMock() as never, s)

  it('default order puts free providers first and keeps paid ones last', () => {
    const ids = DEFAULT_ORDER.split(',')
    expect(ids.slice(0, 3)).toEqual(['gemini', 'groq', 'openrouter'])
    expect(ids.indexOf('openai')).toBeGreaterThan(ids.indexOf('ollama'))
    expect(loadProviders().map((p) => p.id)).toEqual(['gemini', 'groq', 'openrouter', 'cerebras', 'pollinations'])
  })

  it('moves down the chain on rate-limit and auth errors, then cools the failed ones down', async () => {
    script.gemini = () => chatReply('slow down', 429, { 'retry-after': '20' })
    script.groq = () => chatReply('invalid api key', 401)
    const ai = service()
    const r = await ai.complete('chat', [{ role: 'user', content: 'Best post-workout snack?' }])
    expect(r.provider).toBe('openrouter')
    expect(r.attempts.map((a) => [a.provider, a.status])).toEqual([['gemini', 'rate_limited'], ['groq', 'auth'], ['openrouter', 'ok']])

    calls = []
    const again = await ai.complete('chat', [{ role: 'user', content: 'And before?' }])
    expect(again.provider).toBe('openrouter')
    expect(calls.map((c) => c.provider)).toEqual(['openrouter'])
  })

  it('treats quota and 402 responses as out of credits', async () => {
    script.gemini = () => chatReply('You exceeded your current quota', 429)
    script.groq = () => chatReply('payment required', 402)
    const r = await service().complete('chat', [{ role: 'user', content: 'hi' }])
    expect(r.attempts.slice(0, 2).map((a) => a.status)).toEqual(['no_credits', 'no_credits'])
    expect(classify(503, 'down', null).status).toBe('error')
    expect(classify(429, 'busy', '5').cooldownMs).toBe(5000)
  })

  it('treats network failures and empty answers as failures too', async () => {
    script.gemini = () => {
      throw new TypeError('fetch failed')
    }
    script.groq = () => chatReply('   ')
    const r = await service().complete('chat', [{ role: 'user', content: 'hi' }])
    expect(r.attempts.map((a) => a.status)).toEqual(['unreachable', 'error', 'ok'])
  })

  it('follows AI_PROVIDER_ORDER, and the admin setting beats the env order', async () => {
    process.env.AI_PROVIDER_ORDER = 'cerebras,groq'
    expect((await service().complete('chat', [{ role: 'user', content: 'hi' }])).provider).toBe('cerebras')
    const admin = service(settings({ 'ai.order': ['groq', 'gemini'], 'ai.disabled': ['groq'] }))
    expect((await admin.complete('chat', [{ role: 'user', content: 'hi' }])).provider).toBe('gemini')
  })

  it('reports every attempt when the whole chain is down', async () => {
    process.env.AI_PROVIDER_ORDER = 'gemini,groq'
    script.gemini = () => chatReply('boom', 500)
    script.groq = () => chatReply('boom', 500)
    const err = await service().complete('chat', [{ role: 'user', content: 'I have chest pain' }]).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ServiceUnavailableException)
    const body = (err as ServiceUnavailableException).getResponse() as { attempts: unknown[]; safetyNote: string }
    expect(body.attempts).toHaveLength(2)
    expect(body.safetyNote).toMatch(/108/)
  })

  it('always sends the safety system prompt first and guards the answer', async () => {
    script.gemini = () => chatReply('Do 3 sets.\nTake 10 mg of steroid daily.')
    const r = await service().complete('chat', [{ role: 'user', content: 'I am diabetic, can I train?' }], { lang: 'hi' })
    expect(calls[0].body.messages[0]).toEqual({ role: 'system', content: SAFETY_SYSTEM })
    expect(r.redacted).toBe(true)
    expect(r.text).not.toMatch(/steroid/)
    expect(r.flags).toContain('diabetes_meds')
    expect(r.safetyNote).toMatch(/डॉक्टर/)
  })

  it('vision has its own switchable chain and skips text-only providers', async () => {
    expect(DEFAULT_VISION_ORDER.split(',')).toEqual(expect.arrayContaining(['gemini', 'groq', 'openrouter', 'pollinations', 'ollama']))
    // Cerebras has no vision model; the anonymous Pollinations endpoint is text-only.
    expect(loadVisionProviders().map((p) => p.id)).toEqual(['gemini', 'groq', 'openrouter'])
    process.env.AI_VISION_ORDER = 'openrouter,gemini'
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434'
    expect(loadVisionProviders().map((p) => p.id)).toEqual(['openrouter', 'gemini'])
    process.env.AI_VISION_ORDER = 'cerebras,ollama,gemini'
    const r = await service().complete('vision', [{ role: 'user', content: [{ type: 'text', text: 'what is this' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }] }])
    expect(r.provider).toBe('ollama')
    expect(r.model).toBe('llava')
    expect(calls[0].body.model).toBe('llava')

    const admin = service(settings({ 'ai.visionOrder': ['groq'], 'ai.order': ['cerebras'] }))
    const v = await admin.complete('vision', [{ role: 'user', content: 'x' }])
    expect([v.provider, v.model]).toEqual(['groq', 'qwen/qwen3.8-27b'])
    // The text chain is untouched by the vision order.
    expect((await admin.complete('chat', [{ role: 'user', content: 'x' }])).provider).toBe('cerebras')
  })

  it('Pollinations reads photos only with a token, through the keyed gen API', async () => {
    process.env.POLLINATIONS_TOKEN = 'p-token'
    try {
      process.env.AI_VISION_ORDER = 'pollinations'
      const r = await service().complete('vision', [{ role: 'user', content: 'x' }])
      expect(r.provider).toBe('pollinations')
      expect(fetchMock.mock.calls[0][0]).toBe('https://gen.pollinations.ai/v1/chat/completions')
    } finally {
      process.env.POLLINATIONS_TOKEN = ''
    }
  })
})
