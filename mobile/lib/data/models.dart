// Data shapes ported from web/src/lib/types.ts and web/src/data/*.
// Hand-written JSON so the app has no code-generation step.

typedef Json = Map<String, dynamic>;

double _d(Object? v, [double fallback = 0]) => v is num ? v.toDouble() : double.tryParse('$v') ?? fallback;
double? _dn(Object? v) => v == null ? null : _d(v);
int _i(Object? v, [int fallback = 0]) => v is num ? v.toInt() : int.tryParse('$v') ?? fallback;
List<String> _ls(Object? v) => (v as List? ?? const []).map((e) => '$e').toList();

enum Diet { vegan, veg, egg, nonveg }

Diet dietFrom(String? s) => Diet.values.firstWhere((d) => d.name == s?.toLowerCase(), orElse: () => Diet.veg);

class Food {
  const Food({required this.id, required this.name, required this.serving, required this.kcal, required this.p, required this.c, required this.f, required this.diet, required this.cat});
  final String id, name, serving, cat;
  final double kcal, p, c, f;
  final Diet diet;

  factory Food.fromJson(Json j) => Food(
        id: j['id'] as String,
        name: j['name'] as String,
        serving: j['serving'] as String? ?? '1 serving',
        kcal: _d(j['kcal']),
        p: _d(j['p'] ?? j['protein']),
        c: _d(j['c'] ?? j['carbs']),
        f: _d(j['f'] ?? j['fat']),
        diet: dietFrom(j['diet'] as String?),
        cat: j['cat'] as String? ?? j['category'] as String? ?? 'Other',
      );

  /// Same rules as web `matchesDiet`: a veg filter includes vegan foods, egg includes veg, etc.
  bool matches(Diet? filter) {
    if (filter == null) return true;
    return switch (filter) {
      Diet.vegan => diet == Diet.vegan,
      Diet.veg => diet == Diet.vegan || diet == Diet.veg,
      Diet.egg => diet != Diet.nonveg,
      Diet.nonveg => diet == Diet.nonveg || diet == Diet.egg,
    };
  }
}

class Exercise {
  const Exercise({required this.id, required this.name, required this.muscle, required this.equipment, required this.level, required this.cues, required this.mistake});
  final String id, name, muscle, equipment, mistake;
  final int level;
  final List<String> cues;

  factory Exercise.fromJson(Json j) => Exercise(
        id: j['id'] as String,
        name: j['name'] as String,
        muscle: j['muscle'] as String,
        equipment: j['equipment'] as String,
        level: _i(j['level'], 1),
        cues: _ls(j['cues']),
        mistake: j['mistake'] as String? ?? '',
      );
}

class PlanItem {
  const PlanItem({required this.ex, required this.sets, required this.reps, required this.rest});
  final String ex, reps;
  final int sets, rest;
  factory PlanItem.fromJson(Json j) => PlanItem(ex: j['ex'] as String, sets: _i(j['sets']), reps: '${j['reps']}', rest: _i(j['rest'], 90));
}

class PlanDay {
  const PlanDay({required this.name, required this.focus, required this.items});
  final String name, focus;
  final List<PlanItem> items;
  factory PlanDay.fromJson(Json j) =>
      PlanDay(name: j['name'] as String, focus: j['focus'] as String, items: (j['items'] as List).map((e) => PlanItem.fromJson(e as Json)).toList());
}

class Programme {
  const Programme({required this.id, required this.name, required this.level, required this.goals, required this.weeks, required this.perWeek, required this.blurb, required this.days});
  final String id, name, level, blurb;
  final List<String> goals;
  final int weeks, perWeek;
  final List<PlanDay> days;
  factory Programme.fromJson(Json j) => Programme(
        id: j['id'] as String,
        name: j['name'] as String,
        level: j['level'] as String,
        goals: _ls(j['goals']),
        weeks: _i(j['weeks']),
        perWeek: _i(j['perWeek']),
        blurb: j['blurb'] as String? ?? '',
        days: (j['days'] as List).map((e) => PlanDay.fromJson(e as Json)).toList(),
      );
}

