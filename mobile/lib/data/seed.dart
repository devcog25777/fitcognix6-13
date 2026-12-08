// Demo data, ported from web/src/data/seed.ts. Generated relative to "now" so the
// demo always shows a fresh-looking last ten weeks for Rahul at the Vidyanagar branch.
import '../core/util.dart';
import 'app_state.dart';
import 'catalog.dart';
import 'models.dart';
import 'phase6.dart';

const branches = [
  Branch(id: 'hbl-vid', name: 'Vidyanagar', city: 'Hubballi'),
  Branch(id: 'hbl-gok', name: 'Gokul Road', city: 'Hubballi'),
  Branch(id: 'dwd-sap', name: 'Saptapur', city: 'Dharwad'),
];
final branchById = {for (final b in branches) b.id: b};

const trainers = [
  Trainer(id: 't-kiran', name: 'Kiran Angadi', speciality: 'Strength & PT', branchId: 'hbl-vid', rating: 4.9, years: 9),
  Trainer(id: 't-pooja', name: 'Pooja Kulkarni', speciality: 'Yoga & mobility', branchId: 'hbl-vid', rating: 4.8, years: 7),
  Trainer(id: 't-imran', name: 'Imran Mulla', speciality: 'Kickboxing & karate', branchId: 'hbl-vid', rating: 4.7, years: 11),
  Trainer(id: 't-deepa', name: 'Deepa Shettar', speciality: 'Zumba & dance', branchId: 'hbl-gok', rating: 4.8, years: 6),
  Trainer(id: 't-santosh', name: 'Santosh Patil', speciality: 'CrossFit & HIIT', branchId: 'hbl-gok', rating: 4.6, years: 5),
  Trainer(id: 't-ananya', name: 'Ananya Rao', speciality: 'Nutrition & transformation', branchId: 'dwd-sap', rating: 4.9, years: 8),
];
final trainerById = {for (final t in trainers) t.id: t};

const plans = [
  MembershipPlan(id: 'm1', name: 'Monthly', months: 1, price: 1799, kind: 'membership', perks: ['Gym floor access', 'All group classes', 'App + AI coach']),
  MembershipPlan(id: 'm3', name: 'Quarterly', months: 3, price: 4499, kind: 'membership', perks: ['Everything in Monthly', '1 body composition scan', '7-day freeze']),
  MembershipPlan(id: 'm6', name: 'Half-yearly', months: 6, price: 7999, kind: 'membership', perks: ['Everything in Quarterly', '2 PT intro sessions', '15-day freeze']),
  MembershipPlan(id: 'm12', name: 'Annual', months: 12, price: 13999, kind: 'membership', perks: ['Everything in Half-yearly', 'Diet consult every quarter', '30-day freeze', 'Guest passes ×4']),
  MembershipPlan(id: 'pt12', name: 'PT · 12 sessions', months: 1, price: 7200, kind: 'pt', sessions: 12, perks: ['1:1 with a certified coach', 'Custom programme', 'Weekly check-in']),
  MembershipPlan(id: 'pt24', name: 'PT · 24 sessions', months: 2, price: 12999, kind: 'pt', sessions: 24, perks: ['Everything in PT 12', 'Diet plan reviewed by coach', 'Monthly assessment']),
];
final planById = {for (final p in plans) p.id: p};

/// Programme picked at onboarding for each goal × level (web Onboarding.tsx).
const programmeFor = {
  'fat_loss': {'beginner': 'foundation-3', 'intermediate': 'shred-4', 'advanced': 'recomp-advanced'},
  'weight_gain': {'beginner': 'foundation-3', 'intermediate': 'mass-5', 'advanced': 'mass-5'},
  'strength': {'beginner': 'foundation-3', 'intermediate': 'strength-531', 'advanced': 'strength-531'},
  'bodybuilding': {'beginner': 'foundation-3', 'intermediate': 'mass-5', 'advanced': 'recomp-advanced'},
  'transformation': {'beginner': 'foundation-3', 'intermediate': 'shred-4', 'advanced': 'recomp-advanced'},
  'general': {'beginner': 'home-hiit', 'intermediate': 'foundation-3', 'advanced': 'shred-4'},
};

