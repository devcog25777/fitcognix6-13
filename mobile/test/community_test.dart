import 'package:fitcognix/domain/community.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('community, engagement and trust (Phase 6)', () {
    test('RSVP fills places, then the waitlist; cancelling promotes the first in line', () {
      const e = RsvpState(capacity: 2, going: ['a'], waitlist: []);
      final r1 = rsvp(e, 'b');
      expect(r1.result, RsvpResult.going);
      expect(e.going, ['a']);
      final r2 = rsvp(r1.event, 'c');
      expect(r2.result, RsvpResult.waitlist);
      expect(r2.event.placesLeft, 0);
      expect(rsvp(r2.event, 'c').result, RsvpResult.already);
      final c = cancelRsvp(r2.event, 'a');
      expect(c.promoted, 'c');
      expect(c.event.going, ['b', 'c']);
      expect(cancelRsvp(r2.event, 'c').promoted, isNull);
    });

    test('unread counts are per side', () {
      const m = [ThreadMessage(fromMember: true, read: false), ThreadMessage(fromMember: false, read: false)];
      expect(unreadFor(m, memberSide: true), 1);
      expect(unreadFor(m, memberSide: false), 1);
      expect(unreadFor(markRead(m, memberSide: true), memberSide: true), 0);
      expect(unreadFor(markRead(m, memberSide: true), memberSide: false), 1);
    });

    test('segments match the web and server engines', () {
      final today = DateTime(2026, 12, 9);
      final people = [
        SegmentMember(id: 'a', branchId: 'hbl-vid', expires: DateTime(2026, 12, 12), lastVisit: DateTime(2026, 12, 8)),
        SegmentMember(id: 'b', branchId: 'hbl-vid', expires: DateTime(2026, 12, 20), lastVisit: DateTime(2026, 11, 20)),
        SegmentMember(id: 'c', branchId: 'hbl-gok', expires: DateTime(2026, 12, 9), lastVisit: DateTime(2026, 11, 25)),
        SegmentMember(id: 'd', branchId: 'dwd-sap', expires: DateTime(2026, 12, 1), lastVisit: DateTime(2026, 12, 9)),
      ];
      ids(List<SegmentMember> l) => l.map((m) => m.id).toList();
      expect(ids(segmentMembers(people, Segment.all, 'all', today)), ['a', 'b', 'c', 'd']);
      expect(ids(segmentMembers(people, Segment.branch, 'hbl-vid', today)), ['a', 'b']);
      expect(ids(segmentMembers(people, Segment.expiring7, 'all', today)), ['a', 'c']);
      expect(ids(segmentMembers(people, Segment.inactive14, 'all', today)), ['b', 'c']);
      expect(ids(segmentMembers(people, Segment.classBookers, 'hbl-vid', today, {'a', 'c'})), ['a']);
      expect(receivesBroadcast(promo: true, marketing: false), isFalse);
      expect(receivesBroadcast(promo: false, marketing: false), isTrue);
    });

    test('challenge check-off once a day', () {
      final today = DateTime(2026, 12, 9);
      expect(canCheck(days: 7, doneDays: 3, joinedOn: DateTime(2026, 12, 1), lastCheck: DateTime(2026, 12, 8), today: today), isTrue);
      expect(canCheck(days: 7, doneDays: 3, joinedOn: DateTime(2026, 12, 1), lastCheck: today, today: today), isFalse);
      expect(canCheck(days: 7, doneDays: 7, joinedOn: DateTime(2026, 12, 1), today: today), isFalse);
      expect(canCheck(days: 7, doneDays: 0, today: today), isFalse);
    });

    test('minors, diet plans and stories', () {
      expect(guardianValid(25), isTrue);
      expect(guardianValid(16), isFalse);
      expect(guardianValid(16, name: 'Sunita', phone: '+91 98450 12345', consent: true), isTrue);
      expect(aiDietAllowed(age: 16), isFalse);
      expect(aiDietAllowed(age: 30), isTrue);
      expect(dietPlanProblems(1000, 'idli sambar for breakfast, rice dal lunch').length, 1);
      expect(dietPlanProblems(1800, 'metformin 500 mg after lunch and idli').length, 1);
      expect(dietPlanProblems(1800, 'Breakfast 2 idli + sambar, lunch 2 chapati with dal'), isEmpty);
      expect(storyPublic(status: 'pending', consentQuote: true), isFalse);
      expect(storyPhotosPublic(status: 'approved', consentQuote: true, consentPhotos: false), isFalse);
      expect(visceralBand(9), 'healthy');
      expect(visceralBand(14), 'high');
    });
  });
}
