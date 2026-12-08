import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../data/app_state.dart';
import '../../data/models.dart';
import '../../data/seed.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';

/// One row on the trainer desk: who the member is and what needs attention.
class AssignedMember {
  const AssignedMember({
    required this.id,
    required this.name,
    required this.phone,
    required this.goal,
    required this.lastVisit,
    required this.expires,
    required this.startWeight,
    required this.currentWeight,
    required this.pendingPlans,
    this.programmeId,
    this.doctorFlag = false,
  });
  final String id, name, phone, goal;
  final String? lastVisit, expires, programmeId;
  final double? startWeight, currentWeight;
  final int pendingPlans;
  final bool doctorFlag;

  int? daysSinceVisit([DateTime? now]) => lastVisit == null ? null : daysBetween(lastVisit!, todayIso(now));
  int? daysToExpiry([DateTime? now]) => expires == null ? null : daysBetween(todayIso(now), expires!);
  bool inactive([DateTime? now]) => (daysSinceVisit(now) ?? 99) >= 7;
  double? get weightDelta => startWeight == null || currentWeight == null ? null : currentWeight! - startWeight!;

  /// Maps a row of `GET /trainers/me/members` (Prisma memberProfile with user, body, attendance, memberships, aiPlans).
  factory AssignedMember.fromApi(Json j) {
    final user = j['user'] as Json? ?? const {};
    final body = (j['body'] as List? ?? const []).cast<Json>();
    final att = (j['attendance'] as List? ?? const []).cast<Json>();
    final ms = (j['memberships'] as List? ?? const []).cast<Json>();
    String? day(Object? v) => v == null ? null : '$v'.split('T').first;
    double? kg(Json? b) => (b?['weightKg'] as num?)?.toDouble();
    return AssignedMember(
      id: '${j['id']}',
      name: '${user['name'] ?? 'Member'}',
      phone: '${user['phone'] ?? ''}',
      goal: '${j['goal'] ?? 'general'}'.toLowerCase(),
      lastVisit: att.isEmpty ? null : day(att.first['checkedIn']),
      expires: ms.isEmpty ? null : day(ms.first['endsOn']),
      currentWeight: body.isEmpty ? null : kg(body.first),
      startWeight: body.length < 2 ? null : kg(body.last),
      pendingPlans: (j['aiPlans'] as List?)?.length ?? 0,
      programmeId: j['programmeId'] as String?,
      doctorFlag: j['doctorFlag'] == true,
    );
  }

  factory AssignedMember.fromRoster(RosterMember r, {int pendingPlans = 0}) => AssignedMember(
        id: r.id,
        name: r.name,
        phone: r.phone,
        goal: r.goal,
        lastVisit: r.lastVisit,
        expires: r.expires,
        startWeight: r.startWeight,
        currentWeight: r.currentWeight,
        pendingPlans: pendingPlans,
        programmeId: r.programmeId,
      );
}

/// Demo trainer: Kiran Angadi at Vidyanagar, the seeded member's coach.
const demoTrainerId = 't-kiran';

List<AssignedMember> demoAssigned(AppState s, [DateTime? now]) {
  final pending = s.aiPlans.where((p) => p.review == 'pending').length;
  final rows = makeRoster(now).where((m) => m.trainerId == demoTrainerId).map((m) => AssignedMember.fromRoster(m, pendingPlans: m.id == 'me' ? pending : 0)).toList();
  // Attention first: overdue visits, then soonest expiry.
  rows.sort((a, b) {
    final ia = a.inactive(now) ? 0 : 1, ib = b.inactive(now) ? 0 : 1;
    if (ia != ib) return ia - ib;
    return (a.daysToExpiry(now) ?? 999).compareTo(b.daysToExpiry(now) ?? 999);
  });
  return rows;
}

/// Assigned members: from the API in live mode, from the seeded roster in demo mode.
final assignedMembersProvider = FutureProvider.autoDispose<List<AssignedMember>>((ref) async {
  final s = ref.watch(appProvider);
  if (s == null) return const [];
  if (s.source == DataSource.live) {
    final rows = await ref.read(apiProvider).myTrainerMembers();
    return rows.map(AssignedMember.fromApi).toList();
  }
  return demoAssigned(s);
});

/// Safety-flagged coach questions: `[{at, flags, memberId, name}]`. Demo shows one example.
final trainerFlagsProvider = FutureProvider.autoDispose<List<Json>>((ref) async {
  final s = ref.watch(appProvider);
  if (s == null) return const [];
  if (s.source == DataSource.live) return ref.read(apiProvider).trainerFlags();
  return [
    {'at': isoDate(addDays(DateTime.now(), -1)), 'flags': ['injury'], 'memberId': 'me', 'name': s.profile.name},
  ];
});

/// Parses the member card QR `FCX:<memberCode>:<validTill>`; null if it isn't one.
({String code, String validTill})? parseMemberQr(String raw) {
  final m = RegExp(r'^FCX:([A-Za-z0-9-]+):(\d{4}-\d{2}-\d{2})$').firstMatch(raw.trim());
  return m == null ? null : (code: m.group(1)!, validTill: m.group(2)!);
}

/// Demo check-in: validates the card locally the way the server does (expired cards are refused).
({bool ok, String message}) demoCheckin(String raw, [DateTime? now]) {
  final qr = parseMemberQr(raw);
  if (qr == null) return (ok: false, message: 'Not a FitCognix member card');
  if (qr.validTill.compareTo(todayIso(now)) < 0) return (ok: false, message: '${qr.code}: membership expired — renew at the desk or in the app');
  return (ok: true, message: '${qr.code} · valid till ${fmtDate(qr.validTill, 'd MMM yyyy')}');
}

String apiError(Object e) => e is ApiException ? e.message : '$e';
