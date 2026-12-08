// Phase 6 on the phone: challenge templates, group activities, success stories, member–staff
// threads, the notification inbox and the privacy centre. Mirrors web/src/data/community.ts so the
// offline demo shows the same studio; in live mode these are filled from the API.
import '../core/util.dart';
import '../domain/community.dart';
import 'models.dart';

// ---------- Challenge templates ----------
class ChallengeTemplate {
  const ChallengeTemplate(this.id, this.days, this.title, this.metric, this.blurb, this.icon, this.members);
  final String id, title, metric, blurb, icon;
  final int days, members;
}

const challengeTemplates = [
  ChallengeTemplate('ch7', 7, '7-day hydration', '10 glasses a day', 'Tick it off once you hit your water goal.', 'droplet', 412),
  ChallengeTemplate('tpl-sugar7', 7, '7-day no added sugar', 'No sweets, sugary chai or cool drinks', 'Fruit is fine. Filter coffee without sugar counts.', 'leaf', 268),
  ChallengeTemplate('tpl-sleep7', 7, '7-day sleep reset', 'In bed by 10:30, 7+ hours', 'Phone outside the bedroom helps more than you think.', 'moon', 191),
  ChallengeTemplate('ch30', 30, '30-day 10k steps', '10,000 steps daily', 'Walks after lunch and dinner get you most of the way.', 'footprints', 537),
  ChallengeTemplate('tpl-plank30', 30, '30-day plank ladder', 'Plank daily, +5 s each day from 30 s', 'Straight line from head to heels — stop when the hips sag.', 'dumbbell', 233),
  ChallengeTemplate('tpl-protein30', 30, '30-day protein target', 'Hit your protein target every day', 'Dal, paneer, curd, eggs, chana — log it in Nutrition.', 'flame', 318),
  ChallengeTemplate('ch90', 90, '90-day transformation', 'Train 4× a week, log meals', 'Monthly check-in with your trainer and a body-composition scan.', 'trophy', 146),
  ChallengeTemplate('tpl-sunrise90', 90, '90-day sunrise club', 'Move for 20 min before 7 am', 'Walk, run, yoga or a class — anything that gets you out early.', 'sun', 97),
];
final templateById = {for (final t in challengeTemplates) t.id: t};

/// Adds any template the member has not seen yet, so all eight are joinable.
List<Challenge> withTemplates(List<Challenge> mine) => [
      ...mine,
      for (final t in challengeTemplates)
        if (!mine.any((c) => c.id == t.id || c.template == t.id)) Challenge(id: t.id, days: t.days, title: t.title, metric: t.metric, doneDays: 0, template: t.id),
    ];

/// Days the member is behind: days since joining (today included) minus days checked off.
int daysBehind(Challenge c, [String? today]) {
  if (c.joinedOn == null) return 0;
  final elapsed = (daysBetween(c.joinedOn!, today ?? todayIso()) + 1).clamp(0, c.days);
  return (elapsed - c.doneDays).clamp(0, c.days);
}

class FieldRow {
  const FieldRow(this.id, this.name, this.doneDays);
  final String id, name;
  final int doneDays;
}

/// Deterministic simulated participants for a challenge leaderboard in the member's branch (demo only).
List<FieldRow> challengeField(String templateId, int days, List<RosterMember> roster, String branchId) {
  var seed = 0;
  for (final c in templateId.codeUnits) {
    seed = (seed * 33 + c) & 0x7fffffff;
  }
  double r() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  }

  final pool = roster.where((m) => m.id != 'me' && m.branchId == branchId).toList();
  final out = <FieldRow>[];
  for (var k = 0; k < (pool.length < 24 ? pool.length : 24); k++) {
    final m = pool[(r() * pool.length).floor() % pool.length];
    if (out.any((x) => x.id == m.id)) continue;
    final ago = (r() * (days < 40 ? days : 40)).floor();
    final possible = days < ago + 1 ? days : ago + 1;
    final parts = m.name.split(' ');
    out.add(FieldRow(m.id, parts.length > 1 ? '${parts.first} ${parts[1][0]}.' : m.name, (possible * (0.45 + r() * 0.55)).round()));
  }
  return out;
}

