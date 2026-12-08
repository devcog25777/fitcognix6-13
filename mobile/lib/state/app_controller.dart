import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../core/util.dart';
import '../data/api/api.dart';
import '../data/app_state.dart';
import '../data/local_store.dart';
import '../data/models.dart';
import '../data/phase6.dart';
import '../domain/community.dart' as community;
import '../data/seed.dart';
import '../domain/food_photo.dart';
import '../domain/live.dart' as live;
import '../domain/safety.dart';
import '../services/health_service.dart';
import '../services/push.dart';
import 'providers.dart';

const _uuid = Uuid();
String newId([String prefix = 'id']) => '${prefix}_${_uuid.v4().substring(0, 8)}';

/// Initial state, read from disk in main(). Null means first launch (show login).
final initialStateProvider = Provider<AppState?>((ref) => null);

final appProvider = NotifierProvider<AppController, AppState?>(AppController.new);

/// Number of writes waiting to reach the server.
final pendingSyncProvider = NotifierProvider<PendingSync, int>(PendingSync.new);

class PendingSync extends Notifier<int> {
  @override
  int build() => ref.read(localStoreProvider).loadOutbox().length;
  void set(int n) => state = n;
}

/// The single store for the app, like web/src/lib/store.ts: every action updates
/// local state first (instant UI, works offline), persists it, and in live mode
/// queues the write for the API. Demo mode never touches the network.
class AppController extends Notifier<AppState?> {
  late LocalStore _store;
  bool _flushing = false;

  @override
  AppState? build() {
    _store = ref.read(localStoreProvider);
    return ref.read(initialStateProvider);
  }

  FitCognixApi get _api => ref.read(apiProvider);
  AppState get s => state!;
  bool get isLive => state?.source == DataSource.live;

  void _set(AppState next) {
    state = next;
    unawaited(_store.saveState(next));
  }

  /// Mutate in place, then publish a shallow copy so listeners rebuild.
  void update(void Function(AppState s) f) {
    final cur = state;
    if (cur == null) return;
    f(cur);
    _set(cur.touch());
  }

  // ---- session -------------------------------------------------------------
  void startDemo({String lang = 'en'}) {
    final seed = createSeed(ref.read(catalogProvider))
      ..signedIn = true
      ..lang = state?.lang ?? lang
      ..theme = state?.theme ?? 'dark';
    _set(seed);
  }

  void resetDemo() => startDemo();

  /// Pre-login preferences (language/theme on the login screen) live in a stub state.
  void setLang(String lang) {
    if (state == null) {
      _set(createSeed(ref.read(catalogProvider))
        ..signedIn = false
        ..lang = lang);
      return;
    }
    update((s) => s.lang = lang);
  }

  void setTheme(String theme) => update((s) => s.theme = theme);
  void setRole(AppRole role) => update((s) => s.role = role);

  Future<void> signInLive(AuthSession session) async {
    await ref.read(tokenStoreProvider).write(session.token);
    final role = AppRole.values.firstWhere((r) => r.name == session.role, orElse: () => AppRole.member);
    final blank = AppState(
      role: role,
      lang: state?.lang ?? 'en',
      theme: state?.theme ?? 'dark',
      source: DataSource.live,
      signedIn: true,
      profile: Profile(
        id: session.userId, name: session.name, phone: '', gender: 'male', age: 28, heightCm: 170, weightKg: 70, goal: 'general',
        level: 'beginner', diet: Diet.veg, parq: {}, doctorFlag: false, onboarded: false, memberCode: '', branchId: session.branchId,
        joined: todayIso(), programmeId: 'foundation-3', trainerId: '', targetKcal: 2000, targetProtein: 110, waterGoal: 8,
      ),
      workouts: [], meals: [], water: {}, body: [], photos: [], classes: [],
      membership: Membership(planId: '', start: todayIso(), end: todayIso(), status: 'expired', ptLeft: 0),
      payments: [], aiPlans: [], chat: [], sessions: [], challenges: createSeed(ref.read(catalogProvider)).challenges
        ..forEach((c) {
          c.joinedOn = null;
          c.doneDays = 0;
        }),
      checkins: [], steps: {},
    );
    _set(blank);
    await refreshFromServer();
  }

