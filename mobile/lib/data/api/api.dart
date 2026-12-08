import 'package:dio/dio.dart';

import '../../core/config.dart';
import '../models.dart';
import 'token_store.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.status});
  final String message;
  final int? status;
  bool get offline => status == null;
  bool get unauthorized => status == 401;
  @override
  String toString() => message;

  static ApiException from(Object e) {
    if (e is ApiException) return e;
    if (e is DioException) {
      final data = e.response?.data;
      var msg = e.message ?? 'Network error';
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        msg = m is List ? m.join(', ') : '$m';
      }
      if (e.response == null) msg = 'Can’t reach the FitCognix server.';
      return ApiException(msg, status: e.response?.statusCode);
    }
    return ApiException('$e');
  }
}

/// Signed-in user as returned by POST /auth/otp/verify.
class AuthSession {
  const AuthSession({required this.token, required this.userId, required this.name, required this.role, required this.branchId});
  final String token, userId, name, role, branchId;
}

/// Typed client for the NestJS API (server/src/**/*.module.ts). All routes live under /api;
/// [AppConfig.apiUrl] must include that prefix, e.g. `https://api.fitcognix.in/api`.
class FitCognixApi {
  FitCognixApi({required this.tokens, String? baseUrl, Dio? dio})
      : dio = dio ??
            Dio(BaseOptions(
              baseUrl: _normalise(baseUrl ?? AppConfig.apiUrl),
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 45),
              contentType: 'application/json',
            )) {
    this.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) async {
      final t = await tokens.read();
      if (t != null && t.isNotEmpty) o.headers['Authorization'] = 'Bearer $t';
      h.next(o);
    }));
  }

  final Dio dio;
  final TokenStore tokens;

  static String _normalise(String url) => url.endsWith('/') ? url : '$url/';

  Future<T> _call<T>(Future<Response<dynamic>> Function() f, [T Function(dynamic)? map]) async {
    try {
      final r = await f();
      return map == null ? r.data as T : map(r.data);
    } catch (e) {
      throw ApiException.from(e);
    }
  }

  List<Json> _list(dynamic d) => (d as List).cast<Json>();

  // ---- wearables (Phase 3) -----------------------------------------------
  Future<Json> consent(String kind, bool granted) => _call(() => dio.post('members/me/consents', data: {'kind': kind, 'granted': granted}));
  Future<Json> syncWearables(String source, List<Json> days) => _call(() => dio.post('wearables/sync', data: {'source': source, 'days': days}));
  Future<List<Json>> wearables({int days = 30}) => _call(() => dio.get('wearables', queryParameters: {'days': days}), _list);
  Future<Json> eraseWearables() => _call(() => dio.delete('wearables'));

  // ---- community, messaging, inbox and privacy (Phase 6) ---------------------
  Future<List<Json>> challengeTemplates() => _call(() => dio.get('challenges/templates'), _list);
  Future<Json> joinTemplate(String templateId) => _call(() => dio.post('challenges/templates/$templateId/join'));
  Future<List<Json>> challengeBoard(String challengeId) => _call(() => dio.get('challenges/$challengeId/leaderboard'), _list);
  Future<List<Json>> events() => _call(() => dio.get('events'), _list);
  Future<Json> rsvp(String eventId) => _call(() => dio.post('events/$eventId/rsvp'));
  Future<Json> cancelRsvp(String eventId) => _call(() => dio.delete('events/$eventId/rsvp'));
  Future<List<Json>> stories() => _call(() => dio.get('stories'), _list);
  Future<Json> submitStory(Json dto) => _call(() => dio.post('stories', data: dto));
  Future<Json> cheerStory(String id) => _call(() => dio.post('stories/$id/cheer'));
  Future<List<Json>> threads() => _call(() => dio.get('messages/threads'), _list);
  Future<Json> openThread({String? staffUserId, String? memberId}) =>
      _call(() => dio.post('messages/threads', data: {'staffUserId': ?staffUserId, 'memberId': ?memberId}));
  Future<Json> readThread(String id) => _call(() => dio.get('messages/threads/$id'));
  Future<Json> sendMessage(String id, String body) => _call(() => dio.post('messages/threads/$id', data: {'body': body}));
  Future<List<Json>> inbox() => _call(() => dio.get('notifications'), _list);
  Future<void> readNotification(String id) => _call(() => dio.patch('notifications/$id/read'), (_) {});
  Future<void> readAllNotifications() => _call(() => dio.post('notifications/read-all'), (_) {});
  Future<Json> privacyConsents() => _call(() => dio.get('privacy/consents'));
  Future<Json> exportMyData() => _call(() => dio.get('privacy/export'));
  Future<Json> deleteAccount() => _call(() => dio.delete('privacy/account', data: {'confirm': 'DELETE'}));

  // ---- form check (Phase 4) ----------------------------------------------
  Future<Json> saveFormSession(Json summary) => _call(() => dio.post('form-sessions', data: summary));
  Future<List<Json>> formSessions({String? memberId}) => _call(() => dio.get('form-sessions', queryParameters: {'memberId': ?memberId}), _list);

  // ---- auth --------------------------------------------------------------
  /// Returns the dev code when the server runs with OTP_DEV_ECHO=true.
  Future<String?> requestOtp(String phone) =>
      _call(() => dio.post('auth/otp/request', data: {'phone': phone}), (d) => (d as Json)['devCode'] as String?);

  Future<AuthSession> verifyOtp(String phone, String code, {String? name, String? branchCode}) => _call(
        () => dio.post('auth/otp/verify', data: {'phone': phone, 'code': code, 'name': ?name, 'branchCode': ?branchCode}),
        (d) {
          final u = (d as Json)['user'] as Json;
          return AuthSession(token: d['token'] as String, userId: '${u['id']}', name: '${u['name']}', role: '${u['role']}'.toLowerCase(), branchId: '${u['branchId']}');
        },
      );

  Future<Json> me() => _call(() => dio.get('auth/me'));

  /// Rotates the JWT; returns the same shape as verify.
  Future<String> refreshToken() => _call(() => dio.post('auth/refresh'), (d) => (d as Json)['token'] as String);

  // ---- members -----------------------------------------------------------
  Future<Json> myProfile() => _call(() => dio.get('members/me'));
  Future<List<Json>> members({String? branch, int? inactiveDays}) =>
      _call(() => dio.get('members', queryParameters: {'branch': ?branch, 'inactiveDays': ?inactiveDays}), _list);
  /// Staff update (trainer assigns programme / targets).
  Future<Json> updateMember(String id, Json patch) => _call(() => dio.patch('members/$id', data: patch));

  /// Member edits their own profile (goal, diet, targets, programme, lang…). Enums are UPPER_CASE.
  Future<Json> updateSelf(Json patch) => _call(() => dio.patch('members/me', data: patch));

  /// First-run onboarding: profile + PAR-Q. The server sets doctorFlag from the answers.
  Future<Json> onboard(Json dto) => _call(() => dio.post('members/me/onboard', data: dto));
  Future<Json> healthQuestionnaire(Map<String, bool> answers, {String? notes}) =>
      _call(() => dio.post('members/me/health', data: {'answers': answers, 'notes': ?notes}));

  // ---- catalogue ---------------------------------------------------------
  Future<List<Json>> branches() => _call(() => dio.get('branches'), _list);
  /// Phase 5: cross-branch KPIs for last month. The server scopes it: owner → every branch, manager → their own.
  Future<List<Json>> branchAnalytics({String? branch}) =>
      _call(() => dio.get('analytics/branches', queryParameters: {'branch': ?branch}), (d) => _list((d as Json)['branches']));
  Future<List<Json>> foods({String? diet, String? q}) => _call(() => dio.get('foods', queryParameters: {'diet': ?diet, 'q': ?q}), _list);
  Future<List<Json>> exercises() => _call(() => dio.get('exercises'), _list);
  Future<List<Json>> programmes() => _call(() => dio.get('programmes'), _list);
  Future<List<MembershipPlan>> plans() => _call(() => dio.get('plans'), (d) => _list(d).map(MembershipPlan.fromJson).toList());
  Future<List<Json>> trainers() => _call(() => dio.get('trainers'), _list);

  // ---- training ----------------------------------------------------------
  Future<List<WorkoutLog>> workouts() => _call(() => dio.get('workouts'), (d) => _list(d).map(WorkoutLog.fromJson).toList());
  Future<Json> logWorkout(WorkoutLog w) => _call(() => dio.post('workouts', data: {
        'date': w.date,
        'programmeId': w.programmeId,
        'dayName': w.dayName,
        'minutes': w.minutes,
        'entries': w.entries.map((e) => e.toJson()).toList(),
      }));

  // ---- nutrition ---------------------------------------------------------
  Future<List<MealLog>> meals(String date) => _call(() => dio.get('meals', queryParameters: {'date': date}), (d) => _list(d).map(MealLog.fromJson).toList());
  Future<Json> logMeal(MealLog m) => _call(() => dio.post('meals', data: {
        'date': m.date,
        'slot': m.slot.name.toUpperCase(),
        'qty': m.qty,
        'clientRef': m.id,
        if (!m.isCustom) 'foodId': m.foodId,
        if (m.isCustom) ...{'name': m.name ?? 'Custom item', 'kcal': m.kcal ?? 0, 'protein': m.p ?? 0, 'carbs': m.c ?? 0, 'fat': m.f ?? 0},
        if (m.source != 'manual') 'source': m.source,
        'confidence': ?m.confidence,
      }));

  /// Food photo → detected items with approximate nutrition (POST /nutrition/photo, vision chain on the server).
  /// Nothing is logged and the photo is not stored; the member reviews and logs the items.
  Future<Json> foodPhoto(List<int> bytes, {String filename = 'meal.jpg', String? lang, String? note}) => _call(() => dio.post(
        'nutrition/photo',
        data: FormData.fromMap({
          'image': MultipartFile.fromBytes(bytes, filename: filename, contentType: DioMediaType('image', filename.toLowerCase().endsWith('.png') ? 'png' : 'jpeg')),
          'lang': ?lang,
          'note': ?note,
        }),
        options: Options(contentType: 'multipart/form-data', receiveTimeout: const Duration(seconds: 90)),
      ));
  Future<void> deleteMeal(String id) => _call(() => dio.delete('meals/$id'), (_) {});
  Future<void> setWater(String date, int glasses) => _call(() => dio.put('water', data: {'date': date, 'glasses': glasses}), (_) {});

  // ---- progress ----------------------------------------------------------
  Future<List<BodyEntry>> progress() => _call(() => dio.get('progress'), (d) => _list(d).map(BodyEntry.fromJson).toList());
  Future<Json> logProgress(BodyEntry b) => _call(() => dio.post('progress', data: b.toJson()));

  // ---- classes -----------------------------------------------------------
  /// Dated sessions with `booked`, `seatsLeft`, `trainerName`, `myStatus` (BOOKED | WAITLISTED | ATTENDED | null).
  Future<List<Json>> classes({DateTime? from, int days = 7, String? branch}) =>
      _call(() => dio.get('classes', queryParameters: {'from': ?from?.toIso8601String(), 'days': days, 'branch': ?branch}), _list);
  Future<List<Json>> myBookings() => _call(() => dio.get('classes/mine'), _list);

  /// Returns the booking; `status` is BOOKED or WAITLISTED.
  Future<Json> book(String sessionId) => _call(() => dio.post('classes/$sessionId/book'));
  Future<Json> cancelBooking(String sessionId) => _call(() => dio.delete('classes/$sessionId/book'));

  /// Live video link for a booked online/hybrid class: `url`, `room`, `domain`, `role`, `opensAt`, `closesAt`.
  /// 403 when not booked, 400 outside the window (opens 15 min before start).
  Future<Json> liveClass(String sessionId) => _call(() => dio.get('classes/$sessionId/live'));

  // ---- payments ----------------------------------------------------------
  /// `{orderId, amount (paise), currency, keyId, stub}`.
  Future<Json> createOrder(String planId) => _call(() => dio.post('payments/order', data: {'planId': planId}));
  Future<Json> verifyPayment({required String orderId, required String paymentId, required String signature}) =>
      _call(() => dio.post('payments/verify', data: {'razorpay_order_id': orderId, 'razorpay_payment_id': paymentId, 'razorpay_signature': signature}));
  /// Development only (server without Razorpay keys): completes a stub order.
  Future<Json> devCompletePayment(String orderId) => _call(() => dio.post('payments/dev/complete', data: {'orderId': orderId}));
  Future<List<Json>> myMemberships() => _call(() => dio.get('memberships/mine'), _list);
  Future<List<Payment>> myPayments() => _call(() => dio.get('payments/mine'), (d) => _list(d).map(Payment.fromJson).toList());
  Future<Json> invoice(String paymentId) => _call(() => dio.get('payments/$paymentId/invoice'));
  Future<Json> freeze(int days) => _call(() => dio.post('memberships/freeze', data: {'days': days}));

  // ---- community --------------------------------------------------------
  Future<List<Json>> challenges() => _call(() => dio.get('challenges'), _list);
  Future<Json> joinChallenge(String id) => _call(() => dio.post('challenges/$id/join'));
  Future<Json> checkChallenge(String id) => _call(() => dio.post('challenges/$id/check'));
  Future<List<Json>> leaderboard({int days = 30}) => _call(() => dio.get('leaderboard', queryParameters: {'days': days}), _list);
  Future<Json> badges() => _call(() => dio.get('badges'));

  // ---- notifications ------------------------------------------------------
  Future<void> registerDevice(String token, String platform) =>
      _call(() => dio.post('notifications/devices', data: {'token': token, 'platform': platform}), (_) {});

  // ---- attendance (front desk / trainer) ---------------------------------
  Future<Json> checkin(String qr) => _call(() => dio.post('attendance/checkin', data: {'qr': qr}));

  /// Member scans the branch door QR (`FCXB:<branch>:<code>`).
  Future<Json> selfCheckin(String code) => _call(() => dio.post('attendance/self', data: {'code': code}));
  Future<Json> health() => _call(() => dio.get('health'));

  // ---- trainer -----------------------------------------------------------
  Future<List<Json>> trainerMembers(String trainerId) => _call(() => dio.get('trainers/$trainerId/members'), _list);

  /// The signed-in trainer's members with latest weight, last visit, membership end and pending AI plans.
  Future<List<Json>> myTrainerMembers() => _call(() => dio.get('trainers/me/members'), _list);

  /// Coach questions from this trainer's members that tripped the safety layer (last 30 days).
  Future<List<Json>> trainerFlags() => _call(() => dio.get('trainers/me/flags'), _list);
  Future<Json> assignProgramme(String memberId, String programmeId) =>
      _call(() => dio.post('trainers/members/$memberId/programme', data: {'programmeId': programmeId}));
  Future<Json> logSession({required String memberId, required String date, required String kind, required String notes}) =>
      _call(() => dio.post('trainers/sessions', data: {'memberId': memberId, 'date': date, 'kind': kind, 'notes': notes}));
  Future<List<AiPlan>> pendingReviews() => _call(() => dio.get('trainers/me/reviews'), (d) => _list(d).map(AiPlan.fromJson).toList());

  // ---- AI gateway (keys never on the device) -----------------------------
  /// `{text, provider, providerName, model, flags, attempts}`.
  Future<Json> complete({required String task, required List<Map<String, String>> messages, int? maxTokens, double? temperature}) =>
      _call(() => dio.post('ai/complete', data: {'task': task, 'messages': messages, 'maxTokens': ?maxTokens, 'temperature': ?temperature}));
  Future<Json> savePlan({required String kind, required String title, required String content, required String provider, required String model}) =>
      _call(() => dio.post('ai/plans', data: {'kind': kind, 'title': title, 'content': content, 'provider': provider, 'model': model}));
  Future<Json> reviewPlan(String id, {required bool approve, String? note}) =>
      _call(() => dio.patch('ai/plans/$id/review', data: {'review': approve ? 'APPROVED' : 'CHANGES_REQUESTED', 'note': ?note}));
}
