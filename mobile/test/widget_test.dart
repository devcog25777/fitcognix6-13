import 'dart:io';

import 'package:fitcognix/app.dart';
import 'package:fitcognix/core/config.dart';
import 'package:fitcognix/data/api/token_store.dart';
import 'package:fitcognix/data/app_state.dart';
import 'package:fitcognix/data/catalog.dart';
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

Future<ProviderContainer> pumpApp(WidgetTester tester) async {
  AppConfig.useGoogleFonts = false;
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  tester.view.physicalSize = const Size(1170, 2532);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      catalogProvider.overrideWithValue(loadCatalog()),
      prefsProvider.overrideWithValue(prefs),
      tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
    ],
    child: const FitCognixApp(),
  ));
  await tester.pumpAndSettle();
  return ProviderScope.containerOf(tester.element(find.byType(FitCognixApp)));
}

void main() {
  testWidgets('login → offline demo → Today dashboard', (tester) async {
    final c = await pumpApp(tester);
    expect(find.byKey(const Key('demo-button')), findsOneWidget);
    expect(find.byKey(const Key('server-button')), findsOneWidget);

    await tester.tap(find.byKey(const Key('demo-button')));
    await tester.pumpAndSettle();

    final s = c.read(appProvider)!;
    expect(s.signedIn, isTrue);
    expect(s.source, DataSource.demo);
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.byKey(const Key('tab-desk')), findsNothing, reason: 'members do not get the trainer tab');
  });

  testWidgets('trainer role shows the Desk tab with assigned members', (tester) async {
    final c = await pumpApp(tester);
    await tester.tap(find.byKey(const Key('demo-button')));
    await tester.pumpAndSettle();

    c.read(appProvider.notifier).setRole(AppRole.trainer);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('tab-desk')), findsOneWidget);

    await tester.tap(find.byKey(const Key('tab-desk')));
    await tester.pumpAndSettle();
    expect(find.text('Rahul Hiremath'), findsWidgets);
  });

  testWidgets('language switch re-renders in Hindi and Kannada', (tester) async {
    final c = await pumpApp(tester);
    await tester.tap(find.byKey(const Key('demo-button')));
    await tester.pumpAndSettle();

    c.read(appProvider.notifier).setLang('hi');
    await tester.pumpAndSettle();
    expect(c.read(appProvider)!.lang, 'hi');
    expect(find.text('डेस्क'), findsNothing);

    c.read(appProvider.notifier)
      ..setRole(AppRole.trainer)
      ..setLang('kn');
    await tester.pumpAndSettle();
    expect(find.text('ಡೆಸ್ಕ್'), findsOneWidget);

    c.read(appProvider.notifier).setTheme('light');
    await tester.pumpAndSettle();
    expect(Theme.of(tester.element(find.byType(NavigationBar))).brightness, Brightness.light);
  });

  for (final theme in ['dark', 'light']) {
    for (final lang in ['en', 'hi', 'kn']) {
      testWidgets('every screen renders without errors ($lang, $theme)', (tester) async {
        final c = await pumpApp(tester);
        await tester.tap(find.byKey(const Key('demo-button')));
        await tester.pumpAndSettle();
        c.read(appProvider.notifier)
          ..setRole(AppRole.trainer)
          ..setLang(lang)
          ..setTheme(theme);
        await tester.pumpAndSettle();
        final router = c.read(routerProvider);
        for (final path in ['/today', '/train', '/nutrition', '/progress', '/more', '/desk', '/classes', '/membership', '/community', '/coach', '/form-check', '/settings', '/session', '/messages', '/messages/th-me-kiran', '/inbox', '/privacy']) {
          router.go(path);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: path);
          expect(router.routerDelegate.currentConfiguration.uri.path, path);
        }
      });
    }
  }
}