  Future<void> signOut() async {
    await ref.read(tokenStoreProvider).clear();
    await _store.clearState();
    await _store.saveOutbox([]);
    ref.read(pendingSyncProvider.notifier).set(0);
    final lang = state?.lang ?? 'en';
    final theme = state?.theme ?? 'dark';
    _set(createSeed(ref.read(catalogProvider))
      ..signedIn = false
      ..lang = lang
      ..theme = theme);
  }

  // ---- onboarding ------------------------------------------------------------
  void completeOnboarding({
    required String name,
    required String phone,
    required int age,
    required String gender,
    required double heightCm,
    required double weightKg,
    required Diet diet,
    required String level,
    required String goal,
    required Map<String, bool> parq,
  }) {
    update((s) {
      final p = s.profile
        ..name = name.trim().isEmpty ? 'Member' : name.trim()
        ..phone = phone
        ..age = age
        ..gender = gender
        ..heightCm = heightCm
        ..weightKg = weightKg
        ..diet = diet
        ..level = level
        ..goal = goal
        ..parq = parq
        ..doctorFlag = parq.values.any((v) => v)
        ..onboarded = true
        ..programmeId = programmeFor[goal]?[level] ?? 'foundation-3'
        ..targetKcal = calorieTarget(gender: gender, kg: weightKg, cm: heightCm, age: age, goal: goal)
        ..targetProtein = proteinTarget(weightKg, goal);
      if (p.memberCode.isEmpty) p.memberCode = 'FCX-HBL-${DateTime.now().millisecondsSinceEpoch % 100000}';
      s.body = [BodyEntry(date: todayIso(), weightKg: weightKg)];
      s.workouts = [];
      s.meals = [];
      s.water = {};
    });
    if (isLive) {
      final p = s.profile;
      final dob = DateTime(DateTime.now().year - age, 1, 1);
      unawaited(_api.onboard({
        'name': p.name,
        'gender': p.gender,
        'dob': isoDate(dob),
        'heightCm': p.heightCm,
        'weightKg': p.weightKg,
        'goal': p.goal.toUpperCase(),
        'level': p.level,
        'diet': p.diet.name.toUpperCase(),
        'lang': s.lang.toUpperCase(),
        'parq': p.parq,
      }).then((m) => update((st) => _applyProfile(st, m))).catchError((Object e) => debugPrint('onboard sync failed: $e')));
    }
  }

  void setProgramme(String id) {
    update((s) => s.profile.programmeId = id);
    if (isLive) unawaited(_api.updateSelf({'programmeId': id}).catchError((_) => <String, dynamic>{}));
  }

  // ---- training ----------------------------------------------------------------
  void logWorkout(WorkoutLog w) {
    update((s) {
      s.workouts.add(w);
      final t = todayIso();
      if (!s.checkins.contains(t)) s.checkins.add(t);
    });
    if (isLive) _queue(OutboxOp('workout', w.toJson()));
  }

  // ---- nutrition -----------------------------------------------------------------
  void addMeal(MealSlot slot, String foodId, double qty, {String? date}) {
    final m = MealLog(id: newId('ml'), date: date ?? todayIso(), slot: slot, foodId: foodId, qty: qty);
    update((s) => s.meals.add(m));
    if (isLive) _queue(OutboxOp('meal', m.toJson()));
  }

  /// Logs reviewed rows (e.g. from a food photo) in one update; each is queued for the API.
  void addMeals(List<MealLog> rows) {
    if (rows.isEmpty) return;
    update((s) => s.meals.addAll(rows));
    if (isLive) {
      for (final m in rows) {
        _queue(OutboxOp('meal', m.toJson()));
      }
    }
  }

  /// Sends a meal photo to the server's vision chain; the offline demo returns a canned thali.
  /// Nothing is logged here: the member reviews the items first.
  Future<PhotoResult> analyzeFoodPhoto(List<int> bytes, {String filename = 'meal.jpg', String? note}) async {
    if (!isLive) {
      await Future<void>.delayed(const Duration(milliseconds: 600));
      return demoPhotoResult(ref.read(catalogProvider));
    }
    return PhotoResult.fromJson(await _api.foodPhoto(bytes, filename: filename, lang: s.lang, note: note));
  }

  void removeMeal(String id) {
    update((s) => s.meals.removeWhere((m) => m.id == id));
    if (isLive) _queue(OutboxOp('mealDelete', {'id': id}));
  }

  void setWater(int glasses, {String? date}) {
    final d = date ?? todayIso();
    final g = glasses.clamp(0, 30);
    update((s) => s.water[d] = g);
    if (isLive) _queue(OutboxOp('water', {'date': d, 'glasses': g}));
  }

