// Phase 6 — community, engagement and trust. Pure functions, no store access.
// Server copy of web/src/lib/community.ts (parity-tested in test/unit/community.spec.ts); mobile mirror in lib/domain/community.dart.

export type SegmentId = 'all' | 'branch' | 'expiring7' | 'inactive14' | 'classBookers'
export type ChannelId = 'push' | 'whatsapp' | 'inapp'

const DAY = 86_400_000
const dayNo = (iso: string) => Math.round(new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime() / DAY)

// ---------- Group activities: RSVP with capacity and waitlist ----------
export interface RsvpEvent { capacity: number; going: string[]; waitlist: string[] }
export type RsvpResult = 'going' | 'waitlist' | 'already'

/** Joins the event if a place is free, otherwise the waitlist. Returns a new event; never mutates. */
export function rsvp<E extends RsvpEvent>(e: E, memberId: string): { event: E; result: RsvpResult } {
  if (e.going.includes(memberId) || e.waitlist.includes(memberId)) return { event: e, result: 'already' }
  if (e.going.length < e.capacity) return { event: { ...e, going: [...e.going, memberId] }, result: 'going' }
  return { event: { ...e, waitlist: [...e.waitlist, memberId] }, result: 'waitlist' }
}

/** Leaves the event or its waitlist; the first person waiting takes a freed place. */
export function cancelRsvp<E extends RsvpEvent>(e: E, memberId: string): { event: E; promoted: string | null } {
  if (e.waitlist.includes(memberId)) return { event: { ...e, waitlist: e.waitlist.filter((x) => x !== memberId) }, promoted: null }
  if (!e.going.includes(memberId)) return { event: e, promoted: null }
  const going = e.going.filter((x) => x !== memberId)
  const [next, ...rest] = e.waitlist
  if (next && going.length < e.capacity) return { event: { ...e, going: [...going, next], waitlist: rest }, promoted: next }
  return { event: { ...e, going }, promoted: null }
}

export const placesLeft = (e: RsvpEvent) => Math.max(0, e.capacity - e.going.length)

// ---------- Messaging ----------
export interface MsgLike { from: 'member' | 'staff'; read: boolean }
/** Unread for a side = messages written by the other side that this side has not opened. */
export function unreadFor(messages: MsgLike[], side: 'member' | 'staff') {
  return messages.filter((m) => m.from !== side && !m.read).length
}
/** Marks everything the other side wrote as read (returns new array). */
export function markRead<M extends MsgLike>(messages: M[], side: 'member' | 'staff'): M[] {
  return messages.map((m) => (m.from !== side && !m.read ? { ...m, read: true } : m))
}

// ---------- Notification segments ----------
export interface SegmentMember { id: string; branchId: string; expires: string; lastVisit: string }

/**
 * Who a broadcast reaches. `branch` narrows any segment ("all" = every branch).
 * expiring7: membership ends today … 7 days ahead. inactive14: no visit for 14+ days. classBookers: booked any class.
 */
export function segmentMembers<M extends SegmentMember>(members: M[], segment: SegmentId, branch: string, today: string, bookers: Set<string> = new Set()): M[] {
  const t = dayNo(today)
  return members.filter((m) => {
    if (branch !== 'all' && m.branchId !== branch) return false
    switch (segment) {
      case 'all':
      case 'branch':
        return true
      case 'expiring7': {
        const left = dayNo(m.expires) - t
        return left >= 0 && left <= 7
      }
      case 'inactive14':
        return t - dayNo(m.lastVisit) >= 14
      case 'classBookers':
        return bookers.has(m.id)
    }
  })
}