class Profile {
  Profile({
    required this.id,
    required this.name,
    required this.phone,
    required this.gender,
    required this.age,
    required this.heightCm,
    required this.weightKg,
    required this.goal,
    required this.level,
    required this.diet,
    required this.parq,
    required this.doctorFlag,
    required this.onboarded,
    required this.memberCode,
    required this.branchId,
    required this.joined,
    required this.programmeId,
    required this.trainerId,
    required this.targetKcal,
    required this.targetProtein,
    required this.waterGoal,
  });

  String id, name, phone, gender, goal, level, memberCode, branchId, joined, programmeId, trainerId;
  int age, targetKcal, targetProtein, waterGoal;
  double heightCm, weightKg;
  Diet diet;
  Map<String, bool> parq;
  bool doctorFlag, onboarded;

  String get firstName => name.trim().split(' ').first;

  Json toJson() => {
        'id': id, 'name': name, 'phone': phone, 'gender': gender, 'age': age, 'heightCm': heightCm, 'weightKg': weightKg,
        'goal': goal, 'level': level, 'diet': diet.name, 'parq': parq, 'doctorFlag': doctorFlag, 'onboarded': onboarded,
        'memberCode': memberCode, 'branchId': branchId, 'joined': joined, 'programmeId': programmeId, 'trainerId': trainerId,
        'targetKcal': targetKcal, 'targetProtein': targetProtein, 'waterGoal': waterGoal,
      };

  factory Profile.fromJson(Json j) => Profile(
        id: j['id'] as String? ?? 'me',
        name: j['name'] as String? ?? 'Member',
        phone: j['phone'] as String? ?? '',
        gender: j['gender'] as String? ?? 'male',
        age: _i(j['age'], 28),
        heightCm: _d(j['heightCm'], 170),
        weightKg: _d(j['weightKg'], 70),
        goal: j['goal'] as String? ?? 'general',
        level: j['level'] as String? ?? 'beginner',
        diet: dietFrom(j['diet'] as String?),
        parq: (j['parq'] as Map? ?? const {}).map((k, v) => MapEntry('$k', v == true)),
        doctorFlag: j['doctorFlag'] == true,
        onboarded: j['onboarded'] == true,
        memberCode: j['memberCode'] as String? ?? '',
        branchId: j['branchId'] as String? ?? '',
        joined: j['joined'] as String? ?? '',
        programmeId: j['programmeId'] as String? ?? 'foundation-3',
        trainerId: j['trainerId'] as String? ?? '',
        targetKcal: _i(j['targetKcal'], 2000),
        targetProtein: _i(j['targetProtein'], 120),
        waterGoal: _i(j['waterGoal'], 10),
      );
}

class SetEntry {
  SetEntry({required this.reps, required this.kg});
  int reps;
  double kg;
  Json toJson() => {'reps': reps, 'kg': kg};
  factory SetEntry.fromJson(Json j) => SetEntry(reps: _i(j['reps']), kg: _d(j['kg']));
}

class ExerciseEntry {
  ExerciseEntry({required this.ex, required this.sets});
  final String ex;
  final List<SetEntry> sets;
  Json toJson() => {'ex': ex, 'sets': sets.map((s) => s.toJson()).toList()};
  factory ExerciseEntry.fromJson(Json j) => ExerciseEntry(ex: j['ex'] as String, sets: (j['sets'] as List).map((e) => SetEntry.fromJson(e as Json)).toList());
}

class WorkoutLog {
  WorkoutLog({required this.id, required this.date, required this.programmeId, required this.dayName, required this.minutes, required this.entries});
  final String id, date, programmeId, dayName;
  final int minutes;
  final List<ExerciseEntry> entries;

  double get volume => entries.fold(0, (a, e) => a + e.sets.fold(0.0, (b, s) => b + s.kg * s.reps));

  Json toJson() => {'id': id, 'date': date, 'programmeId': programmeId, 'dayName': dayName, 'minutes': minutes, 'entries': entries.map((e) => e.toJson()).toList()};
  factory WorkoutLog.fromJson(Json j) => WorkoutLog(
        id: '${j['id']}',
        date: '${j['date']}'.substring(0, 10),
        programmeId: j['programmeId'] as String? ?? '',
        dayName: j['dayName'] as String? ?? 'Session',
        minutes: _i(j['minutes']),
        entries: (j['entries'] as List? ?? const []).map((e) => ExerciseEntry.fromJson(e as Json)).toList(),
      );
}

enum MealSlot { breakfast, lunch, snack, dinner }