  // ---- progress ----------------------------------------------------------------------
  void addBody(BodyEntry b) {
    // Scanner sanity: muscle mass below body weight, visceral fat on the 1–59 scale.
    if (b.muscleKg != null && b.muscleKg! >= b.weightKg) throw ArgumentError('Muscle mass must be below body weight');
    if (b.visceralFat != null && (b.visceralFat! < 1 || b.visceralFat! > 59)) throw ArgumentError('Visceral fat level is 1–59');
    update((s) {
      s.body.removeWhere((x) => x.date == b.date);
      s.body.add(b);
      s.body.sort((a, c) => a.date.compareTo(c.date));
      s.profile.weightKg = s.body.last.weightKg;
    });
    if (isLive) _queue(OutboxOp('progress', b.toJson()));
  }

  void addPhoto(ProgressPhoto p) => update((s) => s.photos.add(p));
  void removePhoto(String id) => update((s) => s.photos.removeWhere((p) => p.id == id));
  void setSteps(String date, int steps) => update((s) => s.steps[date] = steps);

  /// Reads the last 14 days from Health Connect / Apple Health, keeps steps on the device and,
  /// when signed in, uploads the days to the API (which checks health-data consent).
  /// Returns the number of days read, or null when access was denied or unavailable.
  Future<int?> syncDevice({int days = 14}) async {
    final list = await HealthService().lastDays(days: days);
    if (list == null) return null;
    update((s) {
      for (final d in list) {
        if (d.steps != null) s.steps[d.date] = d.steps!;
      }
    });
    if (isLive && list.isNotEmpty) {
      await _api.consent('HEALTH_DATA', true);
      await _api.syncWearables(HealthService.source, list.map((d) => d.toJson()).toList());
    }
    return list.length;
  }

  /// Join link for a booked online/hybrid class. From the API when signed in (it also marks
  /// attendance); in the offline demo a Jitsi demo room.
  Future<String> liveClassUrl(ClassSession c) async {
    if (isLive) return '${(await _api.liveClass(c.id))['url']}';
    final s = state!;
    return live.joinUrl(live.liveDomain, 'FitCognix-Demo-${c.id}', displayName: s.profile.name, host: false, subject: c.title);
  }

  /// Saves a camera form-check summary (counts and the main fault only) to the API when signed in.
  Future<bool> saveFormSession(Map<String, dynamic> summary) async {
    if (!isLive) return false;
    await _api.saveFormSession(summary);
    return true;
  }

  /// Withdraws health-data consent; the API deletes synced device data with it.
  Future<void> withdrawHealthConsent() async {
    if (isLive) await _api.consent('HEALTH_DATA', false);
  }

  // ---- classes ---------------------------------------------------------------------------
  /// Returns 'booked' | 'waitlisted' | 'cancelled' | 'promoted' for the snackbar.
  Future<String> toggleBooking(ClassSession c) async {
    const me = 'me';
    final isBooked = c.booked.contains(me);
    final isWait = c.waitlist.contains(me);
    if (isLive) {
      try {
        if (isBooked || isWait) {
          await _api.cancelBooking(c.id);
        } else {
          final r = await _api.book(c.id);
          final waitlisted = '${r['status']}' == 'WAITLISTED';
          update((s) => (waitlisted ? c.waitlist : c.booked).add(me));
          return waitlisted ? 'waitlisted' : 'booked';
        }
      } on ApiException {
        rethrow;
      }
    }
    var result = '';
    update((s) {
      if (isBooked) {
        c.booked.remove(me);
        // Automatic promotion from the waitlist, as on the server.
        if (c.waitlist.isNotEmpty) c.booked.add(c.waitlist.removeAt(0));
        if (c.type == 'PT') s.membership.ptLeft += 1;
        result = 'cancelled';
      } else if (isWait) {
        c.waitlist.remove(me);
        result = 'cancelled';
      } else if (c.full) {
        c.waitlist.add(me);
        result = 'waitlisted';
      } else {
        c.booked.add(me);
        if (c.type == 'PT' && s.membership.ptLeft > 0) s.membership.ptLeft -= 1;
        result = 'booked';
      }
    });
    return result;
  }

