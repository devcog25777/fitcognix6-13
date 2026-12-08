// Phase 6 on the phone: controller rules in the offline demo and the new screens.
import 'dart:convert';
import 'dart:io';

import 'package:fitcognix/data/api/token_store.dart';
import 'package:fitcognix/data/app_state.dart';
import 'package:fitcognix/data/catalog.dart';
import 'package:fitcognix/data/models.dart';
import 'package:fitcognix/data/phase6.dart';
import 'package:fitcognix/router.dart';
import 'package:fitcognix/state/app_controller.dart';
import 'package:fitcognix/state/providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'widget_test.dart' show pumpApp;

void main() {
  group('Phase 6 controller (offline demo)', () {
    late ProviderContainer c;
    late AppController app;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final cat = Catalog.fromJsonStrings(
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

    AppState s() => c.read(appProvider)!;

    test('all eight ready-made challenges are offered; check-off once a day; days-behind nudge', () async {
      expect(s().challenges.length, 8);
      expect({for (final t in challengeTemplates) t.days}, {7, 30, 90});
      await app.joinChallenge('tpl-sugar7');
      await app.markChallenge('tpl-sugar7');
      await app.markChallenge('tpl-sugar7');
      expect(s().challenges.firstWhere((x) => x.id == 'tpl-sugar7').doneDays, 1, reason: 'one check-off per day');
      final ch30 = s().challenges.firstWhere((x) => x.id == 'ch30');
      expect(daysBehind(ch30), greaterThan(0), reason: 'seed joined 18 days ago with 15 done');
    });

    test('finishing a challenge lands in the inbox', () async {
      final ch = s().challenges.firstWhere((x) => x.id == 'ch7')..doneDays = 6;
      ch.lastCheck = null;
      final before = s().p6.inbox.length;
      await app.markChallenge('ch7');
      expect(s().p6.inbox.length, before + 1);
      expect(s().p6.inbox.first.kind, 'challenge');
      expect(app.unreadInbox, greaterThan(0));
    });

    test('RSVP: a place while there is room, the waitlist when full, promotion on leave', () async {
      expect(await app.rsvpEvent('ev-run'), 'going');
      expect(await app.rsvpEvent('ev-run'), 'already');
      expect(await app.rsvpEvent('ev-yoga'), 'waitlist');
      final yoga = s().p6.events.firstWhere((e) => e.id == 'ev-yoga');
      expect(yoga.waitPosition('me'), 4);
      await app.cancelRsvp('ev-yoga');
      expect(s().p6.events.firstWhere((e) => e.id == 'ev-yoga').waitPosition('me'), 0);
      final run = s().p6.events.firstWhere((e) => e.id == 'ev-run');
      final going = run.goingN;
      await app.cancelRsvp('ev-run');
      expect(s().p6.events.firstWhere((e) => e.id == 'ev-run').goingN, going - 1);
    });

    test('messaging: unread counts per side, opening marks read, staff see member red flags', () async {
      expect(app.unreadMessages, 2);
      await app.openThread('th-me-kiran');
      expect(app.unreadMessages, 1);
      await app.sendMessage('th-me-kiran', 'Chest pain on the treadmill today');
      final t = s().p6.threads.firstWhere((t) => t.id == 'th-me-kiran');
      expect(t.last!.fromMember, isTrue);
      expect(t.last!.flags, isNotEmpty);
      app.setRole(AppRole.trainer);
      expect(app.unreadMessages, greaterThanOrEqualTo(2), reason: 'the new member message is unread for the trainer');
    });

    test('stories need quote consent; photos are separate and withdrawable; staff approve', () async {
      await app.submitStory(weeks: 10, beforeKg: 86.4, afterKg: 81.2, quote: 'Three strength days and dal every day did it for me.', consentPhotos: true);
      final mine = s().p6.stories.firstWhere((x) => x.memberId == 'me');
      expect(mine.status, 'pending');
      expect(mine.public, isFalse);
      expect(mine.consentPhotos, isTrue);
      await app.setConsent('photos', false);
      expect(s().p6.stories.firstWhere((x) => x.memberId == 'me').consentPhotos, isFalse, reason: 'withdrawing photo consent takes the photos down');
      app.reviewStory(mine.id, approve: true, reviewer: 'Kiran Angadi');
      expect(s().p6.stories.firstWhere((x) => x.id == mine.id).public, isTrue);
      final cheers = s().p6.stories.firstWhere((x) => x.id == 'st1').cheers;
      await app.cheerStory('st1');
      await app.cheerStory('st1');
      expect(s().p6.stories.firstWhere((x) => x.id == 'st1').cheers, cheers + 1, reason: 'one cheer per member');
    });

    test('AI consent gates AI plans; under-18s never get AI diet drafts', () async {
      AiPlan plan(String kind) => AiPlan(id: 'x-$kind', kind: kind, memberId: 'me', title: 't', content: 'c', createdAt: '2026-01-01', provider: 'p', review: 'pending');
      final n = s().aiPlans.length;
      await app.setConsent('ai', false);
      app.addAiPlan(plan('workout'));
      expect(s().aiPlans.length, n);
      await app.setConsent('ai', true);
      s().profile.age = 16;
      expect(app.isMinor, isTrue);
      expect(app.aiDietAllowed, isFalse);
      app.addAiPlan(plan('diet'));
      expect(s().aiPlans.length, n);
      app.addAiPlan(plan('workout'));
      expect(s().aiPlans.length, n + 1);
      await app.setGuardian(name: 'Sunita Hiremath', phone: '+91 98450 11111', consent: true);
      expect(s().p6.guardian!.consent, isTrue);
    });

    test('body composition: values persist, impossible scans are refused', () {
      app.addBody(BodyEntry(date: '2030-01-01', weightKg: 80, muscleKg: 34.2, visceralFat: 9));
      final last = s().body.last;
      expect(last.muscleKg, 34.2);
      expect(BodyEntry.fromJson(last.toJson()).visceralFat, 9);
      expect(() => app.addBody(BodyEntry(date: '2030-01-02', weightKg: 60, muscleKg: 61)), throwsArgumentError);
      expect(() => app.addBody(BodyEntry(date: '2030-01-02', weightKg: 60, visceralFat: 70)), throwsArgumentError);
    });

    test('Phase 6 state survives the JSON round trip, and older caches get the demo studio', () async {
      await app.rsvpEvent('ev-trek');
      final again = AppState.fromJson(jsonDecode(jsonEncode(s().toJson())) as Map<String, dynamic>);
      expect(again.p6.events.firstWhere((e) => e.id == 'ev-trek').isGoing('me'), isTrue);
      expect(again.p6.threads.length, s().p6.threads.length);
      final old = s().toJson()..remove('p6');
      expect(AppState.fromJson(old).p6.events, isNotEmpty);
      final data = await app.exportData();
      expect(data['notice'], contains('DPDP'));
    });

    test('delete account signs out', () async {
      await app.deleteAccount();
      expect(s().signedIn, isFalse);
    });
  });

  group('Phase 6 screens', () {
    Future<ProviderContainer> demo(WidgetTester tester) async {
      final c = await pumpApp(tester);
      await tester.tap(find.byKey(const Key('demo-button')));
      await tester.pumpAndSettle();
      return c;
    }

    testWidgets('community tabs: challenge leaderboard, RSVP, story with consent', (tester) async {
      final c = await demo(tester);
      c.read(routerProvider).go('/community');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const Key('board-ch30')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('board-ch30')));
      await tester.pumpAndSettle();
      expect(find.text('CHALLENGE LEADERBOARD'), findsOneWidget);
      Navigator.of(tester.element(find.text('CHALLENGE LEADERBOARD'))).pop();
      await tester.pumpAndSettle();

      await tester.fling(find.byType(CustomScrollView), const Offset(0, 3000), 4000);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Activities'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const Key('rsvp-ev-run')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('rsvp-ev-run')));
      await tester.pumpAndSettle();
      expect(c.read(appProvider)!.p6.events.firstWhere((e) => e.id == 'ev-run').isGoing('me'), isTrue);
      expect(find.byKey(const Key('leave-ev-run')), findsOneWidget);

      await tester.fling(find.byType(CustomScrollView), const Offset(0, 3000), 4000);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stories'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const Key('share-story')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('share-story')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('story-quote')), 'Lost the belly fat with dal, ragi and squats.');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(find.byKey(const Key('story-submit'))).onPressed, isNull, reason: 'quote consent is required');
      await tester.tap(find.byKey(const Key('consent-quote')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('story-submit')));
      await tester.pumpAndSettle();
      expect(c.read(appProvider)!.p6.stories.any((x) => x.memberId == 'me' && x.status == 'pending'), isTrue);
    });

    testWidgets('messages: unread badge, open thread clears it, send a message', (tester) async {
      final c = await demo(tester);
      c.read(routerProvider).go('/messages');
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('unread-th-me-kiran')), findsOneWidget);
      await tester.tap(find.byKey(const Key('thread-th-me-kiran')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('msg-input')), 'Ok sir, 7:30 works.');
      await tester.tap(find.byKey(const Key('msg-send')));
      await tester.pumpAndSettle();
      expect(find.text('Ok sir, 7:30 works.'), findsOneWidget);
      expect(c.read(appProvider)!.p6.threads.firstWhere((t) => t.id == 'th-me-kiran').unread(memberSide: true), 0);
    });

    testWidgets('inbox: bell badge and mark all read', (tester) async {
      final c = await demo(tester);
      expect(find.byKey(const Key('inbox-bell')), findsOneWidget);
      c.read(routerProvider).go('/inbox');
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('inbox-read-all')));
      await tester.pumpAndSettle();
      expect(c.read(appProvider.notifier).unreadInbox, 0);
    });

    testWidgets('privacy centre: withdrawing AI consent pauses the coach; delete needs DELETE', (tester) async {
      final c = await demo(tester);
      final router = c.read(routerProvider);
      router.go('/privacy');
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('consent-ai')));
      await tester.pumpAndSettle();
      expect(c.read(appProvider)!.p6.aiAllowed, isFalse);
      router.go('/coach');
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('coach-open-privacy')), findsOneWidget);

      router.go('/privacy');
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('privacy-delete')));
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(find.byKey(const Key('delete-go'))).onPressed, isNull);
      await tester.enterText(find.byKey(const Key('delete-confirm')), 'DELETE');
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('delete-go')));
      await tester.pumpAndSettle();
      expect(c.read(appProvider)!.signedIn, isFalse);
      expect(find.byKey(const Key('demo-button')), findsOneWidget);
    });

    testWidgets('progress shows body composition and accepts scan values', (tester) async {
      final c = await demo(tester);
      c.read(routerProvider).go('/progress');
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('body-comp')), findsOneWidget);
      expect(find.textContaining('33.9', findRichText: true), findsWidgets);
    });

    for (final lang in ['hi', 'kn']) {
      testWidgets('Phase 6 screens fit a 360 px phone in $lang', (tester) async {
        final c = await demo(tester);
        tester.view.physicalSize = const Size(1080, 2340);
        c.read(appProvider.notifier).setLang(lang);
        await tester.pumpAndSettle();
        final router = c.read(routerProvider);
        final l = c.read(appProvider)!.lang == 'hi' ? ['गतिविधियाँ', 'कहानियाँ'] : ['ಚಟುವಟಿಕೆಗಳು', 'ಕಥೆಗಳು'];
        router.go('/community');
        await tester.pumpAndSettle();
        for (final tab in l) {
          await tester.tap(find.text(tab));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: tab);
        }
        for (final path in ['/messages', '/messages/th-me-shweta', '/inbox', '/privacy', '/progress']) {
          router.go(path);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: path);
        }
      });
    }
  });
}