class MealLog {
  MealLog({
    required this.id,
    required this.date,
    required this.slot,
    required this.foodId,
    required this.qty,
    this.name,
    this.kcal,
    this.p,
    this.c,
    this.f,
    this.source = 'manual',
    this.confidence,
  });
  final String id, date;

  /// Food database id; null for a custom item (a dish from a photo that is not in the database).
  final String? foodId;
  final MealSlot slot;
  final double qty;

  /// Custom item: name and nutrition per 1 qty (approximate when [source] is `photo`).
  final String? name;
  final double? kcal, p, c, f;

  /// manual | plan | photo
  final String source;
  final double? confidence;

  bool get isCustom => foodId == null || foodId!.isEmpty;

  Json toJson() => {
        'id': id, 'date': date, 'slot': slot.name, 'foodId': foodId, 'qty': qty,
        if (name != null) 'name': name, if (kcal != null) 'kcal': kcal, if (p != null) 'p': p, if (c != null) 'c': c, if (f != null) 'f': f,
        if (source != 'manual') 'source': source, if (confidence != null) 'confidence': confidence,
      };
  factory MealLog.fromJson(Json j) => MealLog(
        id: '${j['id']}',
        date: '${j['date']}'.substring(0, 10),
        slot: MealSlot.values.firstWhere((s) => s.name == '${j['slot']}'.toLowerCase(), orElse: () => MealSlot.snack),
        foodId: j['foodId'] as String?,
        qty: _d(j['qty'], 1),
        name: j['name'] as String?,
        kcal: _dn(j['kcal']),
        p: _dn(j['p'] ?? j['protein']),
        c: _dn(j['c'] ?? j['carbs']),
        f: _dn(j['f'] ?? j['fat']),
        source: j['source'] as String? ?? 'manual',
        confidence: _dn(j['confidence']),
      );
}

class BodyEntry {
  BodyEntry({required this.date, required this.weightKg, this.waistCm, this.neckCm, this.hipCm, this.chestCm, this.armCm, this.thighCm, this.muscleKg, this.visceralFat});
  final String date;
  final double weightKg;
  final double? waistCm, neckCm, hipCm, chestCm, armCm, thighCm;

  /// Body-composition scan (Phase 6): muscle mass in kg and visceral fat level (1–59 scale).
  final double? muscleKg, visceralFat;
  Json toJson() => {
        'date': date, 'weightKg': weightKg,
        if (waistCm != null) 'waistCm': waistCm, if (neckCm != null) 'neckCm': neckCm, if (hipCm != null) 'hipCm': hipCm,
        if (chestCm != null) 'chestCm': chestCm, if (armCm != null) 'armCm': armCm, if (thighCm != null) 'thighCm': thighCm,
        if (muscleKg != null) 'muscleKg': muscleKg, if (visceralFat != null) 'visceralFat': visceralFat,
      };
  factory BodyEntry.fromJson(Json j) => BodyEntry(
        date: '${j['date']}'.substring(0, 10),
        weightKg: _d(j['weightKg']),
        waistCm: _dn(j['waistCm']),
        neckCm: _dn(j['neckCm']),
        hipCm: _dn(j['hipCm']),
        chestCm: _dn(j['chestCm']),
        armCm: _dn(j['armCm']),
        thighCm: _dn(j['thighCm']),
        muscleKg: _dn(j['muscleKg']),
        visceralFat: _dn(j['visceralFat']),
      );
}

class ProgressPhoto {
  ProgressPhoto({required this.id, required this.date, required this.label, required this.path});
  final String id, date, label, path;
  Json toJson() => {'id': id, 'date': date, 'label': label, 'path': path};
  factory ProgressPhoto.fromJson(Json j) => ProgressPhoto(id: j['id'] as String, date: j['date'] as String, label: j['label'] as String? ?? '', path: j['path'] as String);
}

class ClassSession {
  ClassSession({
    required this.id,
    required this.type,
    required this.title,
    required this.trainerId,
    required this.weekday,
    required this.time,
    required this.minutes,
    required this.capacity,
    required this.booked,
    required this.waitlist,
    required this.room,
    this.trainerName,
    this.startsAt,
    this.mode = 'studio',
  });
  final String id, type, title, trainerId, time, room;

