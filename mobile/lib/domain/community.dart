// Phase 6 — community, engagement and trust (mirror of web/src/lib/community.ts and server/src/community/engine.ts).
// Pure functions, no Flutter imports, so they run in plain `flutter test`.

enum RsvpResult { going, waitlist, already }

class RsvpState {
  const RsvpState({required this.capacity, required this.going, required this.waitlist});
  final int capacity;
  final List<String> going;
  final List<String> waitlist;

  int get placesLeft => capacity - going.length < 0 ? 0 : capacity - going.length;
}

/// Joins if a place is free, otherwise the waitlist. Never mutates [e].
({RsvpState event, RsvpResult result}) rsvp(RsvpState e, String memberId) {
  if (e.going.contains(memberId) || e.waitlist.contains(memberId)) return (event: e, result: RsvpResult.already);
  if (e.going.length < e.capacity) {
    return (event: RsvpState(capacity: e.capacity, going: [...e.going, memberId], waitlist: e.waitlist), result: RsvpResult.going);
  }
  return (event: RsvpState(capacity: e.capacity, going: e.going, waitlist: [...e.waitlist, memberId]), result: RsvpResult.waitlist);
}

/// Leaves the event or its waitlist; the first person waiting takes a freed place.
({RsvpState event, String? promoted}) cancelRsvp(RsvpState e, String memberId) {
  if (e.waitlist.contains(memberId)) {
    return (event: RsvpState(capacity: e.capacity, going: e.going, waitlist: e.waitlist.where((x) => x != memberId).toList()), promoted: null);
  }
  if (!e.going.contains(memberId)) return (event: e, promoted: null);
  final going = e.going.where((x) => x != memberId).toList();
  if (e.waitlist.isNotEmpty && going.length < e.capacity) {
    final next = e.waitlist.first;
    return (event: RsvpState(capacity: e.capacity, going: [...going, next], waitlist: e.waitlist.sublist(1)), promoted: next);
  }
  return (event: RsvpState(capacity: e.capacity, going: going, waitlist: e.waitlist), promoted: null);
}

// ---------- Messaging ----------
class ThreadMessage {
  const ThreadMessage({required this.fromMember, required this.read});
  final bool fromMember;
  final bool read;
}

/// Unread for a side = messages written by the other side that this side has not opened.
int unreadFor(List<ThreadMessage> messages, {required bool memberSide}) =>
    messages.where((m) => m.fromMember != memberSide && !m.read).length;

List<ThreadMessage> markRead(List<ThreadMessage> messages, {required bool memberSide}) =>
    messages.map((m) => m.fromMember != memberSide && !m.read ? ThreadMessage(fromMember: m.fromMember, read: true) : m).toList();

// ---------- Notification segments ----------
enum Segment { all, branch, expiring7, inactive14, classBookers }

class SegmentMember {
  const SegmentMember({required this.id, required this.branchId, required this.expires, required this.lastVisit});
  final String id;
  final String branchId;
  final DateTime expires;
  final DateTime lastVisit;
}

int _day(DateTime d) => DateTime.utc(d.year, d.month, d.day).millisecondsSinceEpoch ~/ 86400000;

List<SegmentMember> segmentMembers(List<SegmentMember> members, Segment segment, String branch, DateTime today, [Set<String> bookers = const {}]) {
  final t = _day(today);
  return members.where((m) {
    if (branch != 'all' && m.branchId != branch) return false;
    final left = _day(m.expires) - t;
    return switch (segment) {
      Segment.all || Segment.branch => true,
      Segment.expiring7 => left >= 0 && left <= 7,
      Segment.inactive14 => t - _day(m.lastVisit) >= 14,
      Segment.classBookers => bookers.contains(m.id),
    };
  }).toList();
}

/// Promotional broadcasts reach only members who allowed marketing; service messages always go.
bool receivesBroadcast({required bool promo, required bool marketing}) => !promo || marketing;

// ---------- Challenges ----------
bool canCheck({required int days, required int doneDays, DateTime? joinedOn, DateTime? lastCheck, required DateTime today}) =>
    joinedOn != null && (lastCheck == null || _day(lastCheck) != _day(today)) && doneDays < days;

// ---------- Minors, diet plans and stories ----------
bool guardianValid(int age, {String name = '', String phone = '', bool consent = false}) {
  if (age >= 18) return true;
  return name.trim().length > 1 && RegExp(r'^\+?[0-9 ]{10,15}$').hasMatch(phone.trim()) && consent;
}

/// Under-18 members cannot draft AI diet plans; they see only trainer-approved or dietitian-written plans.
bool aiDietAllowed({bool minor = false, int age = 99}) => !(minor || age < 18);

final _medicine = RegExp(
  r'\b(metformin|insulin|thyroxine|levothyroxine|orlistat|statin|atorvastatin|semaglutide|ozempic|steroid|tablets?|capsules?|\d+\s?mg|dosage|dose|prescri\w*|medicines?|medications?|diuretic|laxative)\b',
  caseSensitive: false,
);

/// Dietitian / library diet plans: at least 1,200 kcal and no medicines or dosages.
List<String> dietPlanProblems(int kcal, String text) {
  final out = <String>[];
  if (kcal < 1200) out.add('Plans under 1,200 kcal need a doctor’s supervision.');
  if (_medicine.hasMatch(text)) out.add('Remove medicines, dosages or prescriptions — food only.');
  if (text.trim().length < 20) out.add('Write the plan (at least a few meals).');
  return out;
}

/// A story is public only when approved by a trainer with quote consent; photos need photo consent too.
bool storyPublic({required String status, required bool consentQuote}) => status == 'approved' && consentQuote;
bool storyPhotosPublic({required String status, required bool consentQuote, required bool consentPhotos}) =>
    storyPublic(status: status, consentQuote: consentQuote) && consentPhotos;

/// Visceral fat band on the 1–59 scanner scale.
String visceralBand(num level) => level <= 9 ? 'healthy' : level <= 12 ? 'upper' : 'high';
