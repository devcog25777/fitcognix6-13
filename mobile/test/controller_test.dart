import 'dart:io';

import 'package:fitcognix/core/util.dart';
import 'package:fitcognix/data/api/token_store.dart';
import 'package:fitcognix/data/catalog.dart';
import 'package:fitcognix/data/models.dart';
import 'package:fitcognix/domain/derived.dart';
import 'package:fitcognix/state/app_controller.dart';
import 'package:fitcognix/state/providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  late ProviderContainer c;
  late AppController app;
  late Catalog cat;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    cat = Catalog.fromJsonStrings(
      foods: File('assets/data/foods.json').readAsStringSync(),
      exercises: File('assets/data/exercises.json').readAsStringSync(),
      programmes: File('assets/data/programmes.json').readAsStringSync(),
    );
    c = ProviderContainer(overrides: [
      catalogProvider.overrideWithValue(cat),
      prefsProvider.overrideWithValue(prefs),
      tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
    ]);
    app = c.read(appProvider.notifier)..startDemo();
  });
  tearDown(() => c.dispose());

  test('demo seed has a bundled Indian food database and programmes', () {
    expect(cat.foods.length, greaterThanOrEqualTo(130));
    expect(cat.foods.any((f) => f.name.toLowerCase().contains('idli')), isTrue);
    expect(cat.exercises.length, greaterThanOrEqualTo(40));
    expect(cat.programmes, isNotEmpty);
  });

  test('booking, waitlist, cancel with automatic promotion', () async {
    final s = c.read(appProvider)!;
    final open = s.classes.firstWhere((x) => !x.full && !x.booked.contains('me') && x.type != 'PT');
    expect(await app.toggleBooking(open), 'booked');
    expect(await app.toggleBooking(open), 'cancelled');

    final full = s.classes.firstWhere((x) => x.type != 'PT' && !x.booked.contains('me'));
    while (!full.full) {
      full.booked.add('x${full.booked.length}');
    }
    expect(await app.toggleBooking(full), 'waitlisted');
    expect(full.waitlist, contains('me'));
    expect(await app.toggleBooking(full), 'cancelled');
    expect(full.waitlist, isNot(contains('me')));

    // A booked member cancels → the first waitlisted member is promoted.
    full.booked.remove(full.booked.last);
    full.booked.add('me');
    full.waitlist.add('m9999');
    await app.toggleBooking(full);
    expect(full.booked, contains('m9999'));
    expect(full.waitlist, isEmpty);
  });

  test('food, water, body and workout logs update today', () {
    final food = cat.foods.firstWhere((f) => f.name.toLowerCase().contains('idli'));
    final before = totals(cat, c.read(appProvider)!.meals.where((m) => m.date == todayIso())).kcal;
    app.addMeal(MealSlot.breakfast, food.id, 2);
    final after = totals(cat, c.read(appProvider)!.meals.where((m) => m.date == todayIso())).kcal;
    expect(after - before, closeTo(food.kcal * 2, 0.01));

    app.setWater(9);
    expect(c.read(appProvider)!.water[todayIso()], 9);
    app.setWater(99);
    expect(c.read(appProvider)!.water[todayIso()], 30, reason: 'clamped');

    app.addBody(BodyEntry(date: todayIso(), weightKg: 80.4, waistCm: 88));
    expect(c.read(appProvider)!.profile.weightKg, 80.4);

    final n = c.read(appProvider)!.workouts.length;
    app.logWorkout(WorkoutLog(id: 'w', date: todayIso(), programmeId: 'shred-4', dayName: 'Upper A', minutes: 50, entries: [
      ExerciseEntry(ex: 'bench-press', sets: [SetEntry(reps: 8, kg: 60)]),
    ]));
    expect(c.read(appProvider)!.workouts.length, n + 1);
    expect(streak(c.read(appProvider)!), greaterThanOrEqualTo(1));
  });

  test('trainer review approves the pending AI plan', () async {
    final p = c.read(appProvider)!.aiPlans.firstWhere((p) => p.review == 'pending');
    await app.reviewPlan(p.id, approve: true, reviewer: 'Kiran Angadi');
    expect(c.read(appProvider)!.aiPlans.firstWhere((x) => x.id == p.id).review, 'approved');
  });

  test('state persists and sign-out keeps language and theme', () async {
    app
      ..setLang('kn')
      ..setTheme('light');
    await app.signOut();
    final s = c.read(appProvider)!;
    expect((s.signedIn, s.lang, s.theme), (false, 'kn', 'light'));
  });
}