  /// studio | online | hybrid — online/hybrid classes have a live video room (Phase 4).
  final String mode;
  bool get isLive => mode == 'online' || mode == 'hybrid';
  final int weekday, minutes, capacity;
  final List<String> booked, waitlist;
  final String? trainerName;

  /// Set when the class came from the API (a dated occurrence rather than a weekly slot).
  final DateTime? startsAt;

  int get seatsLeft => (capacity - booked.length).clamp(0, capacity);
  bool get full => seatsLeft == 0;

  Json toJson() => {
        'id': id, 'type': type, 'title': title, 'trainerId': trainerId, 'weekday': weekday, 'time': time, 'minutes': minutes,
        'capacity': capacity, 'booked': booked, 'waitlist': waitlist, 'room': room,
        if (trainerName != null) 'trainerName': trainerName, if (startsAt != null) 'startsAt': startsAt!.toIso8601String(),
        'mode': mode,
      };
  factory ClassSession.fromJson(Json j) => ClassSession(
        id: '${j['id']}',
        type: j['type'] as String,
        title: j['title'] as String,
        trainerId: j['trainerId'] as String? ?? '',
        weekday: _i(j['weekday']),
        time: j['time'] as String,
        minutes: _i(j['minutes'], 60),
        capacity: _i(j['capacity'], 20),
        booked: _ls(j['booked']),
        waitlist: _ls(j['waitlist']),
        room: j['room'] as String? ?? '',
        trainerName: j['trainerName'] as String?,
        startsAt: j['startsAt'] == null ? null : DateTime.tryParse('${j['startsAt']}'),
        mode: j['mode'] as String? ?? 'studio',
      );
}

class Trainer {
  const Trainer({required this.id, required this.name, required this.speciality, required this.branchId, required this.rating, required this.years});
  final String id, name, speciality, branchId;
  final double rating;
  final int years;
}

class Branch {
  const Branch({required this.id, required this.name, required this.city});
  final String id, name, city;
}

class MembershipPlan {
  const MembershipPlan({required this.id, required this.name, required this.months, required this.price, required this.kind, this.sessions, required this.perks});
  final String id, name, kind;
  final int months;
  final double price;
  final int? sessions;
  final List<String> perks;

  factory MembershipPlan.fromJson(Json j) => MembershipPlan(
        id: '${j['id']}',
        name: j['name'] as String,
        months: _i(j['months'], 1),
        price: j['pricePaise'] != null ? _d(j['pricePaise']) / 100 : _d(j['price']),
        kind: '${j['kind'] ?? 'membership'}'.toLowerCase(),
        sessions: j['sessions'] == null ? null : _i(j['sessions']),
        perks: _ls(j['perks']),
      );
}

class Payment {
  Payment({required this.id, required this.date, required this.planId, required this.amount, required this.method, required this.ref, required this.status, required this.invoiceNo});
  final String id, date, planId, method, ref, status, invoiceNo;
  final double amount;
  Json toJson() => {'id': id, 'date': date, 'planId': planId, 'amount': amount, 'method': method, 'ref': ref, 'status': status, 'invoiceNo': invoiceNo};
  factory Payment.fromJson(Json j) => Payment(
        id: '${j['id']}',
        date: '${j['date'] ?? j['capturedAt'] ?? j['createdAt'] ?? ''}'.split('T').first,
        planId: '${j['planId'] ?? ''}',
        amount: j['amountPaise'] != null ? _d(j['amountPaise']) / 100 : _d(j['amount']),
        method: '${j['method'] ?? 'Razorpay'}',
        ref: '${j['ref'] ?? j['razorpayPaymentId'] ?? ''}',
        status: '${j['status'] ?? 'paid'}'.toLowerCase(),
        invoiceNo: '${j['invoiceNo'] ?? '—'}',
      );
}

class Membership {
  Membership({required this.planId, required this.start, required this.end, required this.status, this.frozenFrom, this.frozenDays, required this.ptLeft});
  String planId, start, end, status;
  String? frozenFrom;
  int? frozenDays;
  int ptLeft;
  Json toJson() => {'planId': planId, 'start': start, 'end': end, 'status': status, 'frozenFrom': frozenFrom, 'frozenDays': frozenDays, 'ptLeft': ptLeft};
  factory Membership.fromJson(Json j) => Membership(
        planId: '${j['planId']}',
        start: '${j['start'] ?? j['startsOn']}'.split('T').first,
        end: '${j['end'] ?? j['endsOn']}'.split('T').first,
        status: '${j['status'] ?? 'active'}'.toLowerCase(),
        frozenFrom: j['frozenFrom'] as String?,
        frozenDays: j['frozenDays'] == null ? null : _i(j['frozenDays']),
        ptLeft: _i(j['ptLeft']),
      );
}