// ---------- Group activities ----------
class GroupEvent {
  GroupEvent({
    required this.id, required this.kind, required this.title, required this.date, required this.time, required this.place,
    required this.mapQuery, required this.branchId, required this.host, required this.capacity, required this.going,
    required this.waitlist, required this.level, required this.notes, this.goingCount, this.waitCount,
  });
  final String id, kind, title, date, time, place, mapQuery, branchId, host, level, notes;
  final int capacity;
  List<String> going, waitlist;

  /// Live mode only knows the counts, not the other members' ids.
  int? goingCount, waitCount;

  int get goingN => goingCount ?? going.length;
  int get waitN => waitCount ?? waitlist.length;
  int get placesLeft => capacity - goingN < 0 ? 0 : capacity - goingN;
  bool isGoing(String me) => going.contains(me);
  int waitPosition(String me) => waitlist.indexOf(me) + 1;
  RsvpState get rsvpState => RsvpState(capacity: capacity, going: going, waitlist: waitlist);

  Json toJson() => {
        'id': id, 'kind': kind, 'title': title, 'date': date, 'time': time, 'place': place, 'mapQuery': mapQuery, 'branchId': branchId,
        'host': host, 'capacity': capacity, 'going': going, 'waitlist': waitlist, 'level': level, 'notes': notes, 'goingCount': goingCount, 'waitCount': waitCount,
      };
  factory GroupEvent.fromJson(Json j) => GroupEvent(
        id: '${j['id']}', kind: '${j['kind'] ?? 'social'}', title: '${j['title']}', date: '${j['date']}', time: '${j['time'] ?? ''}',
        place: '${j['place'] ?? ''}', mapQuery: '${j['mapQuery'] ?? j['place'] ?? ''}', branchId: '${j['branchId'] ?? ''}', host: '${j['host'] ?? ''}',
        capacity: (j['capacity'] as num?)?.toInt() ?? 20, going: [for (final x in j['going'] as List? ?? const []) '$x'],
        waitlist: [for (final x in j['waitlist'] as List? ?? const []) '$x'], level: '${j['level'] ?? ''}', notes: '${j['notes'] ?? ''}',
        goingCount: (j['goingCount'] as num?)?.toInt(), waitCount: (j['waitCount'] as num?)?.toInt(),
      );

  /// Shape of GET /api/events (counts plus `mine`).
  factory GroupEvent.fromApi(Json j) {
    final starts = DateTime.tryParse('${j['startsAt']}')?.toLocal() ?? DateTime.now();
    final mine = j['mine'] as Json?;
    final status = '${mine?['status'] ?? ''}';
    final pos = (mine?['position'] as num?)?.toInt() ?? 0;
    final going = (j['going'] as num?)?.toInt() ?? 0;
    final wait = (j['waitlist'] as num?)?.toInt() ?? 0;
    return GroupEvent(
      id: '${j['id']}', kind: '${j['kind'] ?? 'social'}'.toLowerCase(), title: '${j['title']}', date: isoDate(starts),
      time: '${starts.hour.toString().padLeft(2, '0')}:${starts.minute.toString().padLeft(2, '0')}', place: '${j['place'] ?? ''}',
      mapQuery: '${j['mapQuery'] ?? j['place'] ?? ''}', branchId: '${j['branchId'] ?? ''}', host: '${j['hostName'] ?? ''}',
      capacity: (j['capacity'] as num?)?.toInt() ?? 20,
      going: [if (status == 'GOING') 'me'],
      waitlist: [if (status == 'WAITLIST') ...[for (var i = 1; i < pos; i++) 'w$i', 'me']],
      level: '${j['level'] ?? ''}', notes: '${j['notes'] ?? ''}', goingCount: going, waitCount: wait,
    );
  }
}

String _nextWeekday(DateTime now, int weekday, [int plusWeeks = 0]) {
  // weekday: 0 = Sunday … 6 = Saturday (like JS getDay)
  final cur = now.weekday % 7;
  var add = (weekday - cur + 7) % 7;
  if (add == 0) add = 7;
  return isoDate(addDays(now, add + plusWeeks * 7));
}

List<String> _crowd(int n, int offset) => [for (var k = 0; k < n; k++) 'm${1001 + ((k * 11 + offset) % 300)}'];