  // ---- membership ------------------------------------------------------------------------
  void recordPayment(MembershipPlan plan, {required String ref, required String method}) {
    update((s) {
      final now = DateTime.now();
      final fy = now.month >= 4 ? now.year : now.year - 1;
      final seq = 412 + s.payments.length + 2;
      s.payments.insert(
        0,
        Payment(
          id: newId('p'), date: todayIso(), planId: plan.id, amount: plan.price, method: method, ref: ref, status: 'paid',
          invoiceNo: 'FCX/HBL/${'$fy'.substring(2)}-${'${fy + 1}'.substring(2)}/${seq.toString().padLeft(4, '0')}',
        ),
      );
      if (plan.kind == 'pt') {
        s.membership.ptLeft += plan.sessions ?? 0;
      } else {
        final base = s.membership.status == 'active' && s.membership.end.compareTo(todayIso()) >= 0 ? parseIso(s.membership.end) : now;
        s.membership
          ..planId = plan.id
          ..start = s.membership.status == 'active' ? s.membership.start : todayIso()
          ..end = isoDate(addDays(base, plan.months * 30))
          ..status = 'active';
      }
    });
  }

  void freeze(int days) {
    update((s) {
      s.membership
        ..status = 'frozen'
        ..frozenFrom = todayIso()
        ..frozenDays = days
        ..end = isoDate(addDays(parseIso(s.membership.end), days));
    });
    if (isLive) unawaited(_api.freeze(days).catchError((_) => <String, dynamic>{}));
  }

  // ---- community ---------------------------------------------------------------------------
  Future<void> joinChallenge(String id) async {
    if (isLive) {
      // Ready-made templates are joined by template id; the server creates the challenge row on first join.
      if (templateById.containsKey(id)) {
        final entry = await _api.joinTemplate(id);
        update((s) {
          final i = s.challenges.indexWhere((c) => c.id == id);
          final t = templateById[id]!;
          final row = Challenge(id: '${entry['challengeId'] ?? id}', days: t.days, title: t.title, metric: t.metric, joinedOn: todayIso(), doneDays: 0, template: t.id);
          if (i >= 0) s.challenges[i] = row;
        });
        return;
      }
      await _api.joinChallenge(id);
    }
    update((s) {
      final c = s.challenges.firstWhere((c) => c.id == id);
      c
        ..joinedOn = todayIso()
        ..doneDays = 0;
    });
  }

  Future<void> markChallenge(String id) async {
    final cur = s.challenges.firstWhere((c) => c.id == id);
    final ok = community.canCheck(
      days: cur.days,
      doneDays: cur.doneDays,
      joinedOn: cur.joinedOn == null ? null : DateTime.parse(cur.joinedOn!),
      lastCheck: cur.lastCheck == null ? null : DateTime.parse(cur.lastCheck!),
      today: DateTime.now(),
    );
    if (!ok) return;
    if (isLive) await _api.checkChallenge(id);
    update((s) {
      final c = s.challenges.firstWhere((c) => c.id == id);
      if (c.lastCheck == todayIso()) return;
      c
        ..doneDays = (c.doneDays + 1).clamp(0, c.days)
        ..lastCheck = todayIso();
      if (c.doneDays >= c.days) {
        s.p6.inbox.insert(0, InboxItem(id: newId('in'), ts: DateTime.now().toIso8601String(), kind: 'challenge', title: 'Challenge complete!', body: '${c.title} — all ${c.days} days done.', link: '/community', read: false));
      }
    });
  }

  // ---- Phase 6: group activities ---------------------------------------------------------
  /// RSVP: a place while there is room, else the waitlist. Returns 'going' | 'waitlist' | 'already'.
  Future<String> rsvpEvent(String id) async {
    if (isLive) {
      final r = await _api.rsvp(id);
      await refreshPhase6();
      return r['already'] == true ? 'already' : ('${r['status']}' == 'GOING' ? 'going' : 'waitlist');
    }
    var out = 'already';
    update((s) {
      final e = s.p6.events.firstWhere((e) => e.id == id);
      final r = community.rsvp(e.rsvpState, 'me');
      e
        ..going = r.event.going
        ..waitlist = r.event.waitlist;
      out = r.result.name;
    });
    return out;
  }

  /// Leaves an activity or its waitlist; the first person waiting takes the freed place.
  Future<void> cancelRsvp(String id) async {
    if (isLive) {
      await _api.cancelRsvp(id);
      await refreshPhase6();
      return;
    }
    update((s) {
      final e = s.p6.events.firstWhere((e) => e.id == id);
      final r = community.cancelRsvp(e.rsvpState, 'me');
      e
        ..going = r.event.going
        ..waitlist = r.event.waitlist;
    });
  }

