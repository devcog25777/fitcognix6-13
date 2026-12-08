// Pure calculations over AppState, ported from web/src/lib/derived.ts.
import '../core/util.dart';
import '../data/app_state.dart';
import '../data/catalog.dart';
import '../data/models.dart';

/// Which weekdays (Mon = 0) each programme frequency trains on.
const schedule = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

PlanDay? planDayFor(Catalog cat, String programmeId, [DateTime? date]) {
  final prog = cat.programmeById[programmeId];
  if (prog == null) return null;
  final slots = schedule[prog.perWeek] ?? schedule[4]!;
  final idx = slots.indexOf(weekdayIdx(date));
  return idx == -1 ? null : prog.days[idx % prog.days.length];
}

class Macros {
  const Macros(this.kcal, this.p, this.c, this.f);
  final double kcal, p, c, f;
  static const zero = Macros(0, 0, 0, 0);
  Macros operator +(Macros o) => Macros(kcal + o.kcal, p + o.p, c + o.c, f + o.f);
}

/// Nutrition of one logged row: database values × qty, or the custom values stored on the row.
Macros mealMacros(Catalog cat, MealLog m) {
  final f = m.foodId == null ? null : cat.foodById[m.foodId];
  if (f != null) return Macros(f.kcal * m.qty, f.p * m.qty, f.c * m.qty, f.f * m.qty);
  if (m.kcal == null) return Macros.zero;
  return Macros(m.kcal! * m.qty, (m.p ?? 0) * m.qty, (m.c ?? 0) * m.qty, (m.f ?? 0) * m.qty);
}

Macros totals(Catalog cat, Iterable<MealLog> meals) => meals.fold(Macros.zero, (a, m) => a + mealMacros(cat, m));

/// Consecutive active days (check-in or workout), allowing today to be still open.
int streak(AppState s, [DateTime? clock]) {
  final active = {...s.checkins, ...s.workouts.map((w) => w.date)};
  var d = clock ?? DateTime.now();
  if (!active.contains(isoDate(d))) d = addDays(d, -1);
  var n = 0;
  while (active.contains(isoDate(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

class NextClass {
  const NextClass(this.cls, this.date);
  final ClassSession cls;
  final String date;
}

NextClass? nextBookedClass(List<ClassSession> classes, {String me = 'me', DateTime? clock}) {
  final now = clock ?? DateTime.now();
  final wd = weekdayIdx(now);
  final hhmm = '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
  int delta(ClassSession c) {
    var d = (c.weekday - wd + 7) % 7;
    if (d == 0 && c.time.compareTo(hhmm) < 0) d = 7;
    return d;
  }

  int score(ClassSession c) => delta(c) * 1440 + int.parse(c.time.substring(0, 2)) * 60 + int.parse(c.time.substring(3, 5));
  final mine = classes.where((c) => c.booked.contains(me)).toList()..sort((a, b) => score(a).compareTo(score(b)));
  if (mine.isEmpty) return null;
  final c = mine.first;
  return NextClass(c, isoDate(addDays(now, delta(c))));
}

class Best {
  const Best(this.kg, this.reps, this.date, this.e1rm);
  final double kg, e1rm;
  final int reps;
  final String date;
}

Map<String, Best> bestLifts(List<WorkoutLog> workouts) {
  final best = <String, Best>{};
  for (final w in workouts) {
    for (final e in w.entries) {
      for (final st in e.sets) {
        if (st.kg <= 0) continue;
        final est = e1rm(st.kg, st.reps);
        final cur = best[e.ex];
        if (cur == null || est > cur.e1rm) best[e.ex] = Best(st.kg, st.reps, w.date, est);
      }
    }
  }
  return best;
}

/// The last logged sets for an exercise, used to pre-fill the logger.
List<SetEntry>? lastSetsFor(List<WorkoutLog> workouts, String ex) {
  final sorted = [...workouts]..sort((a, b) => b.date.compareTo(a.date));
  for (final w in sorted) {
    for (final e in w.entries) {
      if (e.ex == ex) return e.sets;
    }
  }
  return null;
}

class WeekStats {
  const WeekStats({
    required this.sessions,
    required this.prevSessions,
    required this.minutes,
    required this.volumeKg,
    required this.prevVolumeKg,
    required this.avgKcal,
    required this.avgProtein,
    required this.loggedDays,
    required this.waterAvg,
    required this.weightNow,
    required this.weightPrev,
  });
  final int sessions, prevSessions, minutes, volumeKg, prevVolumeKg, avgKcal, avgProtein, loggedDays;
  final double waterAvg, weightNow, weightPrev;
}

WeekStats weekStats(Catalog cat, AppState s, [DateTime? clock]) {
  final now = clock ?? DateTime.now();
  final days = [for (var n = 6; n >= 0; n--) isoDate(addDays(now, -n))];
  final prevDays = [for (var n = 13; n >= 7; n--) isoDate(addDays(now, -n))];
  final cur = s.workouts.where((w) => days.contains(w.date)).toList();
  final prev = s.workouts.where((w) => prevDays.contains(w.date)).toList();
  final logged = days.where((d) => s.meals.any((m) => m.date == d)).toList();
  final mac = logged.map((d) => totals(cat, s.meals.where((m) => m.date == d))).toList();
  final b = s.body;
  return WeekStats(
    sessions: cur.length,
    prevSessions: prev.length,
    minutes: cur.fold(0, (a, w) => a + w.minutes),
    volumeKg: cur.fold(0.0, (a, w) => a + w.volume).round(),
    prevVolumeKg: prev.fold(0.0, (a, w) => a + w.volume).round(),
    avgKcal: mac.isEmpty ? 0 : (mac.fold(0.0, (a, m) => a + m.kcal) / mac.length).round(),
    avgProtein: mac.isEmpty ? 0 : (mac.fold(0.0, (a, m) => a + m.p) / mac.length).round(),
    loggedDays: logged.length,
    waterAvg: (days.fold(0, (a, d) => a + (s.water[d] ?? 0)) / 7 * 10).round() / 10,
    weightNow: b.isNotEmpty ? b.last.weightKg : s.profile.weightKg,
    weightPrev: b.length > 1 ? b[b.length - 2].weightKg : s.profile.weightKg,
  );
}
