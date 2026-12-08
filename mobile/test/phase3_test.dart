import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fitcognix/app.dart';
import 'package:fitcognix/core/config.dart';
import 'package:fitcognix/core/util.dart';
import 'package:fitcognix/data/api/api.dart';
import 'package:fitcognix/data/api/token_store.dart';
import 'package:fitcognix/data/catalog.dart';
import 'package:fitcognix/data/models.dart';
import 'package:fitcognix/domain/derived.dart';
import 'package:fitcognix/domain/food_photo.dart';
import 'package:fitcognix/domain/overload.dart';
import 'package:fitcognix/features/nutrition/food_photo_screen.dart';
import 'package:fitcognix/router.dart';
import 'package:fitcognix/state/app_controller.dart';
import 'package:fitcognix/state/providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Catalog loadCatalog() => Catalog.fromJsonStrings(
      foods: File('assets/data/foods.json').readAsStringSync(),
      exercises: File('assets/data/exercises.json').readAsStringSync(),
      programmes: File('assets/data/programmes.json').readAsStringSync(),
    );

WorkoutLog session(String date, String ex, List<(double, int)> sets) => WorkoutLog(
      id: 'w$date$ex',
      date: date,
      programmeId: 'p',
      dayName: 'Day',
      minutes: 50,
      entries: [ExerciseEntry(ex: ex, sets: [for (final (kg, reps) in sets) SetEntry(reps: reps, kg: kg)])],
    );