const goals = ['fat_loss', 'weight_gain', 'strength', 'bodybuilding', 'transformation', 'general'];

/// mulberry32, same as web `rng`, so seeded rosters match.
double Function() rng(int seed) {
  var a = seed & 0xffffffff;
  int imul(int x, int y) => ((x & 0xffffffff) * (y & 0xffffffff)) & 0xffffffff;
  return () {
    a = (a + 0x6d2b79f5) & 0xffffffff;
    var t = imul(a ^ (a >> 15), 1 | a);
    t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xffffffff) ^ t;
    return ((t ^ (t >> 14)) & 0xffffffff) / 4294967296;
  };
}

const _firstM = ['Rahul', 'Vinay', 'Manjunath', 'Basavaraj', 'Prakash', 'Sachin', 'Abhishek', 'Naveen', 'Siddharth', 'Arjun', 'Mahesh', 'Shivakumar', 'Irfan', 'Rohit', 'Karthik', 'Suresh', 'Anand', 'Vijay', 'Yusuf', 'Pavan'];
const _firstF = ['Sneha', 'Akshata', 'Kavya', 'Shruti', 'Priya', 'Ankita', 'Bhagya', 'Divya', 'Meghana', 'Sahana', 'Ayesha', 'Rashmi', 'Nikita', 'Spoorti', 'Lakshmi', 'Pallavi'];
const _last = ['Hiremath', 'Patil', 'Kulkarni', 'Joshi', 'Desai', 'Angadi', 'Bellad', 'Hosamani', 'Shettar', 'Naik', 'Gadag', 'Madiwalar', 'Huded', 'Kamat', 'Pujar', 'Mulla', 'Jahagirdar', 'Torvi', 'Bhat', 'Kattimani'];

List<RosterMember> makeRoster([DateTime? clock]) {
  final now = clock ?? DateTime.now();
  final r = rng(77);
  final out = <RosterMember>[];
  for (var n = 0; n < 148; n++) {
    final female = r() < 0.42;
    final names = female ? _firstF : _firstM;
    final first = names[(r() * names.length).floor()];
    final last = _last[(r() * _last.length).floor()];
    final planRoll = r();
    final planId = planRoll < 0.34 ? 'm1' : planRoll < 0.66 ? 'm3' : planRoll < 0.8 ? 'm6' : 'm12';
    final months = planById[planId]!.months;
    final joined = addDays(now, -(20 + r() * 420).floor());
    final expires = addDays(now, (-25 + r() * months * 30).floor());
    final lastVisitAgo = r() < 0.18 ? (14 + r() * 30).floor() : (r() * 6).floor();
    final goal = goals[(r() * goals.length).floor()];
    final startWeight = ((female ? 58 : 70) + r() * 26).roundToDouble();
    final delta = goal == 'weight_gain' ? 1 + r() * 4 : -(r() * 7);
    final branchRoll = r();
    out.add(RosterMember(
      id: 'm${1000 + n}',
      name: '$first $last',
      phone: '+91 9${(100000000 + r() * 899999999).floor()}',
      gender: female ? 'female' : 'male',
      goal: goal,
      planId: planId,
      joined: isoDate(joined),
      expires: isoDate(expires),
      lastVisit: isoDate(addDays(now, -lastVisitAgo)),
      visits30: lastVisitAgo > 13 ? (r() * 3).floor() : (6 + r() * 18).floor(),
      trainerId: trainers[(r() * trainers.length).floor()].id,
      branchId: branchRoll < 0.55 ? 'hbl-vid' : branchRoll < 0.82 ? 'hbl-gok' : 'dwd-sap',
      due: r() < 0.14 ? [1799.0, 4499.0, 2250.0, 900.0][(r() * 4).floor()] : 0,
      startWeight: startWeight,
      currentWeight: ((startWeight + delta) * 10).round() / 10,
    ));
  }
  out[0] = RosterMember(
    id: 'me', name: 'Rahul Hiremath', phone: out[0].phone, gender: 'male', goal: 'fat_loss', planId: 'm3', joined: isoDate(addDays(now, -74)),
    expires: isoDate(addDays(now, 16)), lastVisit: isoDate(now), visits30: 17, trainerId: 't-kiran', branchId: 'hbl-vid', due: 0, startWeight: 86.4, currentWeight: 81.2,
  );
  return out;
}

