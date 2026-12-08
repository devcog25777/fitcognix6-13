import * as srv from '../../src/community/engine'
import * as web from '../../../web/src/lib/community'
import { CHALLENGE_TEMPLATES } from '../../src/community/engagement.controller'
import { CHALLENGE_TEMPLATES as WEB_TEMPLATES } from '../../../web/src/data/community'
import { segmentWhere } from '../../src/notifications/broadcasts'

/** Phase 6 rules: the server engine is a copy of the web engine; these keep them identical. */
describe('community engine (Phase 6)', () => {
  const today = '2026-12-09'
  const people = [
    { id: 'a', branchId: 'hbl-vid', expires: '2026-12-12', lastVisit: '2026-12-08' },
    { id: 'b', branchId: 'hbl-vid', expires: '2026-12-20', lastVisit: '2026-11-20' },
    { id: 'c', branchId: 'hbl-gok', expires: '2026-12-09', lastVisit: '2026-11-25' },
    { id: 'd', branchId: 'dwd-sap', expires: '2026-12-01', lastVisit: '2026-12-09' },
  ]

  it('segments match the web engine', () => {
    for (const seg of ['all', 'branch', 'expiring7', 'inactive14', 'classBookers'] as const) {
      for (const br of ['all', 'hbl-vid']) {
        expect(srv.segmentMembers(people, seg, br, today, new Set(['a', 'c'])).map((x) => x.id)).toEqual(web.segmentMembers(people, seg, br, today, new Set(['a', 'c'])).map((x) => x.id))
      }
    }
    expect(srv.segmentMembers(people, 'expiring7', 'all', today).map((x) => x.id)).toEqual(['a', 'c'])
    expect(srv.segmentMembers(people, 'inactive14', 'all', today).map((x) => x.id)).toEqual(['b', 'c'])
  })

  it('RSVP + waitlist promotion match the web engine', () => {
    const e = { capacity: 1, going: ['x'], waitlist: ['y'] }
    expect(srv.rsvp(e, 'z')).toEqual(web.rsvp(e, 'z'))
    expect(srv.rsvp(e, 'z').result).toBe('waitlist')
    expect(srv.cancelRsvp(e, 'x')).toEqual(web.cancelRsvp(e, 'x'))
    expect(srv.cancelRsvp(e, 'x').promoted).toBe('y')
  })

  it('unread counters per side', () => {
    const m = [{ from: 'member' as const, read: false }, { from: 'staff' as const, read: false }]
    expect(srv.unreadFor(m, 'staff')).toBe(1)
    expect(srv.unreadFor(srv.markRead(m, 'staff'), 'staff')).toBe(0)
    expect(srv.unreadFor(srv.markRead(m, 'staff'), 'member')).toBe(1)
  })

  it('delivery simulation, diet-plan rules, minors and consent rules match', () => {
    expect(srv.simulateDelivery(120, ['push', 'whatsapp', 'inapp'], 'bc1')).toEqual(web.simulateDelivery(120, ['push', 'whatsapp', 'inapp'], 'bc1'))
    for (const [k, t] of [[1000, 'idli sambar for breakfast, rice dal lunch'], [1800, 'metformin 500 mg after lunch and idli'], [1800, 'Breakfast 2 idli + sambar, lunch 2 chapati with dal']] as const) {
      expect(srv.dietPlanProblems(k, t)).toEqual(web.dietPlanProblems(k, t))
    }
    expect(srv.dietPlanProblems(1800, 'Take 2 tablets of thyroxine daily with breakfast').length).toBeGreaterThan(0)
    expect(srv.aiDietAllowed({ age: 16 })).toBe(false)
    expect(srv.guardianValid(16, { name: 'Sunita', phone: '+91 98450 12345', consent: true })).toBe(true)
    expect(srv.guardianValid(16, { name: 'Sunita', phone: '+91 98450 12345', consent: false })).toBe(false)
    expect(srv.receivesBroadcast(true, false)).toBe(false)
    expect(srv.storyPublic({ status: 'pending', consent: { quote: true, photos: true } })).toBe(false)
    expect(srv.storyPhotosPublic({ status: 'approved', consent: { quote: true, photos: false } })).toBe(false)
  })

  it('challenge leaderboard ordering', () => {
    const rows = [{ id: 'x', doneDays: 3, joinedOn: '2026-12-02' }, { id: 'y', doneDays: 5, joinedOn: '2026-12-05' }, { id: 'z', doneDays: 3, joinedOn: '2026-12-01' }]
    expect(srv.rankChallenge(rows).map((r) => r.id)).toEqual(['y', 'z', 'x'])
  })

  it('server challenge templates are the web templates', () => {
    expect(CHALLENGE_TEMPLATES.map((t) => [t.id, t.days, t.title])).toEqual(WEB_TEMPLATES.map((t) => [t.id, t.days, t.title]))
  })

  it('segment queries target active, non-deleted members in scope', () => {
    const now = new Date('2026-12-09T06:00:00Z')
    expect(segmentWhere('all', { branchId: 'b1' }, now)).toMatchObject({ role: 'MEMBER', active: true, deletedAt: null, branchId: 'b1' })
    const exp = segmentWhere('expiring7', {}, now) as { member: { is: { memberships: { some: { endsOn: { gte: Date; lt: Date } } } } } }
    expect(exp.member.is.memberships.some.endsOn.gte.toISOString()).toBe('2026-12-09T00:00:00.000Z')
    expect(exp.member.is.memberships.some.endsOn.lt.toISOString()).toBe('2026-12-17T00:00:00.000Z')
    expect(segmentWhere('inactive14', {}, now)).toMatchObject({ member: { is: { attendance: { none: expect.anything() } } } })
    expect(segmentWhere('classBookers', {}, now)).toMatchObject({ member: { is: { bookings: { some: expect.anything() } } } })
  })
})