class RosterMember {
  RosterMember({
    required this.id,
    required this.name,
    required this.phone,
    required this.gender,
    required this.goal,
    required this.planId,
    required this.joined,
    required this.expires,
    required this.lastVisit,
    required this.visits30,
    required this.trainerId,
    required this.branchId,
    required this.due,
    required this.startWeight,
    required this.currentWeight,
    this.programmeId,
  });
  final String id, name, phone, gender, goal, planId, joined, expires, lastVisit, trainerId, branchId;
  final int visits30;
  final double due, startWeight, currentWeight;
  String? programmeId;
}

class AiPlan {
  AiPlan({required this.id, required this.kind, required this.memberId, required this.title, required this.content, required this.createdAt, required this.provider, required this.review, this.reviewer, this.note});
  final String id, kind, memberId, title, content, createdAt, provider;
  String review;
  String? reviewer, note;
  Json toJson() => {'id': id, 'kind': kind, 'memberId': memberId, 'title': title, 'content': content, 'createdAt': createdAt, 'provider': provider, 'review': review, 'reviewer': reviewer, 'note': note};
  factory AiPlan.fromJson(Json j) => AiPlan(
        id: '${j['id']}',
        kind: '${j['kind']}',
        memberId: '${j['memberId']}',
        title: '${j['title']}',
        content: '${j['content']}',
        createdAt: '${j['createdAt']}'.split('T').first,
        provider: '${j['provider']}',
        review: '${j['review']}'.toLowerCase().replaceAll('changes_requested', 'changes'),
        reviewer: j['reviewer'] as String?,
        note: j['note'] as String?,
      );
}

class ChatMsg {
  ChatMsg({required this.role, required this.text, required this.ts, this.provider, this.flags = const [], this.safetyNote});
  final String role, text, ts;
  final String? provider, safetyNote;
  final List<String> flags;
  Json toJson() => {'role': role, 'text': text, 'ts': ts, 'provider': provider, 'flags': flags, 'safetyNote': safetyNote};
  factory ChatMsg.fromJson(Json j) => ChatMsg(
        role: j['role'] as String,
        text: j['text'] as String,
        ts: j['ts'] as String,
        provider: j['provider'] as String?,
        flags: _ls(j['flags']),
        safetyNote: j['safetyNote'] as String?,
      );
}

class SessionNote {
  SessionNote({required this.id, required this.trainerId, required this.memberId, required this.date, required this.kind, required this.notes});
  final String id, trainerId, memberId, date, kind, notes;
  Json toJson() => {'id': id, 'trainerId': trainerId, 'memberId': memberId, 'date': date, 'kind': kind, 'notes': notes};
  factory SessionNote.fromJson(Json j) =>
      SessionNote(id: '${j['id']}', trainerId: '${j['trainerId']}', memberId: '${j['memberId']}', date: '${j['date']}'.split('T').first, kind: '${j['kind']}', notes: '${j['notes']}');
}

class Challenge {
  Challenge({required this.id, required this.days, required this.title, required this.metric, this.joinedOn, required this.doneDays, this.lastCheck, this.template});
  final String id, title, metric;

  /// Ready-made template id (Phase 6); for demo rows it equals [id].
  final String? template;
  final int days;
  String? joinedOn, lastCheck;
  int doneDays;
  Json toJson() => {'id': id, 'days': days, 'title': title, 'metric': metric, 'joinedOn': joinedOn, 'doneDays': doneDays, 'lastCheck': lastCheck, 'template': template};
  factory Challenge.fromJson(Json j) => Challenge(
        id: j['id'] as String,
        days: _i(j['days']),
        title: j['title'] as String,
        metric: j['metric'] as String,
        joinedOn: j['joinedOn'] as String?,
        doneDays: _i(j['doneDays']),
        lastCheck: j['lastCheck'] as String?,
        template: j['template'] as String?,
      );
}
