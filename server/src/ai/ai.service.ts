import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { PrismaService } from '../common/prisma.service'
import { RedisService } from '../common/redis.service'
import { SettingsService } from '../common/settings.service'
import { allProviders, envOrder, isConfigured, loadProviders, loadVisionProviders, type ServerProvider, type Task } from './providers'
import { detectLang, detectRedFlags, guardOutput, SAFETY_SYSTEM, safetyNote, type Lang, type RedFlag } from './safety'

export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export interface Msg { role: 'system' | 'user' | 'assistant'; content: string | Part[] }
type Status = 'ok' | 'rate_limited' | 'no_credits' | 'auth' | 'error' | 'unreachable'

export class ProviderFailure extends Error {
  constructor(public status: Status, message: string, public cooldownMs: number) {
    super(message)
  }
}

const MIN = 60_000

export function classify(code: number, body: string, retryAfter: string | null): ProviderFailure {
  const b = body.toLowerCase()
  const quota = /quota|credit|insufficient|billing|balance|exceeded your|payment required/.test(b)
  const short = body.replace(/\s+/g, ' ').slice(0, 160)
  if (code === 402) return new ProviderFailure('no_credits', short, 6 * 60 * MIN)
  if (code === 429) {
    const ra = Number(retryAfter) * 1000
    return quota ? new ProviderFailure('no_credits', short, 60 * MIN) : new ProviderFailure('rate_limited', short, ra > 0 ? Math.min(ra, 30 * MIN) : MIN)
  }
  if (code === 401 || code === 403) return new ProviderFailure(quota ? 'no_credits' : 'auth', short, 60 * MIN)
  if (code >= 500 || code === 408) return new ProviderFailure('error', short, MIN / 2)
  return new ProviderFailure('error', `${code} ${short}`, 2 * MIN)
}

export interface CompleteOpts { maxTokens?: number; temperature?: number; userId?: string; branchId?: string; lang?: Lang; only?: string }
export interface CompleteResult { text: string; provider: string; providerName: string; model: string; flags: RedFlag[]; safetyNote: string | null; redacted: boolean; attempts: { provider: string; status: Status; ms: number; error?: string }[] }

@Injectable()
export class AiService {
  private readonly log = new Logger('AI')
  constructor(private readonly redis: RedisService, private readonly prisma: PrismaService, private readonly settings: SettingsService) {}

  /** The failover chain for a task. Vision has its own order (`ai.visionOrder` / AI_VISION_ORDER). */
  async providers(task: Task = 'chat') {
    if (task === 'vision') {
      const order = await this.settings.get<string[] | null>('ai.visionOrder', null)
      const disabled = await this.settings.get<string[]>('ai.visionDisabled', [])
      return loadVisionProviders(order, disabled)
    }
    const order = await this.settings.get<string[] | null>('ai.order', null)
    const disabled = await this.settings.get<string[]>('ai.disabled', [])
    return loadProviders(order, disabled)
  }

  /** Every known provider with configured/enabled state, position and live cool-down, for the text chain and the vision chain. */
  async status() {
    const order = (await this.settings.get<string[] | null>('ai.order', null)) ?? envOrder('chat')
    const disabled = await this.settings.get<string[]>('ai.disabled', [])
    const vOrder = (await this.settings.get<string[] | null>('ai.visionOrder', null)) ?? envOrder('vision')
    const vDisabled = await this.settings.get<string[]>('ai.visionDisabled', [])
    const all = allProviders()
    const ranked = [...order.map((id) => all.find((p) => p.id === id)).filter(Boolean), ...all.filter((p) => !order.includes(p.id))] as ServerProvider[]
    return Promise.all(
      ranked.map(async (p) => ({
        id: p.id, name: p.name, model: p.model, visionModel: p.visionModel ?? null, free: p.free,
        configured: isConfigured(p), enabled: order.includes(p.id) && !disabled.includes(p.id), position: order.indexOf(p.id),
        vision: { enabled: !!p.visionModel && vOrder.includes(p.id) && !vDisabled.includes(p.id), position: vOrder.indexOf(p.id) },
        cooldown: await this.redis.get(`ai:cool:${p.id}`),
      })),
    )
  }

  async setOrder(order: string[], disabled: string[], by: string, chain: 'chat' | 'vision' = 'chat') {
    const known = new Set(allProviders().map((p) => p.id))
    const clean = order.filter((id) => known.has(id))
    await this.settings.set(chain === 'vision' ? 'ai.visionOrder' : 'ai.order', clean, by)
    await this.settings.set(chain === 'vision' ? 'ai.visionDisabled' : 'ai.disabled', disabled.filter((id) => known.has(id)), by)
    return this.status()
  }

  async clearCooldown(id?: string) {
    for (const p of allProviders()) if (!id || p.id === id) await this.redis.del(`ai:cool:${p.id}`)
  }