List<GroupEvent> createEvents(DateTime now) => [
      GroupEvent(id: 'ev-run', kind: 'run', title: 'Sunday run club · 5 / 10 km', date: _nextWeekday(now, 0), time: '06:00', place: 'Unkal Lake, Hubballi (main gate)', mapQuery: 'Unkal Lake Hubballi', branchId: 'hbl-vid', host: 'Santosh Patil', capacity: 40, going: _crowd(31, 2), waitlist: [], level: 'All paces', notes: 'Two groups: 5 km easy and 10 km steady. Water and banana at the finish. Bring your own bottle — no plastic.'),
      GroupEvent(id: 'ev-yoga', kind: 'yoga', title: 'Sunrise yoga by the lake', date: _nextWeekday(now, 6), time: '06:30', place: 'Unkal Lake garden, Hubballi', mapQuery: 'Unkal Lake garden Hubballi', branchId: 'hbl-vid', host: 'Pooja Kulkarni', capacity: 25, going: _crowd(25, 5), waitlist: _crowd(3, 200), level: 'Beginner friendly', notes: 'Bring a mat and a towel. 60 minutes of flow and breath work, then tender coconut.'),
      GroupEvent(id: 'ev-trek', kind: 'trek', title: 'Kalghatgi forest trek', date: _nextWeekday(now, 0, 1), time: '05:30', place: 'Kalghatgi (bus from FitCognix Vidyanagar)', mapQuery: 'Kalghatgi Karnataka', branchId: 'hbl-vid', host: 'Kiran Angadi', capacity: 20, going: _crowd(14, 9), waitlist: [], level: 'Moderate · 9 km', notes: 'Shared bus leaves the studio at 5:30. Trail shoes, 2 L water, cap. ₹350 for the bus, paid at the desk.'),
      GroupEvent(id: 'ev-cycle', kind: 'cycle', title: 'Dharwad university loop ride', date: _nextWeekday(now, 6, 1), time: '06:15', place: 'Karnatak University gate, Dharwad', mapQuery: 'Karnatak University Dharwad', branchId: 'dwd-sap', host: 'Ananya Rao', capacity: 18, going: _crowd(9, 30), waitlist: [], level: '20 km · easy', notes: 'Helmets compulsory. Rental cycles from Saptapur branch on request.'),
      GroupEvent(id: 'ev-social', kind: 'social', title: 'Healthy potluck & member meet', date: _nextWeekday(now, 5, 1), time: '19:00', place: 'FitCognix Gokul Road, rooftop', mapQuery: 'Gokul Road Hubballi', branchId: 'hbl-gok', host: 'Deepa Shettar', capacity: 50, going: _crowd(22, 60), waitlist: [], level: 'Everyone', notes: 'Bring one high-protein dish (veg or non-veg, labelled). Zumba warm-up at 7.'),
    ];

// ---------- Success stories ----------
class Story {
  Story({
    required this.id, required this.memberId, required this.name, required this.branchId, required this.goal, required this.weeks,
    required this.beforeKg, required this.afterKg, required this.quote, required this.status, required this.consentQuote,
    required this.consentPhotos, required this.consentAt, this.reviewer, this.cheers = 0, this.cheered = false, required this.createdAt,
  });
  final String id, memberId, name, branchId, goal, quote, createdAt;
  final int weeks;
  final double beforeKg, afterKg;
  String status; // pending | approved | changes
  bool consentQuote, consentPhotos, cheered;
  String consentAt;
  String? reviewer;
  int cheers;

  bool get public => storyPublic(status: status, consentQuote: consentQuote);
  bool get photosPublic => storyPhotosPublic(status: status, consentQuote: consentQuote, consentPhotos: consentPhotos);
  double get changeKg => ((afterKg - beforeKg) * 10).round() / 10;

  Json toJson() => {
        'id': id, 'memberId': memberId, 'name': name, 'branchId': branchId, 'goal': goal, 'weeks': weeks, 'beforeKg': beforeKg, 'afterKg': afterKg,
        'quote': quote, 'status': status, 'consentQuote': consentQuote, 'consentPhotos': consentPhotos, 'consentAt': consentAt, 'reviewer': reviewer,
        'cheers': cheers, 'cheered': cheered, 'createdAt': createdAt,
      };
  factory Story.fromJson(Json j) => Story(
        id: '${j['id']}', memberId: '${j['memberId'] ?? ''}', name: '${j['name'] ?? j['displayName'] ?? ''}', branchId: '${j['branchId'] ?? ''}', goal: '${j['goal'] ?? ''}',
        weeks: (j['weeks'] as num?)?.toInt() ?? 0, beforeKg: (j['beforeKg'] as num?)?.toDouble() ?? 0, afterKg: (j['afterKg'] as num?)?.toDouble() ?? 0,
        quote: '${j['quote'] ?? ''}', status: switch ('${j['status'] ?? 'pending'}'.toLowerCase()) { 'rejected' => 'changes', final v => v }, consentQuote: j['consentQuote'] != false,
        consentPhotos: j['consentPhotos'] == true, consentAt: '${j['consentAt'] ?? ''}', reviewer: j['reviewer'] as String?,
        cheers: (j['cheers'] as num?)?.toInt() ?? 0, cheered: j['cheered'] == true, createdAt: '${j['createdAt'] ?? ''}'.split('T').first,
      );
}