  // ---- Phase 6: success stories --------------------------------------------------------------
  /// Submits the member's story for trainer approval. Quote consent is required; photos are a separate opt-in.
  Future<void> submitStory({required int weeks, required double beforeKg, required double afterKg, required String quote, required bool consentPhotos}) async {
    final photos = consentPhotos && s.p6.consent('photos');
    if (isLive) await _api.submitStory({'weeks': weeks, 'beforeKg': beforeKg, 'afterKg': afterKg, 'quote': quote.trim(), 'consentQuote': true, 'consentPhotos': photos});
    update((s) {
      final parts = s.profile.name.trim().split(RegExp(r'\s+'));
      s.p6.stories.insert(
        0,
        Story(
          id: newId('st'), memberId: 'me', name: parts.length > 1 ? '${parts.first} ${parts[1][0]}.' : s.profile.name, branchId: s.profile.branchId,
          goal: s.profile.goal, weeks: weeks, beforeKg: beforeKg, afterKg: afterKg, quote: quote.trim(), status: 'pending', consentQuote: true,
          consentPhotos: photos, consentAt: todayIso(), createdAt: todayIso(),
        ),
      );
    });
  }

  Future<void> cheerStory(String id) async {
    final st = s.p6.stories.firstWhere((x) => x.id == id);
    if (st.cheered) return;
    if (isLive) await _api.cheerStory(id);
    update((s) {
      final x = s.p6.stories.firstWhere((x) => x.id == id);
      x
        ..cheered = true
        ..cheers += 1;
    });
  }

  /// Withdraws photo consent on the member's own story: the photos come down, the quote stays.
  void withdrawStoryPhotos(String id) => update((s) => s.p6.stories.firstWhere((x) => x.id == id).consentPhotos = false);

  /// Staff (Trainer desk): approve or send back a pending story.
  void reviewStory(String id, {required bool approve, required String reviewer}) => update((s) {
        final x = s.p6.stories.firstWhere((x) => x.id == id);
        x
          ..status = approve ? 'approved' : 'changes'
          ..reviewer = approve ? reviewer : null;
      });

  // ---- Phase 6: messaging ----------------------------------------------------------------------
  bool get _memberSide => s.role == AppRole.member;

  /// Total unread on the caller's side (member: from staff; staff: from members).
  int get unreadMessages => s.p6.threads.where(_mine).fold(0, (n, t) => n + t.unread(memberSide: _memberSide));

  bool _mine(MsgThread t) => _memberSide ? t.memberId == 'me' : t.staffId == (s.profile.trainerId.isEmpty ? 't-kiran' : s.profile.trainerId);

  List<MsgThread> get myThreads => s.p6.threads.where(_mine).toList()
    ..sort((a, b) => (b.last?.ts ?? '').compareTo(a.last?.ts ?? ''));

  /// Opens a thread: loads it in live mode and marks the other side's messages read.
  Future<void> openThread(String id) async {
    if (isLive) {
      try {
        final r = await _api.readThread(id);
        final msgs = [for (final m in r['messages'] as List? ?? const []) Msg.fromJson(m as Json)];
        update((s) {
          final t = s.p6.threads.firstWhere((t) => t.id == id);
          t
            ..messages = msgs
            ..serverUnread = 0;
        });
        return;
      } on ApiException {
        // fall through to the cached copy
      }
    }
    update((s) {
      final t = s.p6.threads.firstWhere((t) => t.id == id);
      final read = community.markRead([for (final m in t.messages) m.domain], memberSide: _memberSide);
      for (var i = 0; i < t.messages.length; i++) {
        t.messages[i].read = read[i].read;
      }
      t.serverUnread = null;
    });
  }

  Future<void> sendMessage(String threadId, String text) async {
    final body = text.trim();
    if (body.isEmpty) return;
    final fromMember = _memberSide;
    if (isLive) {
      final m = await _api.sendMessage(threadId, body);
      update((s) => s.p6.threads.firstWhere((t) => t.id == threadId).messages.add(Msg.fromJson({...m, 'fromMember': fromMember})));
      return;
    }
    update((s) => s.p6.threads.firstWhere((t) => t.id == threadId).messages.add(Msg(
          id: newId('tm'), fromMember: fromMember, text: body, ts: DateTime.now().toIso8601String(), read: false,
          flags: fromMember ? [for (final f in detectRedFlags(body)) f.name] : const [],
        )));
  }