/// Online/hybrid slots in the demo timetable (same as web/src/data/seed.ts).
const _liveModes = {'c7': 'hybrid', 'c15': 'online', 'c16': 'online', 'c18': 'hybrid', 'c23': 'hybrid'};

ClassSession _c(String id, String type, String title, String trainerId, int weekday, String time, int minutes, int capacity, int filled, String room) => ClassSession(
      id: id, type: type, title: title, trainerId: trainerId, weekday: weekday, time: time, minutes: minutes, capacity: capacity,
      booked: List.generate(filled, (k) => 'm${1001 + ((k * 7 + weekday * 3) % 140)}'), waitlist: [], room: room,
      mode: _liveModes[id] ?? 'studio',
    );

List<ClassSession> makeClasses() => [
      _c('c1', 'Yoga', 'Sunrise Hatha', 't-pooja', 0, '06:00', 60, 20, 14, 'Studio 2'),
      _c('c2', 'HIIT', 'HIIT 45', 't-santosh', 0, '07:15', 45, 16, 16, 'Turf'),
      _c('c3', 'Zumba', 'Zumba Fitness', 't-deepa', 0, '18:30', 50, 30, 21, 'Studio 1'),
      _c('c4', 'PT', 'PT · Kiran', 't-kiran', 0, '19:00', 60, 1, 0, 'Floor'),
      _c('c5', 'Kickboxing', 'Kickboxing Basics', 't-imran', 1, '07:00', 60, 14, 9, 'Combat room'),
      _c('c6', 'CrossFit', 'WOD', 't-santosh', 1, '18:00', 60, 14, 12, 'Turf'),
      _c('c7', 'Yoga', 'Power Vinyasa', 't-pooja', 1, '19:30', 60, 20, 11, 'Studio 2'),
      _c('c8', 'Yoga', 'Sunrise Hatha', 't-pooja', 2, '06:00', 60, 20, 17, 'Studio 2'),
      _c('c9', 'Cardio', 'Spin & Row', 't-santosh', 2, '07:00', 45, 12, 7, 'Cardio deck'),
      _c('c10', 'Dance', 'Bollywood Dance', 't-deepa', 2, '18:30', 60, 25, 25, 'Studio 1'),
      _c('c11', 'Karate', 'Karate · Kids 8–14', 't-imran', 2, '17:00', 60, 18, 13, 'Combat room'),
      _c('c12', 'PT', 'PT · Kiran', 't-kiran', 2, '19:00', 60, 1, 0, 'Floor'),
      _c('c13', 'HIIT', 'HIIT 45', 't-santosh', 3, '07:15', 45, 16, 10, 'Turf'),
      _c('c14', 'Kickboxing', 'Fight Conditioning', 't-imran', 3, '19:00', 60, 14, 14, 'Combat room'),
      _c('c15', 'Zumba', 'Zumba Gold', 't-deepa', 3, '10:00', 45, 25, 8, 'Studio 1'),
      _c('c16', 'Yoga', 'Yin & Breath', 't-pooja', 4, '06:00', 60, 20, 9, 'Studio 2'),
      _c('c17', 'CrossFit', 'WOD', 't-santosh', 4, '18:00', 60, 14, 11, 'Turf'),
      _c('c18', 'Dance', 'Hip-hop Basics', 't-deepa', 4, '19:00', 60, 25, 16, 'Studio 1'),
      _c('c19', 'PT', 'PT · Kiran', 't-kiran', 4, '19:00', 60, 1, 0, 'Floor'),
      _c('c20', 'Cardio', 'Stair & Sled', 't-santosh', 5, '07:30', 45, 12, 6, 'Turf'),
      _c('c21', 'Karate', 'Karate · Adults', 't-imran', 5, '08:30', 75, 18, 10, 'Combat room'),
      _c('c22', 'Zumba', 'Saturday Zumba Party', 't-deepa', 5, '17:30', 60, 40, 33, 'Studio 1'),
      _c('c23', 'Yoga', 'Sunday Long Flow', 't-pooja', 6, '07:00', 90, 24, 15, 'Studio 2'),
      _c('c24', 'HIIT', 'Partner HIIT', 't-santosh', 6, '08:30', 45, 20, 12, 'Turf'),
    ];

