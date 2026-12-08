// Live video classes — browser side. Window + join-URL helpers mirror server/src/classes/live.ts
// (keep in step; a server test compares them). Provider: Jitsi Meet (free; meet.jit.si by default,
// or a self-hosted Jitsi). With the API, the room name comes from GET /api/classes/:id/live.

export type ClassMode = 'studio' | 'online' | 'hybrid'
export const OPEN_EARLY_MIN = 15
export const CLOSE_LATE_MIN = 15
export const LIVE_DOMAIN = 'meet.jit.si'

export type LiveState = 'early' | 'open' | 'ended'
export function liveWindow(startsAt: Date, minutes: number, now = new Date()) {
  const opensAt = new Date(startsAt.getTime() - OPEN_EARLY_MIN * 60_000)
  const closesAt = new Date(startsAt.getTime() + (minutes + CLOSE_LATE_MIN) * 60_000)
  const state: LiveState = now < opensAt ? 'early' : now > closesAt ? 'ended' : 'open'
  return { state, opensAt, closesAt }
}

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

/** Demo-only room name (no server secret in the browser demo): stable per class and week. */
export function demoRoomName(classId: string, weekStartIso: string) {
  let h = 2166136261
  for (const ch of `fitcognix:${classId}:${weekStartIso}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 }
  return `FitCognix-Demo-${h.toString(36)}${(h ^ 0x5bd1e995).toString(36)}`
}

export const MODE_LABEL: Record<ClassMode, string> = { studio: 'Studio', online: 'Live online', hybrid: 'Studio + live' }
