// Live video classes (Phase 4). Free and switchable: Jitsi Meet by default (meet.jit.si, or a
// self-hosted Jitsi on the studio's own server via LIVE_DOMAIN). Rooms are unguessable names
// derived from the session id, only handed to booked members and the class trainer, inside the
// class window. Recording is off; nothing is stored but the "joined online" attendance mark.
// Window + URL helpers mirrored in web/src/lib/live.ts — keep them in step.
import { createHmac } from 'crypto'

export type ClassMode = 'studio' | 'online' | 'hybrid'
export const CLASS_MODES: ClassMode[] = ['studio', 'online', 'hybrid']
export const OPEN_EARLY_MIN = 15
export const CLOSE_LATE_MIN = 15

export interface LiveConfig { provider: 'jitsi'; domain: string; secret: string }
export function liveConfig(env: NodeJS.ProcessEnv = process.env): LiveConfig {
  const domain = (env.LIVE_DOMAIN || 'meet.jit.si').replace(/^https?:\/\//, '').replace(/\/+$/, '')
  return { provider: 'jitsi', domain, secret: env.LIVE_SECRET || env.JWT_SECRET || 'fitcognix-dev-live' }
}

/** Unguessable, stable room name for a session (HMAC of its id). */
export function liveRoomName(sessionId: string, secret: string) {
  const h = createHmac('sha256', secret).update(`class:${sessionId}`).digest('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 20)
  return `FitCognix-${h}`
}

export type LiveState = 'early' | 'open' | 'ended'
export function liveWindow(startsAt: Date, minutes: number, now = new Date()) {
  const opensAt = new Date(startsAt.getTime() - OPEN_EARLY_MIN * 60_000)
  const closesAt = new Date(startsAt.getTime() + (minutes + CLOSE_LATE_MIN) * 60_000)
  const state: LiveState = now < opensAt ? 'early' : now > closesAt ? 'ended' : 'open'
  return { state, opensAt, closesAt }
}

/** Jitsi join link: skips nothing about privacy — mic muted on join for members, recording/livestream off. */
export function joinUrl(domain: string, room: string, opts: { displayName: string; host: boolean; subject: string }) {
  const cfg: Record<string, string | boolean> = {
    'config.subject': opts.subject,
    'config.startWithAudioMuted': !opts.host,
    'config.startWithVideoMuted': false,
    'config.prejoinConfig.enabled': true,
    'config.disableDeepLinking': false,
    'config.fileRecordingsEnabled': false,
    'config.liveStreamingEnabled': false,
    'config.transcription.enabled': false,
    'userInfo.displayName': opts.displayName,
  }
  const hash = Object.entries(cfg).map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify(v))}`).join('&')
  return `https://${domain}/${encodeURIComponent(room)}#${hash}`
}

export type LiveRole = 'host' | 'participant'
/** Who may enter: the class trainer or branch staff (host), or a member with a seat (participant). */
export function liveAccess(p: { mode: string; cancelled: boolean; isClassTrainer: boolean; isStaffInBranch: boolean; bookingStatus: string | null }): { ok: true; role: LiveRole } | { ok: false; reason: string } {
  if (p.cancelled) return { ok: false, reason: 'This class was cancelled.' }
  if (p.mode !== 'online' && p.mode !== 'hybrid') return { ok: false, reason: 'This class is studio-only.' }
  if (p.isClassTrainer || p.isStaffInBranch) return { ok: true, role: 'host' }
  if (p.bookingStatus === 'BOOKED' || p.bookingStatus === 'ATTENDED') return { ok: true, role: 'participant' }
  if (p.bookingStatus === 'WAITLISTED') return { ok: false, reason: 'You are on the waitlist — you can join once a seat frees up.' }
  return { ok: false, reason: 'Book the class to get the live link.' }
}