const _baseKg = {
  'incline-db-press': 16, 'barbell-row': 45, 'db-shoulder-press': 12, 'lat-pulldown': 40, 'back-squat': 60, 'rdl': 50, 'bulgarian-split-squat': 10,
  'calf-raise': 40, 'bench-press': 50, 'seated-row': 40, 'lateral-raise': 6, 'triceps-pushdown': 18, 'hammer-curl': 10, 'hip-thrust': 60,
  'leg-press': 100, 'walking-lunge': 10, 'kb-swing': 16,
};

List<WorkoutLog> _makeWorkouts(Catalog cat, DateTime now) {
  final prog = cat.programmeById['shred-4']!;
  final r = rng(11);
  final logs = <WorkoutLog>[];
  var k = 0;
  for (var ago = 70; ago >= 1; ago--) {
    final d = addDays(now, -ago);
    if (![0, 1, 3, 4].contains(weekdayIdx(d))) continue;
    if (r() < 0.12) continue;
    final day = prog.days[k % prog.days.length];
    final week = (70 - ago) ~/ 7;
    k++;
    logs.add(WorkoutLog(
      id: 'w$ago',
      date: isoDate(d),
      programmeId: prog.id,
      dayName: day.name,
      minutes: (48 + r() * 22).round(),
      entries: day.items.map((it) {
        final base = _baseKg[it.ex];
        final kg = base == null ? 0.0 : ((base + week * base * 0.025) * 2).round() / 2;
        final reps = int.tryParse(RegExp(r'^\d+').stringMatch(it.reps) ?? '') ?? 10;
        return ExerciseEntry(ex: it.ex, sets: List.generate(it.sets, (s) => SetEntry(reps: (reps - (s > 1 ? 1 : 0)).clamp(1, 100), kg: kg)));
      }).toList(),
    ));
  }
  return logs;
}

