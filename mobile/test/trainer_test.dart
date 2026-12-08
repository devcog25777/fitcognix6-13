import 'dart:io';

import 'package:fitcognix/core/util.dart';
import 'package:fitcognix/data/app_state.dart';
import 'package:fitcognix/data/catalog.dart';
import 'package:fitcognix/data/seed.dart';
import 'package:fitcognix/features/trainer/trainer_repository.dart';
import 'package:flutter_test/flutter_test.dart';

Catalog loadCatalog() => Catalog.fromJsonStrings(
      foods: File('assets/data/foods.json').readAsStringSync(),
      exercises: File('assets/data/exercises.json').readAsStringSync(),
      programmes: File('assets/data/programmes.json').readAsStringSync(),
    );

void main() {
  final now = DateTime(2026, 12, 8, 10);

  test('member QR parsing and demo check-in', () {
    expect(parseMemberQr('FCX:FCX-HBL-0412:2027-01-15'), (code: 'FCX-HBL-0412', validTill: '2027-01-15'));
    expect(parseMemberQr('hello'), isNull);
    expect(demoCheckin('FCX:A1:2027-01-01', now).ok, isTrue);
    expect(demoCheckin('FCX:A1:2026-12-01', now).ok, isFalse);
    expect(demoCheckin('garbage', now).ok, isFalse);
  });

  test('maps GET /trainers/me/members rows', () {
    final m = AssignedMember.fromApi({
      'id': 'mp1',
      'goal': 'FAT_LOSS',
      'doctorFlag': true,
      'programmeId': 'shred-4',
      'user': {'name': 'Sneha Patil', 'phone': '+919800000000'},
      'body': [
        {'weightKg': 64.2, 'date': '2026-12-05T00:00:00.000Z'},
        {'weightKg': 66.0, 'date': '2026-11-01T00:00:00.000Z'},
      ],
      'attendance': [
        {'checkedIn': '2026-11-28T07:10:00.000Z'},
      ],
      'memberships': [
        {'endsOn': '2026-12-12T00:00:00.000Z'},
      ],
      'aiPlans': [
        {'id': 'a'},
      ],
    });
    expect(m.name, 'Sneha Patil');
    expect(m.goal, 'fat_loss');
    expect(m.weightDelta, closeTo(-1.8, 0.001));
    expect(m.daysSinceVisit(now), 10);
    expect(m.inactive(now), isTrue);
    expect(m.daysToExpiry(now), 4);
    expect(m.pendingPlans, 1);
    expect(m.doctorFlag, isTrue);
  });

  test('demo trainer sees the seeded member and attention-first ordering', () {
    final s = createSeed(loadCatalog(), clock: now);
    final rows = demoAssigned(s, now);
    expect(rows, isNotEmpty);
    expect(rows.any((r) => r.id == 'me' && r.pendingPlans == 1), isTrue);
    final firstActive = rows.indexWhere((r) => !r.inactive(now));
    if (firstActive > 0) expect(rows.take(firstActive).every((r) => r.inactive(now)), isTrue);
  });

  test('app state survives a JSON round trip', () {
    final s = createSeed(loadCatalog(), clock: now)..role = AppRole.trainer;
    final back = AppState.fromJson(s.toJson());
    expect(back.role, AppRole.trainer);
    expect(back.workouts.length, s.workouts.length);
    expect(back.meals.length, s.meals.length);
    expect(back.membership.end, s.membership.end);
    expect(back.profile.name, s.profile.name);
    expect(todayIso(now), '2026-12-08');
  });
}
