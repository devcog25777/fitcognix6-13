import { createSign } from 'crypto'

/**
 * Notification channels. All optional; enable with NOTIFY_CHANNELS (comma list, default "console").
 *   push      Firebase Cloud Messaging HTTP v1 (free) — FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY
 *             (or FCM_SERVICE_ACCOUNT_JSON with the whole service-account file)
 *   whatsapp  WhatsApp Business Cloud API — WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID; approved templates
 *   console   logs only (development)
 *   in-app    the member's inbox in the app — always on (Phase 6)
 */
export interface Outgoing {
  to: { phone?: string | null; email?: string | null; tokens: string[]; lang: string; name: string }
  template: string
  title: string
  body: string
  /** Positional values for WhatsApp template body variables {{1}}, {{2}}… */
  params?: string[]
  data?: Record<string, string>
}
export interface SendResult { ok: boolean; skipped?: string; provider: string; error?: string }
export interface Channel { id: 'PUSH' | 'WHATSAPP' | 'CONSOLE' | 'IN_APP'; configured(): boolean; send(m: Outgoing): Promise<SendResult> }

const env = (k: string) => process.env[k]?.trim() || undefined

export class ConsoleChannel implements Channel {
  readonly id = 'CONSOLE' as const
  constructor(private readonly log: (s: string) => void) {}
  configured() { return true }
  async send(m: Outgoing): Promise<SendResult> {
    this.log(`[${m.template}] → ${m.to.name}: ${m.title} — ${m.body}`)
    return { ok: true, provider: 'console' }
  }
}

/** Phase 6: the member inbox. The Notification row itself is the delivery, so this always succeeds. */
export class InAppChannel implements Channel {
  readonly id = 'IN_APP' as const
  configured() { return true }
  async send(): Promise<SendResult> { return { ok: true, provider: 'in-app' } }
}

function fcmCreds() {
  const json = env('FCM_SERVICE_ACCOUNT_JSON')
  if (json) {
    const j = JSON.parse(json)
    return { projectId: j.project_id as string, email: j.client_email as string, key: j.private_key as string }
  }
  const key = env('FCM_PRIVATE_KEY')?.replace(/\\n/g, '\n')
  return { projectId: env('FCM_PROJECT_ID') ?? '', email: env('FCM_CLIENT_EMAIL') ?? '', key: key ?? '' }
}

export class FcmChannel implements Channel {
  readonly id = 'PUSH' as const
  private token?: { v: string; exp: number }
  configured() {
    try {
      const c = fcmCreds()
      return !!(c.projectId && c.email && c.key)
    } catch {
      return false
    }
  }

  /** OAuth2 service-account flow (RFC 7523 JWT bearer) — no firebase-admin dependency. */
  private async accessToken() {
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.v
    const c = fcmCreds()
    const now = Math.floor(Date.now() / 1000)
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: c.email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
    const sig = createSign('RSA-SHA256').update(unsigned).sign(c.key).toString('base64url')
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    })
    if (!res.ok) throw new Error(`FCM auth ${res.status}`)
    const j = (await res.json()) as { access_token: string; expires_in: number }
    this.token = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 }
    return j.access_token
  }

  async send(m: Outgoing): Promise<SendResult> {
    if (!m.to.tokens.length) return { ok: false, skipped: 'no device token', provider: 'fcm' }
    const at = await this.accessToken()
    const errors: string[] = []
    for (const token of m.to.tokens) {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${fcmCreds().projectId}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, notification: { title: m.title, body: m.body }, data: { template: m.template, ...(m.data ?? {}) } } }),
      })
      if (!res.ok) errors.push(`${res.status}`)
    }
    return errors.length === m.to.tokens.length ? { ok: false, provider: 'fcm', error: errors.join(',') } : { ok: true, provider: 'fcm' }
  }
}

const WA_LANG: Record<string, string> = { EN: 'en', HI: 'hi', KN: 'kn' }

export class WhatsAppChannel implements Channel {
  readonly id = 'WHATSAPP' as const
  configured() {
    return !!(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_NUMBER_ID'))
  }
  /** Template name: WHATSAPP_TEMPLATE_<TEMPLATE> (e.g. WHATSAPP_TEMPLATE_RENEWAL_REMINDER) or fcx_<template>. */
  templateName(t: string) {
    return env(`WHATSAPP_TEMPLATE_${t.toUpperCase()}`) ?? `fcx_${t}`
  }
  async send(m: Outgoing): Promise<SendResult> {
    if (!m.to.phone) return { ok: false, skipped: 'no phone', provider: 'whatsapp' }
    const version = env('WHATSAPP_API_VERSION') ?? 'v21.0'
    const res = await fetch(`https://graph.facebook.com/${version}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: m.to.phone.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: this.templateName(m.template),
          language: { code: WA_LANG[m.to.lang] ?? 'en' },
          ...(m.params?.length ? { components: [{ type: 'body', parameters: m.params.map((text) => ({ type: 'text', text })) }] } : {}),
        },
      }),
    })
    if (!res.ok) return { ok: false, provider: 'whatsapp', error: `${res.status} ${(await res.text()).slice(0, 160)}` }
    return { ok: true, provider: 'whatsapp' }
  }
}