List<MealLog> _makeMeals(DateTime now) {
  const days = [
    [['breakfast', 'idli', 1.5], ['breakfast', 'sambar', 1], ['breakfast', 'filter-coffee', 1], ['lunch', 'jowar-roti-jolada-rotti', 2], ['lunch', 'chicken-curry', 1], ['lunch', 'kosambari', 1], ['snack', 'whey-protein', 1], ['snack', 'banana', 1], ['dinner', 'chapati-phulka', 2], ['dinner', 'dal-tadka', 1], ['dinner', 'grilled-chicken-breast', 1]],
    [['breakfast', 'masala-omelette', 1], ['breakfast', 'multigrain-roti', 2], ['lunch', 'ragi-mudde', 1], ['lunch', 'soppu-saaru-greens-curry', 1], ['lunch', 'egg-curry', 1], ['snack', 'roasted-chana', 1], ['snack', 'buttermilk-majjige', 1], ['dinner', 'brown-rice', 1], ['dinner', 'fish-curry-mangalore-style', 1], ['dinner', 'cucumber-salad', 1]],
    [['breakfast', 'poha-avalakki', 1], ['breakfast', 'boiled-egg', 2], ['lunch', 'steamed-rice', 1], ['lunch', 'sambar', 1], ['lunch', 'chicken-sukka', 1], ['snack', 'greek-yogurt', 1], ['dinner', 'jowar-roti-jolada-rotti', 2], ['dinner', 'palak-paneer', 1]],
  ];
  MealSlot slot(Object s) => MealSlot.values.byName(s as String);
  final out = <MealLog>[];
  for (var ago = 6; ago >= 1; ago--) {
    final date = isoDate(addDays(now, -ago));
    final day = days[ago % 3];
    for (var n = 0; n < day.length; n++) {
      out.add(MealLog(id: 'ml${ago}_$n', date: date, slot: slot(day[n][0]), foodId: day[n][1] as String, qty: (day[n][2] as num).toDouble()));
    }
  }
  const todays = [['breakfast', 'pesarattu', 2], ['breakfast', 'coconut-chutney', 1], ['breakfast', 'filter-coffee', 1], ['lunch', 'jowar-roti-jolada-rotti', 2], ['lunch', 'chicken-curry', 1], ['lunch', 'curd-dahi', 1]];
  for (var n = 0; n < todays.length; n++) {
    out.add(MealLog(id: 'mlt_$n', date: isoDate(now), slot: slot(todays[n][0]), foodId: todays[n][1] as String, qty: (todays[n][2] as num).toDouble()));
  }
  return out;
}

/// Monthly body-composition scans (week index → muscle kg, visceral fat level), like the web demo.
const _scans = {0: (33.1, 12.0), 4: (33.4, 11.0), 8: (33.8, 10.0), 10: (33.9, 9.0)};

List<BodyEntry> _makeBody(DateTime now) {
  const weights = [86.4, 86.0, 85.3, 84.9, 84.6, 83.8, 83.5, 82.9, 82.2, 81.9, 81.2];
  double r1(double v) => (v * 10).round() / 10;
  return [
    for (var n = 0; n < weights.length; n++)
      BodyEntry(
        date: isoDate(addDays(now, -(10 - n) * 7)),
        weightKg: weights[n],
        waistCm: r1(98 - n * 0.75),
        neckCm: 39,
        hipCm: r1(104 - n * 0.4),
        chestCm: r1(104 - n * 0.3),
        armCm: r1(35 + n * 0.08),
        thighCm: r1(60 - n * 0.25),
        muscleKg: _scans[n]?.$1,
        visceralFat: _scans[n]?.$2,
      ),
  ];
}