List<Story> createStories(DateTime now) {
  Story s(String id, String memberId, String name, String branchId, String goal, int weeks, double b, double a, String quote, String status, int ago,
          {bool photos = true, String? reviewer = 'Kiran Angadi', int cheers = 0}) =>
      Story(
        id: id, memberId: memberId, name: name, branchId: branchId, goal: goal, weeks: weeks, beforeKg: b, afterKg: a, quote: quote, status: status,
        consentQuote: true, consentPhotos: photos, consentAt: isoDate(addDays(now, -ago - 1)), reviewer: status == 'approved' ? reviewer : null,
        cheers: cheers, createdAt: isoDate(addDays(now, -ago)),
      );
  return [
    s('st1', 'm1012', 'Akshata B.', 'hbl-vid', 'Fat loss', 16, 74, 63.5, 'I stopped crash dieting. Jolada rotti, dal and three strength days a week — that’s it. Kiran sir fixed my squat in week two and I haven’t missed a Monday since.', 'approved', 21, cheers: 128),
    s('st2', 'm1044', 'Manjunath H.', 'hbl-gok', 'Weight gain', 20, 58, 66, 'Five meals, a lot of ragi mudde and progressive overload. Santosh kept me honest with the logbook.', 'approved', 40, photos: false, reviewer: 'Santosh Patil', cheers: 87),
    s('st3', 'm1090', 'Spoorti K.', 'dwd-sap', 'Transformation', 12, 69, 64, 'After my second baby I wanted strength back, not just a number. The plank ladder and Sunday walks did it.', 'approved', 9, reviewer: 'Ananya Rao', cheers: 54),
    s('st4', 'm1131', 'Irfan M.', 'hbl-vid', 'Fat loss', 14, 97, 86.5, 'Never thought I would enjoy kickboxing at 38. Lost 10 kg and my BP readings are better — my doctor is happy.', 'pending', 1),
  ];
}

// ---------- Messaging ----------
class Msg {
  Msg({required this.id, required this.fromMember, required this.text, required this.ts, required this.read, this.flags = const []});
  final String id, text, ts;
  final bool fromMember;
  bool read;
  final List<String> flags;
  Json toJson() => {'id': id, 'fromMember': fromMember, 'text': text, 'ts': ts, 'read': read, 'flags': flags};
  factory Msg.fromJson(Json j) => Msg(
        id: '${j['id']}', fromMember: j['fromMember'] == true, text: '${j['text'] ?? j['body'] ?? ''}', ts: '${j['ts'] ?? j['createdAt'] ?? ''}',
        read: j['read'] == true || j['readAt'] != null, flags: [for (final f in j['flags'] as List? ?? const []) '$f'],
      );
  ThreadMessage get domain => ThreadMessage(fromMember: fromMember, read: read);
}

class MsgThread {
  MsgThread({required this.id, required this.memberId, required this.memberName, required this.staffId, required this.staffName, required this.staffRole, required this.messages, this.serverUnread});
  final String id, memberId, memberName, staffId, staffName, staffRole; // staffRole: trainer | dietitian
  List<Msg> messages;

  /// Live list rows carry only the counter, not every message.
  int? serverUnread;

  int unread({required bool memberSide}) => serverUnread ?? unreadFor([for (final m in messages) m.domain], memberSide: memberSide);
  Msg? get last => messages.isEmpty ? null : messages.last;