  // ---- Phase 6: notification inbox --------------------------------------------------------------
  int get unreadInbox => s.p6.inbox.where((n) => !n.read).length;

  Future<void> readInbox(String id) async {
    update((s) => s.p6.inbox.firstWhere((n) => n.id == id).read = true);
    if (isLive) unawaited(_api.readNotification(id).catchError((_) {}));
  }

  Future<void> readAllInbox() async {
    update((s) {
      for (final n in s.p6.inbox) {
        n.read = true;
      }
    });
    if (isLive) unawaited(_api.readAllNotifications().catchError((_) {}));
  }

  // ---- Phase 6: privacy centre ------------------------------------------------------------------
  /// Records a consent change (dated). Withdrawing AI consent stops the coach, plan drafts and photo logging;
  /// withdrawing photo consent takes photos off the member's stories.
  Future<void> setConsent(String kind, bool granted) async {
    if (isLive) await _api.consent(consentKinds[kind]!, granted);
    update((s) {
      s.p6.consents[kind] = ConsentRec(granted, todayIso());
      if (kind == 'photos' && !granted) {
        for (final st in s.p6.stories.where((x) => x.memberId == 'me')) {
          st.consentPhotos = false;
        }
      }
    });
  }

  /// Saves the parent / guardian consent for a member under 18 (onboarding).
  Future<void> setGuardian({required String name, required String phone, required bool consent}) async {
    if (isLive) await _api.consent('GUARDIAN', consent);
    update((s) => s.p6.guardian = Guardian(name: name.trim(), phone: phone.trim(), consent: consent, at: todayIso()));
  }

  bool get isMinor => s.profile.age < 18;

  /// AI diet drafts are never made for under-18s; AI of any kind needs AI-processing consent.
  bool get aiDietAllowed => s.p6.aiAllowed && community.aiDietAllowed(age: s.profile.age);

  /// Everything about the member, as JSON (live: the server export; demo: what this phone holds).
  Future<Json> exportData() async {
    if (isLive) return _api.exportMyData();
    return {'exportedAt': DateTime.now().toIso8601String(), 'notice': 'Your FitCognix data (DPDP Act 2023, right to access). Offline demo — data held on this phone.', ...s.toJson()};
  }

  /// Erases the account (live: server keeps GST invoices only) and signs out.
  Future<void> deleteAccount() async {
    if (isLive) await _api.deleteAccount();
    await signOut();
  }

  /// Pulls Phase 6 data (activities, stories, threads, inbox, consents) from the API.
  Future<void> refreshPhase6() async {
    if (!isLive) return;
    Future<T?> safe<T>(Future<T> f) => f.then<T?>((v) => v).catchError((Object _) => null);
    final r = await Future.wait([safe(_api.events()), safe(_api.stories()), safe(_api.threads()), safe(_api.inbox()), safe(_api.privacyConsents())]);
    update((s) {
      if (r[0] != null) s.p6.events = [for (final e in r[0] as List<Json>) GroupEvent.fromApi(e)];
      if (r[1] != null) s.p6.stories = [for (final e in r[1] as List<Json>) Story.fromJson(e)];
      if (r[2] != null) {
        s.p6.threads = [
          for (final t in r[2] as List<Json>)
            MsgThread(
              id: '${t['id']}', memberId: s.role == AppRole.member ? 'me' : '${t['memberId']}',
              memberName: '${((t['member'] as Json?)?['user'] as Json?)?['name'] ?? ''}',
              staffId: s.role == AppRole.member ? '${t['staffUserId']}' : (s.profile.trainerId.isEmpty ? 't-kiran' : s.profile.trainerId),
              staffName: '${(t['staff'] as Json?)?['name'] ?? ''}',
              staffRole: '${(t['staff'] as Json?)?['role'] ?? 'TRAINER'}' == 'DIETITIAN' ? 'dietitian' : 'trainer',
              messages: [if (t['last'] != null) Msg.fromJson({...(t['last'] as Json), 'fromMember': (t['last'] as Json)['fromMember'] == true})],
              serverUnread: (t['unread'] as num?)?.toInt(),
            ),
        ];
      }
      if (r[3] != null) s.p6.inbox = [for (final n in r[3] as List<Json>) InboxItem.fromJson({...n, 'link': (n['data'] as Json?)?['link']})];
      if (r[4] != null) {
        final c = r[4] as Json;
        consentKinds.forEach((k, api) {
          final v = c[api] as Json?;
          if (v != null) s.p6.consents[k] = ConsentRec(v['granted'] == true, '${v['at'] ?? ''}'.split('T').first);
        });
      }
    });
  }

