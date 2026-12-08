import 'models.dart';

/// `manager` runs one branch (Phase 5); `admin` doubles as the owner in the offline demo.
enum AppRole { member, trainer, manager, admin, owner }

enum DataSource { demo, live }

/// Everything the app shows for the signed-in member. Persisted as JSON on the device
/// (see LocalStore); in live mode it is a cache of the server plus not-yet-synced logs.
class AppState {
  AppState({
    required this.role,
    required this.lang,
    required this.theme,
    required this.source,
    required this.profile,
    required this.workouts,
    required this.meals,
    required this.water,
    required this.body,
    required this.photos,
    required this.classes,
    required this.membership,
    required this.payments,
    required this.aiPlans,
    required this.chat,
    required this.sessions,
    required this.challenges,
    required this.checkins,
    required this.steps,
    this.signedIn = false,
  });

  AppRole role;
  String lang; // en | hi | kn
  String theme; // system | light | dark
  DataSource source;
  bool signedIn;
  Profile profile;
  List<WorkoutLog> workouts;
  List<MealLog> meals;
  Map<String, int> water;
  List<BodyEntry> body;
  List<ProgressPhoto> photos;
  List<ClassSession> classes;
  Membership membership;
  List<Payment> payments;
  List<AiPlan> aiPlans;
  List<ChatMsg> chat;
  List<SessionNote> sessions;
  List<Challenge> challenges;
  List<String> checkins;
  Map<String, int> steps;

  /// Shallow copy so Riverpod sees a new object after an in-place update.
  AppState touch() => AppState(
        role: role,
        lang: lang,
        theme: theme,
        source: source,
        signedIn: signedIn,
        profile: profile,
        workouts: List.of(workouts),
        meals: List.of(meals),
        water: Map.of(water),
        body: List.of(body),
        photos: List.of(photos),
        classes: List.of(classes),
        membership: membership,
        payments: List.of(payments),
        aiPlans: List.of(aiPlans),
        chat: List.of(chat),
        sessions: List.of(sessions),
        challenges: List.of(challenges),
        checkins: List.of(checkins),
        steps: Map.of(steps),
      );

  Json toJson() => {
        'version': 1,
        'role': role.name,
        'lang': lang,
        'theme': theme,
        'source': source.name,
        'signedIn': signedIn,
        'profile': profile.toJson(),
        'workouts': workouts.map((e) => e.toJson()).toList(),
        'meals': meals.map((e) => e.toJson()).toList(),
        'water': water,
        'body': body.map((e) => e.toJson()).toList(),
        'photos': photos.map((e) => e.toJson()).toList(),
        'classes': classes.map((e) => e.toJson()).toList(),
        'membership': membership.toJson(),
        'payments': payments.map((e) => e.toJson()).toList(),
        'aiPlans': aiPlans.map((e) => e.toJson()).toList(),
        'chat': chat.map((e) => e.toJson()).toList(),
        'sessions': sessions.map((e) => e.toJson()).toList(),
        'challenges': challenges.map((e) => e.toJson()).toList(),
        'checkins': checkins,
        'steps': steps,
      };

  factory AppState.fromJson(Json j) {
    List<T> list<T>(String k, T Function(Json) f) => (j[k] as List? ?? const []).map((e) => f(e as Json)).toList();
    Map<String, int> ints(String k) => (j[k] as Map? ?? const {}).map((k, v) => MapEntry('$k', (v as num).toInt()));
    return AppState(
      role: AppRole.values.firstWhere((r) => r.name == j['role'], orElse: () => AppRole.member),
      lang: j['lang'] as String? ?? 'en',
      theme: j['theme'] as String? ?? 'dark',
      source: DataSource.values.firstWhere((r) => r.name == j['source'], orElse: () => DataSource.demo),
      signedIn: j['signedIn'] == true,
      profile: Profile.fromJson(j['profile'] as Json),
      workouts: list('workouts', WorkoutLog.fromJson),
      meals: list('meals', MealLog.fromJson),
      water: ints('water'),
      body: list('body', BodyEntry.fromJson),
      photos: list('photos', ProgressPhoto.fromJson),
      classes: list('classes', ClassSession.fromJson),
      membership: Membership.fromJson(j['membership'] as Json),
      payments: list('payments', Payment.fromJson),
      aiPlans: list('aiPlans', AiPlan.fromJson),
      chat: list('chat', ChatMsg.fromJson),
      sessions: list('sessions', SessionNote.fromJson),
      challenges: list('challenges', Challenge.fromJson),
      checkins: (j['checkins'] as List? ?? const []).map((e) => '$e').toList(),
      steps: ints('steps'),
    );
  }
}