  Json toJson() => {
        'id': id, 'memberId': memberId, 'memberName': memberName, 'staffId': staffId, 'staffName': staffName, 'staffRole': staffRole,
        'messages': messages.map((m) => m.toJson()).toList(), 'serverUnread': serverUnread,
      };
  factory MsgThread.fromJson(Json j) => MsgThread(
        id: '${j['id']}', memberId: '${j['memberId']}', memberName: '${j['memberName'] ?? ''}', staffId: '${j['staffId']}', staffName: '${j['staffName'] ?? ''}',
        staffRole: '${j['staffRole'] ?? 'trainer'}', messages: [for (final m in j['messages'] as List? ?? const []) Msg.fromJson(m as Json)],
        serverUnread: (j['serverUnread'] as num?)?.toInt(),
      );
}

List<MsgThread> createThreads(DateTime now) {
  String ts(int daysAgo, int h, [int m = 0]) {
    final d = addDays(now, -daysAgo);
    return DateTime(d.year, d.month, d.day, h, m).toIso8601String();
  }

  MsgThread t(String id, String memberId, String memberName, String staffId, String staffName, String role, List<Msg> msgs) =>
      MsgThread(id: id, memberId: memberId, memberName: memberName, staffId: staffId, staffName: staffName, staffRole: role, messages: msgs);
  return [
    t('th-me-kiran', 'me', 'Rahul Hiremath', 't-kiran', 'Kiran Angadi', 'trainer', [
      Msg(id: 'tm1', fromMember: true, text: 'Sir, left knee felt a bit off on the last set of squats yesterday. Not pain, just a pinch.', ts: ts(2, 19, 12), read: true),
      Msg(id: 'tm2', fromMember: false, text: 'Thanks for telling me. Keep squats at RPE 7 this week and add box squats to depth. If it turns into pain, stop and we’ll check it together on Thursday.', ts: ts(2, 20, 5), read: true),
      Msg(id: 'tm3', fromMember: false, text: 'Also — great job on 17 visits this month. Saturday PT is moved to 7:30 am, ok?', ts: ts(0, 8, 40), read: false),
    ]),
    t('th-me-shweta', 'me', 'Rahul Hiremath', 'd-shweta', 'Shweta Desai', 'dietitian', [
      Msg(id: 'tm4', fromMember: false, text: 'Hi Rahul, I’ve put up your dietitian plan. Try it for two weeks and tell me what doesn’t fit your office days.', ts: ts(1, 11), read: false),
    ]),
    t('th-1004-kiran', 'm1004', 'Vinay Kulkarni', 't-kiran', 'Kiran Angadi', 'trainer', [
      Msg(id: 'tm5', fromMember: true, text: 'Can I shift tomorrow’s PT to 6 pm? Office meeting.', ts: ts(0, 9, 15), read: false),
    ]),
    t('th-1009-kiran', 'm1009', 'Sneha Patil', 't-kiran', 'Kiran Angadi', 'trainer', [
      Msg(id: 'tm6', fromMember: true, text: 'Scan done — 1.4 kg down! Thank you.', ts: ts(1, 18, 30), read: true),
      Msg(id: 'tm7', fromMember: false, text: 'Brilliant. Same plan, add one walk on Sunday.', ts: ts(1, 19), read: true),
    ]),
  ];
}

// ---------- Inbox ----------
class InboxItem {
  InboxItem({required this.id, required this.ts, required this.kind, required this.title, required this.body, this.link, required this.read});
  final String id, ts, kind, title, body;
  final String? link;
  bool read;
  Json toJson() => {'id': id, 'ts': ts, 'kind': kind, 'title': title, 'body': body, 'link': link, 'read': read};
  factory InboxItem.fromJson(Json j) => InboxItem(
        id: '${j['id']}', ts: '${j['ts'] ?? j['createdAt'] ?? ''}', kind: '${j['kind'] ?? j['template'] ?? 'info'}', title: '${j['title'] ?? ''}',
        body: '${j['body'] ?? ''}', link: j['link'] as String?, read: j['read'] == true || j['readAt'] != null,
      );
}