/** Deterministic demo delivery: push reaches members with the app (≈78 %), WhatsApp opted-in (≈86 %, 2 % fail), in-app everyone. */
export function simulateDelivery(audience: number, channels: ChannelId[], seed: string) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const jitter = (n: number) => ((h >>> n) % 5) / 100 // 0–4 %
  const out: Partial<Record<ChannelId, number>> = {}
  if (channels.includes('push')) out.push = Math.round(audience * (0.76 + jitter(3)))
  if (channels.includes('whatsapp')) out.whatsapp = Math.round(audience * (0.84 + jitter(7)) * 0.98)
  if (channels.includes('inapp')) out.inapp = audience
  const opened = Math.round(Math.max(out.push ?? 0, out.whatsapp ?? 0, out.inapp ?? 0) * (0.38 + jitter(11)))
  return { delivered: out, opened }
}

/** A scheduled broadcast is due once its time has passed. */
export const isDue = (scheduledFor: string | undefined, now: Date) => !scheduledFor || new Date(scheduledFor).getTime() <= now.getTime()

// ---------- Challenges ----------
export interface ChallengeProgress { doneDays: number; joinedOn?: string; lastCheck?: string }
/** One check-off per calendar day, never past the challenge length. */
export function canCheck(c: ChallengeProgress & { days: number }, today: string) {
  return !!c.joinedOn && c.lastCheck !== today && c.doneDays < c.days
}
/** Days a member could have checked off so far, used for "on track" (1-based, capped). */
export function expectedDays(joinedOn: string, days: number, today: string) {
  return Math.min(days, Math.max(1, dayNo(today) - dayNo(joinedOn) + 1))
}
/** Leaderboard: most days done first, then the earlier joiner. */
export function rankChallenge<R extends { doneDays: number; joinedOn: string }>(rows: R[]) {
  return [...rows].sort((a, b) => b.doneDays - a.doneDays || a.joinedOn.localeCompare(b.joinedOn)).map((r, i) => ({ ...r, rank: i + 1 }))
}

// ---------- Success stories ----------
export interface StoryLike { status: 'pending' | 'approved' | 'rejected'; consent: { photos: boolean; quote: boolean } }
/** Published only when the member consented to share the quote and a trainer approved it. Photos show only with photo consent. */
export const storyPublic = (s: StoryLike) => s.status === 'approved' && s.consent.quote
export const storyPhotosPublic = (s: StoryLike) => storyPublic(s) && s.consent.photos

// ---------- Minors and diet plans ----------
/** Under-18: guardian consent is required before onboarding finishes. */
export function guardianValid(age: number, g?: { name: string; phone: string; consent: boolean }) {
  if (age >= 18) return true
  return !!g && g.name.trim().length > 1 && /^\+?[0-9 ]{10,15}$/.test(g.phone.trim()) && g.consent
}
/** Under-18 members cannot draft AI diet plans and see only trainer-approved (or dietitian-written) ones. */
export const aiDietAllowed = (p: { minor?: boolean; age?: number }) => !(p.minor || (p.age ?? 99) < 18)
export const dietPlanVisible = (p: { minor?: boolean; age?: number }, plan: { review: string }) => aiDietAllowed(p) || plan.review === 'approved'

const MEDICINE = /\b(metformin|insulin|thyroxine|levothyroxine|orlistat|statin|atorvastatin|semaglutide|ozempic|steroid|tablets?|capsules?|\d+\s?mg|dosage|dose|prescri\w*|medicines?|medications?|diuretic|laxative)\b/i
/** Dietitian / library diet plans: at least 1,200 kcal and no medicines or dosages. */
export function dietPlanProblems(kcal: number, text: string): string[] {
  const out: string[] = []
  if (!Number.isFinite(kcal) || kcal < 1200) out.push('Plans under 1,200 kcal need a doctor’s supervision.')
  if (MEDICINE.test(text)) out.push('Remove medicines, dosages or prescriptions — food only.')
  if (text.trim().length < 20) out.push('Write the plan (at least a few meals).')
  return out
}

// ---------- Privacy ----------
export const CONSENT_KEYS = ['health', 'photos', 'ai', 'marketing'] as const
export type ConsentKeyId = (typeof CONSENT_KEYS)[number]
/** Marketing broadcasts (promo) skip members who said no to marketing; service messages always go. */
export const receivesBroadcast = (promo: boolean, marketing: boolean) => !promo || marketing
