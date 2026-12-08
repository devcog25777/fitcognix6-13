// Phase 6: member inbox + broadcast dispatch for the demo (store-aware helpers around lib/community.ts).
import { getState, update } from './store'
import { isDue, receivesBroadcast, segmentMembers, simulateDelivery } from './community'
import type { Broadcast, InboxItem, State } from './types'
import { today, uid } from './util'

export function pushInbox(s: State, item: Omit<InboxItem, 'id' | 'ts' | 'read'> & { ts?: string }) {
  ;(s.inbox ??= []).unshift({ id: uid('in'), ts: item.ts ?? new Date().toISOString(), read: false, ...item })
  if (s.inbox.length > 80) s.inbox.length = 80
}

export const bookersOf = (s: State) => new Set(s.classes.flatMap((c) => c.booked))

export function audienceFor(s: State, b: Pick<Broadcast, 'segment' | 'branchId'>) {
  return segmentMembers(s.roster, b.segment, b.branchId, today(), bookersOf(s))
}

/** Sends a broadcast in the demo: counts the audience, simulates delivery and drops it in Rahul's inbox if he's in it. */
export function dispatch(s: State, b: Broadcast) {
  const people = audienceFor(s, b)
  const sim = simulateDelivery(people.length, b.channels, b.id)
  b.audience = people.length
  b.delivered = sim.delivered
  b.opened = sim.opened
  b.status = 'sent'
  b.sentAt = new Date().toISOString()
  const me = people.some((m) => m.id === 'me')
  if (me && b.channels.includes('inapp') && receivesBroadcast(b.promo, !!s.consents?.marketing.granted)) {
    pushInbox(s, { kind: 'broadcast', title: b.title, body: b.body })
  }
}

/** Scheduled broadcasts whose time has passed go out (checked when the app opens and every 30 s). */
export function runDueBroadcasts(now = new Date()) {
  const due = (getState().broadcasts ?? []).filter((b) => b.status === 'scheduled' && isDue(b.scheduledFor, now))
  if (!due.length) return 0
  update((s) => { for (const b of s.broadcasts ?? []) if (b.status === 'scheduled' && isDue(b.scheduledFor, now)) dispatch(s, b) })
  return due.length
}