AppState createSeed(Catalog cat, {DateTime? clock}) {
  final now = clock ?? DateTime.now();
  final t = isoDate(now);
  final mon = addDays(now, -weekdayIdx(now));
  return AppState(
    role: AppRole.member,
    lang: 'en',
    theme: 'dark',
    source: DataSource.demo,
    profile: Profile(
      id: 'me', name: 'Rahul Hiremath', phone: '+91 98450 31277', gender: 'male', age: 31, heightCm: 176, weightKg: 81.2,
      goal: 'fat_loss', level: 'intermediate', diet: Diet.nonveg, parq: {}, doctorFlag: false, onboarded: true,
      memberCode: 'FCX-HBL-04127', branchId: 'hbl-vid', joined: isoDate(addDays(now, -74)),
      programmeId: 'shred-4', trainerId: 't-kiran', targetKcal: 2100, targetProtein: 150, waterGoal: 10,
    ),
    workouts: _makeWorkouts(cat, now),
    meals: _makeMeals(now),
    water: {t: 5, isoDate(addDays(now, -1)): 9, isoDate(addDays(now, -2)): 10},
    body: _makeBody(now),
    photos: [],
    classes: makeClasses().map((c) {
      if (c.id == 'c7' || c.id == 'c13') c.booked.add('me');
      return c;
    }).toList(),
    membership: Membership(planId: 'm3', start: isoDate(addDays(now, -74)), end: isoDate(addDays(now, 16)), status: 'active', ptLeft: 5),
    payments: [
      Payment(id: 'p1', date: isoDate(addDays(now, -74)), planId: 'm3', amount: 4499, method: 'UPI · rahul.h@okaxis', ref: 'pay_Nx81hQ2LmB7cRt', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0412'),
      Payment(id: 'p2', date: isoDate(addDays(now, -74)), planId: 'pt12', amount: 7200, method: 'Card · HDFC ···· 4417', ref: 'pay_Nx81kV9TpA2eWd', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0413'),
      Payment(id: 'p0', date: isoDate(addDays(now, -170)), planId: 'm1', amount: 1799, method: 'UPI · rahul.h@okaxis', ref: 'pay_MZ3c0aLq1vHt9P', status: 'paid', invoiceNo: 'FCX/HBL/25-26/0118'),
    ],
    aiPlans: [
      AiPlan(
        id: 'ap1', kind: 'diet', memberId: 'me', title: 'Fat-loss diet · 2,100 kcal · non-veg', createdAt: isoDate(addDays(now, -2)), provider: 'Pollinations · openai-fast', review: 'pending',
        content: 'Breakfast — 2 pesarattu + coconut chutney (1 tbsp) + filter coffee, less sugar\nMid-morning — 1 guava + 10 almonds\nLunch — 2 jolada rotti, chicken curry (1 bowl), kosambari, buttermilk\nEvening — whey in toned milk, or roasted chana 40 g\nDinner — 1 cup brown rice, fish curry, cucumber salad\n\nProtein ≈ 148 g · Carbs ≈ 210 g · Fat ≈ 62 g',
      ),
      AiPlan(
        id: 'ap2', kind: 'workout', memberId: 'me', title: 'Shred 4 · week 9–10 adjustments', createdAt: isoDate(addDays(now, -9)), provider: 'Gemini · gemini-3.5-flash-lite', review: 'approved',
        reviewer: 'Kiran Angadi', note: 'Good. Keep squat at RPE 8, no grinding.',
        content: 'Upper A — add a 4th set on rows; keep presses at 8–10.\nLower A — back squat 4×6 at RPE 8; RDL 3×10.\nUpper B — swap cable fly for push-ups to failure ×2.\nLower B — hip thrust 4×10; finish with 10 min easy row.',
      ),
    ],
    chat: [],
    sessions: [
      SessionNote(id: 's1', trainerId: 't-kiran', memberId: 'me', date: isoDate(addDays(now, -3)), kind: 'PT', notes: 'Squat depth improving. Cue: brace before descent. Left knee caves on rep 6+.'),
      SessionNote(id: 's2', trainerId: 't-kiran', memberId: 'm1004', date: isoDate(addDays(now, -2)), kind: 'PT', notes: 'Deadlift 100 kg × 5 clean. Bump 2.5 kg next week.'),
      SessionNote(id: 's3', trainerId: 't-kiran', memberId: 'm1009', date: isoDate(addDays(now, -1)), kind: 'Assessment', notes: 'Monthly scan: −1.4 kg, waist −2 cm.'),
    ],
    p6: Phase6.seed(now),
    challenges: withTemplates([
      Challenge(id: 'ch7', days: 7, title: '7-day hydration', metric: '10 glasses a day', joinedOn: isoDate(addDays(now, -4)), doneDays: 3),
      Challenge(id: 'ch30', days: 30, title: '30-day 10k steps', metric: '10,000 steps daily', joinedOn: isoDate(addDays(now, -18)), doneDays: 15),
      Challenge(id: 'ch90', days: 90, title: '90-day transformation', metric: 'Train 4× a week, log meals', doneDays: 0),
    ]),
    checkins: [for (var n = 1; n < 30; n++) if (n != 13 && n != 21) isoDate(addDays(now, -n))],
    steps: {for (var n = 0; n < 7; n++) isoDate(addDays(mon, n)): n <= weekdayIdx(now) ? 6400 + (n * 1370) % 5200 : 0},
  );
}
