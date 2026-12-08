// Phase 6 community / messaging / notifications / privacy rules: `npm run test:phase6`
import { aiDietAllowed, canCheck, cancelRsvp, dietPlanProblems, dietPlanVisible, expectedDays, guardianValid, isDue, markRead, placesLeft, rankChallenge, receivesBroadcast, rsvp, segmentMembers, simulateDelivery, storyPhotosPublic, storyPublic, unreadFor } from '../src/lib/community'
import { CHALLENGE_TEMPLATES, challengeField, createBroadcasts, createEvents, createStories, createThreads, demoMeals } from '../src/data/community'
import { createSeed } from '../src/data/seed'

let failed = 0
const ok = (c: boolean, msg: string) => { if (!c) { failed++; console.error('✗', msg) } else console.log('✓', msg) }

// RSVP with capacity + waitlist
const ev = { capacity: 2, going: ['a'], waitlist: [] as string[] }
const r1 = rsvp(ev, 'b')
ok(r1.result === 'going' && r1.event.going.length === 2 && ev.going.length === 1, 'RSVP takes a free place without mutating the input')
const r2 = rsvp(r1.event, 'c')
ok(r2.result === 'waitlist' && r2.event.waitlist[0] === 'c' && placesLeft(r2.event) === 0, 'full event → waitlist')
ok(rsvp(r2.event, 'c').result === 'already' && rsvp(r2.event, 'a').result === 'already', 'no double RSVP')
const c1 = cancelRsvp(r2.event, 'a')
ok(c1.promoted === 'c' && c1.event.going.join() === 'b,c' && c1.event.waitlist.length === 0, 'cancelling promotes the first on the waitlist')
ok(cancelRsvp(r2.event, 'c').event.waitlist.length === 0 && cancelRsvp(r2.event, 'c').promoted === null, 'leaving the waitlist promotes nobody')

// Messaging unread counts
const msgs = [{ from: 'member' as const, read: false }, { from: 'staff' as const, read: false }, { from: 'staff' as const, read: true }]
ok(unreadFor(msgs, 'member') === 1 && unreadFor(msgs, 'staff') === 1, 'unread counts are per side')
ok(unreadFor(markRead(msgs, 'member'), 'member') === 0 && unreadFor(markRead(msgs, 'member'), 'staff') === 1, 'opening marks only the other side read')

// Segments
const today = '2026-12-09'
const people = [
  { id: 'a', branchId: 'hbl-vid', expires: '2026-12-12', lastVisit: '2026-12-08' },
  { id: 'b', branchId: 'hbl-vid', expires: '2026-12-20', lastVisit: '2026-11-20' },
  { id: 'c', branchId: 'hbl-gok', expires: '2026-12-09', lastVisit: '2026-11-25' },
  { id: 'd', branchId: 'dwd-sap', expires: '2026-12-01', lastVisit: '2026-12-09' },
]
ok(segmentMembers(people, 'all', 'all', today).length === 4, 'all members')
ok(segmentMembers(people, 'branch', 'hbl-vid', today).map((x) => x.id).join() === 'a,b', 'one branch')
ok(segmentMembers(people, 'expiring7', 'all', today).map((x) => x.id).join() === 'a,c', 'expiring in 0–7 days (already expired excluded)')
ok(segmentMembers(people, 'inactive14', 'all', today).map((x) => x.id).join() === 'b,c', 'inactive 14+ days')
ok(segmentMembers(people, 'classBookers', 'hbl-vid', today, new Set(['a', 'c'])).map((x) => x.id).join() === 'a', 'class bookers within a branch')
const sim = simulateDelivery(1000, ['push', 'whatsapp', 'inapp'], 'x1')
ok(sim.delivered.inapp === 1000 && sim.delivered.push! >= 760 && sim.delivered.push! <= 800 && sim.delivered.whatsapp! < 1000 && sim.opened > 0, 'simulated delivery within expected bands')
ok(JSON.stringify(simulateDelivery(50, ['push'], 'k')) === JSON.stringify(simulateDelivery(50, ['push'], 'k')) && simulateDelivery(50, ['push'], 'k').delivered.whatsapp === undefined, 'delivery is deterministic and per channel')
ok(isDue(undefined, new Date()) && !isDue('2999-01-01T00:00:00Z', new Date()) && isDue('2000-01-01T00:00:00Z', new Date()), 'scheduled broadcasts go out once due')
ok(receivesBroadcast(false, false) && !receivesBroadcast(true, false) && receivesBroadcast(true, true), 'promos respect marketing consent; service messages always go')