class _Adapter implements HttpClientAdapter {
  _Adapter(this.reply);
  final Object reply;
  final requests = <RequestOptions>[];
  final bodies = <String>[];
  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<Uint8List>? body, Future<void>? cancel) async {
    requests.add(o);
    if (body != null) bodies.add(utf8.decode(await body.expand((b) => b).toList(), allowMalformed: true));
    return ResponseBody.fromString(jsonEncode(reply), 201, headers: {Headers.contentTypeHeader: [Headers.jsonContentType]});
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  final cat = loadCatalog();
  const squat = PlanItem(ex: 'back-squat', sets: 3, reps: '8–10', rest: 120);
  final squatEx = cat.exerciseById['back-squat'];

  group('progressive overload', () {
    test('rep ranges parse; time, distance, AMRAP and 5/3/1 give no hint', () {
      expect(repRange('8–12'), (8, 12));
      expect(repRange('6-8'), (6, 8));
      expect(repRange('10'), (10, 10));
      expect(repRange('10/leg'), (10, 10));
      for (final r in ['AMRAP', '30 s', '10 min', '40 m', '4 rounds', '5/3/1']) {
        expect(repRange(r), isNull, reason: r);
      }
    });

    test('no history → no hint', () {
      expect(suggestOverload(item: squat, workouts: const [], exercise: squatEx), isNull);
    });

    test('top of the range on every set → add weight, back to the bottom', () {
      final h = suggestOverload(item: squat, workouts: [session('2026-12-01', 'back-squat', [(60, 10), (60, 10), (60, 10)])], exercise: squatEx)!;
      expect(h.kind, OverloadKind.increaseWeight);
      expect(h.reps, 8);
      expect(h.kg, 60 + weightStep(squatEx));
    });

    test('inside the range → same weight, one more rep', () {
      final h = suggestOverload(item: squat, workouts: [session('2026-12-01', 'back-squat', [(60, 9), (60, 8), (60, 8)])], exercise: squatEx)!;
      expect((h.kind, h.kg, h.reps), (OverloadKind.addReps, 60.0, 9));
    });

    test('missed the bottom once → repeat; twice at the same weight → deload ~10 %', () {
      final once = [session('2026-12-03', 'back-squat', [(70, 8), (70, 7), (70, 6)])];
      expect(suggestOverload(item: squat, workouts: once, exercise: squatEx)!.kind, OverloadKind.repeat);
      final twice = [...once, session('2026-12-01', 'back-squat', [(70, 8), (70, 7), (70, 7)])];
      final h = suggestOverload(item: squat, workouts: twice, exercise: squatEx)!;
      expect(h.kind, OverloadKind.deload);
      expect(h.kg, 62.5);
      expect(h.reps, 8);
    });

    test('skipped sets → repeat even if reps were high', () {
      final h = suggestOverload(item: squat, workouts: [session('2026-12-01', 'back-squat', [(60, 10), (60, 10)])], exercise: squatEx)!;
      expect(h.kind, OverloadKind.repeat);
    });

    test('bodyweight → one more rep a set', () {
      const pushups = PlanItem(ex: 'push-up', sets: 3, reps: '12', rest: 60);
      final h = suggestOverload(item: pushups, workouts: [session('2026-12-01', 'push-up', [(0, 12), (0, 11), (0, 10)])], exercise: cat.exerciseById['push-up'])!;
      expect((h.kind, h.reps), (OverloadKind.bodyweightReps, 11));
    });

    test('step is 5 kg for barbell legs, 2.5 kg for upper body', () {
      expect(weightStep(squatEx), squatEx?.muscle == 'Legs' && squatEx?.equipment == 'Barbell' ? 5 : 2.5);
      expect(weightStep(null), 2.5);
    });
  });

  group('food photo', () {
    test('server items: matched use database values, custom keep the estimate', () {
      final r = PhotoResult.fromJson({
        'providerName': 'Google Gemini',
        'items': [
          {'name': 'Idli', 'displayName': 'Idli', 'foodId': 'idli', 'servings': 1.5, 'serving': '2 pieces (80 g)', 'portion': '3 idlis', 'kcal': 174, 'protein': 6, 'carbs': 36, 'fat': 0.6, 'confidence': 0.9},
          {'name': 'Podi', 'foodId': null, 'servings': 1, 'portion': '1 tbsp', 'kcal': 60, 'protein': 3, 'carbs': 5, 'fat': 3, 'confidence': 0.4},
        ],
      });
      expect(r.items, hasLength(2));
      final idli = r.items[0];
      expect(idli.matched, isTrue);
      expect(idli.level, PhotoConfidence.high);
      expect(idli.macros(cat).kcal, closeTo(cat.foodById['idli']!.kcal * 1.5, 0.01));
      final podi = r.items[1];
      expect(podi.matched, isFalse);
      expect(podi.level, PhotoConfidence.low);
      podi.servings = 2;
      expect(podi.macros(cat).kcal, 120);
    });

    test('reviewed items become meal rows; custom rows count in the day totals', () {
      final demo = demoPhotoResult(cat);
      expect(demo.items.where((i) => i.matched), isNotEmpty);
      expect(demo.items.where((i) => !i.matched), isNotEmpty);
      var n = 0;
      final rows = photoItemsToMeals(cat, demo.items, slot: MealSlot.lunch, date: '2026-12-08', newId: () => 'm${n++}');
      expect(rows, hasLength(demo.items.length));
      expect(rows.every((r) => r.source == 'photo' && r.slot == MealSlot.lunch), isTrue);
      final custom = rows.firstWhere((r) => r.isCustom);
      expect(custom.name, isNotEmpty);
      final sum = demo.items.fold(Macros.zero, (a, i) => a + i.macros(cat));
      expect(totals(cat, rows).kcal, closeTo(sum.kcal, 0.01));
      // JSON round trip keeps the custom values (cache + outbox).
      final back = MealLog.fromJson(jsonDecode(jsonEncode(custom.toJson())) as Json);
      expect((back.name, back.kcal, back.source, back.isCustom), (custom.name, custom.kcal, 'photo', true));
    });

    test('API: photo goes as multipart to /nutrition/photo; custom meals send name and macros', () async {
      final a = _Adapter({'items': <Object>[], 'providerName': 'Groq'});
      final api = FitCognixApi(tokens: MemoryTokenStore(), dio: Dio(BaseOptions(baseUrl: 'http://api.test/api/'))..httpClientAdapter = a);
      await api.foodPhoto([0xff, 0xd8, 0xff, 0xe0], lang: 'kn');
      expect(a.requests.last.uri.path, '/api/nutrition/photo');
      expect(a.requests.last.contentType, startsWith('multipart/form-data'));
      expect(a.bodies.last, contains('name="image"'));
      expect(a.bodies.last, contains('name="lang"'));

      await api.logMeal(MealLog(id: 'ml_1', date: '2026-12-08', slot: MealSlot.dinner, foodId: null, qty: 1, name: 'Podi', kcal: 60, p: 3, c: 5, f: 3, source: 'photo', confidence: 0.4));
      final body = jsonDecode(a.bodies.last) as Json;
      expect(body.containsKey('foodId'), isFalse);
      expect((body['name'], body['kcal'], body['source'], body['clientRef']), ('Podi', 60.0, 'photo', 'ml_1'));
    });
  });

  group('controller + screens', () {
    late ProviderContainer c;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      c = ProviderContainer(overrides: [
        catalogProvider.overrideWithValue(cat),
        prefsProvider.overrideWithValue(prefs),
        tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
      ]);
      c.read(appProvider.notifier).startDemo();
    });
    tearDown(() => c.dispose());

    test('offline demo analyses a photo without the network and logs the reviewed items', () async {
      final app = c.read(appProvider.notifier);
      final r = await app.analyzeFoodPhoto([1, 2, 3]);
      expect(r.demo, isTrue);
      final before = c.read(appProvider)!.meals.length;
      final rows = photoItemsToMeals(cat, r.items, slot: MealSlot.dinner, date: todayIso(), newId: () => newId('ml'));
      app.addMeals(rows);
      expect(c.read(appProvider)!.meals.length, before + rows.length);
    });
  });

  Future<ProviderContainer> pumpApp(WidgetTester tester) async {
    AppConfig.useGoogleFonts = false;
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [catalogProvider.overrideWithValue(cat), prefsProvider.overrideWithValue(prefs), tokenStoreProvider.overrideWithValue(MemoryTokenStore())],
      child: const FitCognixApp(),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('demo-button')));
    await tester.pumpAndSettle();
    return ProviderScope.containerOf(tester.element(find.byType(FitCognixApp)));
  }

  for (final lang in ['en', 'hi', 'kn']) {
    testWidgets('photo review shows estimates and logs the items ($lang)', (tester) async {
      final c = await pumpApp(tester);
      c.read(appProvider.notifier).setLang(lang);
      c.read(routerProvider).go('/nutrition');
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('photo-log-button')), findsOneWidget);

      final nav = Navigator.of(tester.element(find.byKey(const Key('photo-log-button'))), rootNavigator: true);
      final before = c.read(appProvider)!.meals.length;
      nav.push(MaterialPageRoute<void>(
        builder: (_) => FoodPhotoScreen(load: () => c.read(appProvider.notifier).analyzeFoodPhoto([1]), slot: MealSlot.lunch, date: todayIso()),
      ));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const Key('photo-analyzing')), findsOneWidget);
      await tester.pumpAndSettle(const Duration(seconds: 1));
      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('photo-review')), findsOneWidget);
      expect(find.byKey(const Key('photo-item-0')), findsOneWidget);

      await tester.tap(find.byKey(const Key('photo-log')));
      await tester.pumpAndSettle();
      final after = c.read(appProvider)!.meals;
      expect(after.length, greaterThan(before));
      expect(after.where((m) => m.source == 'photo'), isNotEmpty);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('set logger shows an overload hint the member can accept', (tester) async {
    final c = await pumpApp(tester);
    final s = c.read(appProvider)!;
    final day = cat.programmeById[s.profile.programmeId]!.days.first;
    final item = day.items.firstWhere((it) => repRange(it.reps) != null);
    // Last session: top of the range on every set at 40 kg → expect a weight increase.
    final top = repRange(item.reps)!.$2;
    c.read(appProvider.notifier).update((st) => st.workouts.add(session('2099-01-01', item.ex, [for (var i = 0; i < item.sets; i++) (40, top)])));
    c.read(routerProvider).go('/session?day=${Uri.encodeComponent(day.name)}');
    await tester.pumpAndSettle();
    final ei = day.items.indexOf(item);
    final hint = find.byKey(Key('overload-$ei'));
    await tester.scrollUntilVisible(hint, 200, scrollable: find.byType(Scrollable).first);
    expect(hint, findsOneWidget);
    await tester.tap(find.byKey(Key('overload-accept-$ei')));
    await tester.pumpAndSettle();
    expect(find.text('Applied'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