List<InboxItem> createInbox(DateTime now) {
  String ts(int daysAgo, int h) {
    final d = addDays(now, -daysAgo);
    return DateTime(d.year, d.month, d.day, h).toIso8601String();
  }

  return [
    InboxItem(id: 'in1', ts: ts(0, 8), kind: 'message', title: 'Kiran Angadi sent a message', body: 'Saturday PT is moved to 7:30 am, ok?', link: '/messages', read: false),
    InboxItem(id: 'in2', ts: ts(1, 11), kind: 'plan', title: 'Your dietitian plan is ready', body: 'Shweta Desai wrote a 2,100 kcal plan for you.', link: '/nutrition', read: false),
    InboxItem(id: 'in3', ts: ts(1, 17), kind: 'event', title: 'Sunday run club at Unkal Lake', body: '5 and 10 km groups, 6:00 am. 9 places left — RSVP in Community.', link: '/community', read: false),
    InboxItem(id: 'in4', ts: ts(3, 10), kind: 'renewal', title: 'Membership ends soon', body: 'Renew early with NEWYEAR15 for 15 % off the quarterly plan.', link: '/membership', read: true),
    InboxItem(id: 'in5', ts: ts(5, 7), kind: 'challenge', title: 'Halfway there!', body: '30-day 10k steps — 15 of 30 days done.', link: '/community', read: true),
  ];
}

// ---------- Privacy ----------
class ConsentRec {
  ConsentRec(this.granted, this.at);
  bool granted;
  String at;
  Json toJson() => {'granted': granted, 'at': at};
  factory ConsentRec.fromJson(Json j) => ConsentRec(j['granted'] == true, '${j['at'] ?? ''}');
}

/// Consent kinds shown in the privacy centre and their API names.
const consentKinds = {'health': 'HEALTH_DATA', 'photos': 'PHOTOS', 'ai': 'AI_PROCESSING', 'marketing': 'MARKETING'};

class Guardian {
  Guardian({required this.name, required this.phone, required this.consent, required this.at});
  final String name, phone, at;
  final bool consent;
  Json toJson() => {'name': name, 'phone': phone, 'consent': consent, 'at': at};
  factory Guardian.fromJson(Json j) => Guardian(name: '${j['name'] ?? ''}', phone: '${j['phone'] ?? ''}', consent: j['consent'] == true, at: '${j['at'] ?? ''}');
}

/// All Phase 6 state, stored under `p6` in the AppState JSON.
class Phase6 {
  Phase6({required this.events, required this.stories, required this.threads, required this.inbox, required this.consents, this.guardian});
  List<GroupEvent> events;
  List<Story> stories;
  List<MsgThread> threads;
  List<InboxItem> inbox;
  Map<String, ConsentRec> consents;
  Guardian? guardian;

  bool consent(String k) => consents[k]?.granted ?? (k == 'ai' || k == 'photos');
  bool get aiAllowed => consent('ai');

  static Map<String, ConsentRec> defaultConsents(String at, {bool health = false}) =>
      {'health': ConsentRec(health, at), 'photos': ConsentRec(true, at), 'ai': ConsentRec(true, at), 'marketing': ConsentRec(false, at)};

  factory Phase6.empty() => Phase6(events: [], stories: [], threads: [], inbox: [], consents: defaultConsents(todayIso()));

  factory Phase6.seed(DateTime now) => Phase6(
        events: createEvents(now),
        stories: createStories(now),
        threads: createThreads(now),
        inbox: createInbox(now),
        consents: defaultConsents(isoDate(now)),
      );

  Phase6 copy() => Phase6(events: List.of(events), stories: List.of(stories), threads: List.of(threads), inbox: List.of(inbox), consents: Map.of(consents), guardian: guardian);

  Json toJson() => {
        'events': events.map((e) => e.toJson()).toList(),
        'stories': stories.map((e) => e.toJson()).toList(),
        'threads': threads.map((e) => e.toJson()).toList(),
        'inbox': inbox.map((e) => e.toJson()).toList(),
        'consents': consents.map((k, v) => MapEntry(k, v.toJson())),
        'guardian': guardian?.toJson(),
      };

  factory Phase6.fromJson(Json j) {
    List<T> list<T>(String k, T Function(Json) f) => (j[k] as List? ?? const []).map((e) => f(e as Json)).toList();
    final c = (j['consents'] as Map? ?? const {}).map((k, v) => MapEntry('$k', ConsentRec.fromJson(v as Json)));
    return Phase6(
      events: list('events', GroupEvent.fromJson),
      stories: list('stories', Story.fromJson),
      threads: list('threads', MsgThread.fromJson),
      inbox: list('inbox', InboxItem.fromJson),
      consents: {...defaultConsents(todayIso()), ...c},
      guardian: j['guardian'] == null ? null : Guardian.fromJson(j['guardian'] as Json),
    );
  }
}