  // ---- coach & trainer -----------------------------------------------------------------------
  void addChat(ChatMsg m) => update((s) => s.chat.add(m));
  void clearChat() => update((s) => s.chat.clear());

  /// Never stores an AI diet draft for an under-18 member or while AI consent is withdrawn.
  void addAiPlan(AiPlan p) {
    if (!s.p6.aiAllowed || (p.kind == 'diet' && !aiDietAllowed)) return;
    update((s) => s.aiPlans.insert(0, p));
  }

  Future<void> reviewPlan(String id, {required bool approve, String? note, required String reviewer}) async {
    if (isLive) await _api.reviewPlan(id, approve: approve, note: note);
    update((s) {
      final p = s.aiPlans.firstWhere((p) => p.id == id);
      p
        ..review = approve ? 'approved' : 'changes'
        ..reviewer = reviewer
        ..note = note;
    });
  }

  Future<void> addSessionNote(SessionNote n) async {
    if (isLive) await _api.logSession(memberId: n.memberId, date: n.date, kind: n.kind, notes: n.notes);
    update((s) => s.sessions.insert(0, n));
  }

  void checkIn([String? date]) => update((s) {
        final d = date ?? todayIso();
        if (!s.checkins.contains(d)) s.checkins.add(d);
      });

  // ---- sync -------------------------------------------------------------------------------------
  void _queue(OutboxOp op) {
    final ops = _store.loadOutbox()..add(op);
    unawaited(_store.saveOutbox(ops));
    ref.read(pendingSyncProvider.notifier).set(ops.length);
    unawaited(flush());
  }

  /// Sends queued writes in order. Stops at the first network failure (we're offline);
  /// drops writes the server rejects as invalid so one bad row can't block the queue.
  Future<void> flush() async {
    if (_flushing || !isLive) return;
    _flushing = true;
    try {
      var ops = _store.loadOutbox();
      while (ops.isNotEmpty) {
        final op = ops.first;
        try {
          await _send(op);
        } on ApiException catch (e) {
          if (e.offline || e.unauthorized || (e.status ?? 500) >= 500) break;
          debugPrint('FitCognix sync: dropping ${op.kind}: ${e.message}');
        }
        ops = ops.sublist(1);
        await _store.saveOutbox(ops);
        ref.read(pendingSyncProvider.notifier).set(ops.length);
      }
    } finally {
      _flushing = false;
    }
  }

  Future<void> _send(OutboxOp op) async {
    final p = op.payload;
    switch (op.kind) {
      case 'workout':
        await _api.logWorkout(WorkoutLog.fromJson(p));
      case 'meal':
        await _api.logMeal(MealLog.fromJson(p));
      case 'mealDelete':
        await _api.deleteMeal('${p['id']}');
      case 'water':
        await _api.setWater('${p['date']}', (p['glasses'] as num).toInt());
      case 'progress':
        await _api.logProgress(BodyEntry.fromJson(p));
    }
  }