// Challenges
ok(canCheck({ days: 7, doneDays: 3, joinedOn: '2026-12-01', lastCheck: '2026-12-08' }, today) && !canCheck({ days: 7, doneDays: 3, joinedOn: '2026-12-01', lastCheck: today }, today) && !canCheck({ days: 7, doneDays: 7, joinedOn: '2026-12-01' }, today) && !canCheck({ days: 7, doneDays: 0 }, today), 'one check-off a day, only when joined and unfinished')
ok(expectedDays('2026-12-01', 7, today) === 7 && expectedDays(today, 30, today) === 1, 'expected days capped by length')
const ranked = rankChallenge([{ id: 'x', doneDays: 3, joinedOn: '2026-12-02' }, { id: 'y', doneDays: 5, joinedOn: '2026-12-05' }, { id: 'z', doneDays: 3, joinedOn: '2026-12-01' }])
ok(ranked.map((r) => r.id).join() === 'y,z,x' && ranked[0].rank === 1, 'leaderboard: most days, then earliest joiner')
ok(CHALLENGE_TEMPLATES.filter((t) => t.days === 7).length >= 2 && CHALLENGE_TEMPLATES.filter((t) => t.days === 30).length >= 2 && CHALLENGE_TEMPLATES.filter((t) => t.days === 90).length >= 2, 'ready-made 7/30/90-day templates')
const seed = createSeed()
const field = challengeField('ch30', 30, seed.roster, 'hbl-vid', today)
ok(field.length > 10 && field.every((f) => f.doneDays <= 30) && new Set(field.map((f) => f.id)).size === field.length, 'challenge field: unique members, valid progress')

// Stories
const stories = createStories()
ok(stories.filter(storyPublic).length === 3 && !storyPublic(stories[3]), 'only trainer-approved stories are public')
ok(!storyPhotosPublic(stories[1]) && storyPhotosPublic(stories[0]), 'photos only with photo consent')

// Minors + diet plans
ok(guardianValid(25) && !guardianValid(16) && !guardianValid(16, { name: 'Sunita', phone: '+91 98450 12345', consent: false }) && guardianValid(16, { name: 'Sunita', phone: '+91 98450 12345', consent: true }) && !guardianValid(16, { name: 'S', phone: '123', consent: true }), 'under-18 needs guardian name, phone and consent')
ok(!aiDietAllowed({ age: 16 }) && !aiDietAllowed({ minor: true, age: 30 }) && aiDietAllowed({ age: 22 }), 'AI diet drafts off for minors')
ok(!dietPlanVisible({ age: 16 }, { review: 'pending' }) && dietPlanVisible({ age: 16 }, { review: 'approved' }) && dietPlanVisible({ age: 30 }, { review: 'pending' }), 'minors see only trainer-approved AI diet plans')
ok(dietPlanProblems(1000, 'Breakfast idli sambar, lunch rice dal').length === 1, 'under 1,200 kcal refused')
ok(dietPlanProblems(1800, 'Take metformin 500 mg after lunch, idli for breakfast').length === 1, 'medicines refused')
ok(dietPlanProblems(1800, 'Breakfast 2 idli + sambar, lunch 2 chapati with dal').length === 0, 'a food-only plan passes')

// Seeds
ok(createEvents().every((e) => e.going.length <= e.capacity && e.date > today.slice(0, 4)), 'events respect capacity')
ok(createThreads().every((t) => t.messages.every((m) => m.from === 'member' || m.from === 'staff')), 'threads well-formed')
ok(createBroadcasts().filter((b) => b.status === 'sent').every((b) => (b.delivered?.inapp ?? b.audience) <= b.audience), 'broadcast history delivered ≤ audience')
ok(demoMeals('m1004', 7, today).every((m) => m.date <= today) && demoMeals('m1004', 7, today).length > 10, 'synthetic food logs for dietitian view')
ok(seed.body.filter((b) => b.muscleKg).length === 4 && seed.body.every((b) => !b.visceralFat || (b.visceralFat >= 1 && b.visceralFat <= 59)), 'body-composition scans seeded only on scan weeks')

if (failed) { console.error(`${failed} phase 6 check(s) failed`); process.exit(1) }
console.log('all phase 6 checks passed')