  private async call(p: ServerProvider, task: Task, messages: Msg[], maxTokens: number, temperature: number): Promise<string> {
    const model = task === 'vision' ? p.visionModel ?? p.model : p.model
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), Number(process.env.AI_TIMEOUT_MS ?? 30000))
    try {
      const base = task === 'vision' && p.visionBaseUrl ? p.visionBaseUrl : p.baseUrl
      let url = p.id === 'pollinations' && base === p.baseUrl ? base : `${base.replace(/\/$/, '')}/chat/completions`
      let headers: Record<string, string> = { 'Content-Type': 'application/json' }
      let body: unknown = { model, messages, max_tokens: maxTokens, temperature }
      if (p.sendAuth && p.apiKey) headers.Authorization = `Bearer ${p.apiKey}`
      if (p.kind === 'anthropic') {
        url = `${p.baseUrl}/messages`
        headers = { 'Content-Type': 'application/json', 'x-api-key': p.apiKey!, 'anthropic-version': '2023-06-01' }
        const system = messages.filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n\n')
        const conv = messages.filter((m) => m.role !== 'system').map((m) => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : m.content.map((c) => {
            if (c.type === 'text') return c
            const [, mime, data] = c.image_url.url.match(/^data:(.+?);base64,(.*)$/) ?? []
            return mime ? { type: 'image', source: { type: 'base64', media_type: mime, data } } : { type: 'image', source: { type: 'url', url: c.image_url.url } }
          }),
        }))
        body = { model, system, max_tokens: maxTokens, temperature, messages: conv }
      }
      let res: Response
      try {
        res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal })
      } catch (e) {
        throw new ProviderFailure((e as Error).name === 'AbortError' ? 'error' : 'unreachable', (e as Error).message, MIN)
      }
      const raw = await res.text()
      if (!res.ok) throw classify(res.status, raw, res.headers.get('retry-after'))
      let data: { content?: { text?: string }[]; choices?: { message?: { content?: string } }[] }
      try {
        data = JSON.parse(raw)
      } catch {
        throw new ProviderFailure('error', 'non-JSON response', MIN)
      }
      const text = p.kind === 'anthropic' ? data.content?.map((c) => c.text ?? '').join('') : data.choices?.[0]?.message?.content
      if (!text || !String(text).trim()) throw new ProviderFailure('error', 'empty response', MIN)
      return String(text).replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    } finally {
      clearTimeout(timer)
    }
  }

  /** Failover across providers in order; failed providers cool down (shared through Redis). */
  async complete(task: Task, messages: Msg[], opts: CompleteOpts = {}): Promise<CompleteResult> {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    const userText = typeof lastUser?.content === 'string' ? lastUser.content : lastUser?.content.filter((c): c is { type: 'text'; text: string } => c.type === 'text').map((c) => c.text).join(' ') ?? ''
    const flags = detectRedFlags(userText)
    const withSafety: Msg[] = [{ role: 'system', content: SAFETY_SYSTEM }, ...messages]
    let list = await this.providers(task)
    if (opts.only) list = allProviders().filter((p) => p.id === opts.only && isConfigured(p) && (task !== 'vision' || !!p.visionModel))
    const attempts: CompleteResult['attempts'] = []

    for (const p of list) {
      if (!opts.only && (await this.redis.get(`ai:cool:${p.id}`))) continue
      const t0 = Date.now()
      try {
        const raw = await this.call(p, task, withSafety, opts.maxTokens ?? 1200, opts.temperature ?? 0.6)
        const { text, redacted } = guardOutput(raw)
        attempts.push({ provider: p.id, status: 'ok', ms: Date.now() - t0 })
        await this.audit(task, p, true, 'ok', Date.now() - t0, redacted ? [...flags, 'redacted'] : flags, opts)
        return {
          text, provider: p.id, providerName: p.name, model: task === 'vision' ? p.visionModel ?? p.model : p.model,
          flags, safetyNote: safetyNote(flags, opts.lang ?? detectLang(userText)), redacted, attempts,
        }
      } catch (e) {
        const f = e instanceof ProviderFailure ? e : new ProviderFailure('error', (e as Error).message, MIN)
        attempts.push({ provider: p.id, status: f.status, ms: Date.now() - t0, error: f.message })
        await this.redis.set(`ai:cool:${p.id}`, `${f.status}:${f.message.slice(0, 120)}`, Math.ceil(f.cooldownMs / 1000))
        await this.audit(task, p, false, f.status, Date.now() - t0, flags, opts)
        this.log.warn(`${p.id} failed (${f.status}); trying next`)
      }
    }
    throw new ServiceUnavailableException({ message: 'All AI providers are unavailable', attempts, flags, safetyNote: safetyNote(flags, opts.lang ?? detectLang(userText)) })
  }

  private async audit(task: Task, p: ServerProvider, ok: boolean, status: string, ms: number, flags: string[], opts: CompleteOpts) {
    try {
      await this.prisma.aiCallLog.create({ data: { task, provider: p.id, model: p.model, ok, status, latencyMs: ms, flags, userId: opts.userId, branchId: opts.branchId } })
    } catch {
      this.log.debug('ai call log skipped (database unavailable)')
    }
  }
}