  /// Pulls the member's data from the API into the cache. Each section is independent,
  /// so one failing endpoint doesn't blank the rest.
  Future<void> refreshFromServer() async {
    if (!isLive) return;
    await flush();
    Future<T?> safe<T>(Future<T> f) => f.then<T?>((v) => v).catchError((Object _) => null);
    final results = await Future.wait([
      safe(_api.myProfile()),
      safe(_api.workouts()),
      safe(_api.progress()),
      safe(_api.myPayments()),
      safe(_api.meals(todayIso())),
      safe(_api.classes(from: DateTime.now())),
      safe(_api.challenges()),
    ]);
    update((s) {
      final profile = results[0] as Json?;
      if (profile != null) _applyProfile(s, profile);
      if (results[1] != null) s.workouts = results[1] as List<WorkoutLog>;
      if (results[2] != null && (results[2] as List).isNotEmpty) s.body = results[2] as List<BodyEntry>;
      if (results[3] != null) s.payments = results[3] as List<Payment>;
      if (results[4] != null) {
        final t = todayIso();
        s.meals = [...s.meals.where((m) => m.date != t), ...results[4] as List<MealLog>];
      }
      if (results[5] != null) s.classes = (results[5] as List<Json>).map(_classFromApi).toList();
      if (results[6] != null) {
        s.challenges = [
          for (final c in results[6] as List<Json>)
            Challenge(
              id: '${c['id']}',
              days: (c['days'] as num?)?.toInt() ?? 30,
              title: '${c['title']}',
              metric: '${c['metric'] ?? ''}',
              joinedOn: (c['mine'] as Json?)?['joinedAt']?.toString().split('T').first ?? ((c['mine'] != null) ? todayIso() : null),
              doneDays: ((c['mine'] as Json?)?['doneDays'] as num?)?.toInt() ?? 0,
              lastCheck: (c['mine'] as Json?)?['lastCheck']?.toString().split('T').first,
              template: (c['template'] ?? c['code']) as String?,
            ),
        ];
        s.challenges = withTemplates(s.challenges);
      }
    });
    unawaited(refreshPhase6());
    final push = PushService.instance;
    if (push.enabled && push.token != null) {
      unawaited(_api.registerDevice(push.token!, defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android').catchError((_) {}));
    }
  }

  void _applyProfile(AppState s, Json m) {
    final user = m['user'] as Json? ?? const {};
    final p = s.profile;
    p
      ..id = '${m['id'] ?? p.id}'
      ..name = '${user['name'] ?? p.name}'
      ..phone = '${user['phone'] ?? p.phone}'
      ..memberCode = '${m['memberCode'] ?? p.memberCode}'
      ..branchId = '${m['branchId'] ?? p.branchId}'
      ..gender = '${m['gender'] ?? p.gender}'
      ..heightCm = (m['heightCm'] as num?)?.toDouble() ?? p.heightCm
      ..goal = '${m['goal'] ?? p.goal}'.toLowerCase()
      ..level = '${m['level'] ?? p.level}'
      ..diet = dietFrom('${m['diet'] ?? p.diet.name}')
      ..targetKcal = (m['targetKcal'] as num?)?.toInt() ?? p.targetKcal
      ..targetProtein = (m['targetProtein'] as num?)?.toInt() ?? p.targetProtein
      ..doctorFlag = m['doctorFlag'] == true
      ..waterGoal = (m['waterGoal'] as num?)?.toInt() ?? p.waterGoal
      ..trainerId = '${m['trainerId'] ?? p.trainerId}'
      ..programmeId = '${m['programmeId'] ?? p.programmeId}'
      ..onboarded = m['onboardedAt'] != null || p.onboarded;
    final ms = (m['memberships'] as List?)?.cast<Json>() ?? const [];
    if (ms.isNotEmpty) {
      ms.sort((a, b) => '${b['endsOn']}'.compareTo('${a['endsOn']}'));
      s.membership = Membership.fromJson(ms.first);
    }
    final body = (m['body'] as List?)?.cast<Json>();
    if (body != null && body.isNotEmpty) s.body = body.map(BodyEntry.fromJson).toList();
    if (s.body.isNotEmpty) p.weightKg = s.body.last.weightKg;
  }

  ClassSession _classFromApi(Json j) {
    final starts = DateTime.tryParse('${j['startsAt']}')?.toLocal() ?? DateTime.now();
    final count = (j['booked'] as num?)?.toInt() ?? ((j['_count'] as Json?)?['bookings'] as num?)?.toInt() ?? 0;
    final capacity = (j['capacity'] as num?)?.toInt() ?? 20;
    final my = '${j['myStatus'] ?? ''}';
    final mine = my == 'BOOKED' || my == 'ATTENDED';
    return ClassSession(
      id: '${j['id']}',
      type: '${j['type']}',
      title: '${j['title']}',
      trainerId: '${j['trainerId']}',
      trainerName: j['trainerName'] as String? ?? ((j['trainer'] as Json?)?['user'] as Json?)?['name'] as String?,
      weekday: weekdayIdx(starts),
      time: '${starts.hour.toString().padLeft(2, '0')}:${starts.minute.toString().padLeft(2, '0')}',
      minutes: (j['minutes'] as num?)?.toInt() ?? 60,
      capacity: capacity,
      booked: [for (var i = 0; i < count - (mine ? 1 : 0); i++) 'x$i', if (mine) 'me'],
      waitlist: [if (my == 'WAITLISTED') 'me'],
      room: '${j['room'] ?? ''}',
      startsAt: starts,
      mode: '${j['mode'] ?? 'studio'}',
    );
  }
}
