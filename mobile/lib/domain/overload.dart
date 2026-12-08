// Progressive-overload hints for the set logger. Simple, deterministic double progression,
// no AI: work up the rep range at a weight, then add weight and start again at the bottom.
import '../data/models.dart';

enum OverloadKind {
  /// Every planned set reached the top of the range → add weight, back to the bottom of the range.
  increaseWeight,

  /// Inside the range → same weight, one more rep a set (up to the top).
  addReps,

  /// Missed the bottom of the range or skipped sets → same weight and reps again.
  repeat,

  /// Missed the bottom of the range two sessions running at the same weight → about 10 % lighter.
  deload,

  /// Bodyweight movement → one more rep a set.
  bodyweightReps,
}

class OverloadHint {
  const OverloadHint({required this.kind, required this.kg, required this.reps, required this.sets});
  final OverloadKind kind;
  final double kg;
  final int reps, sets;

  String get kgLabel => kg % 1 == 0 ? kg.toStringAsFixed(0) : kg.toStringAsFixed(1);

  @override
  String toString() => 'OverloadHint($kind, ${kgLabel}kg × $reps × $sets)';
}

/// Rep range from a programme string: "8–12", "8-10", "10", "10/leg". Time, distance,
/// AMRAP and wave schemes like "5/3/1" return null (no hint for those).
(int, int)? repRange(String reps) {
  final m = RegExp(r'^\s*(\d+)\s*(?:[–-]\s*(\d+))?\s*(?:/\s*(arm|leg|side))?\s*$').firstMatch(reps);
  if (m == null) return null;
  final lo = int.parse(m.group(1)!);
  final hi = m.group(2) == null ? lo : int.parse(m.group(2)!);
  if (lo <= 0 || hi < lo) return null;
  return (lo, hi);
}

/// Weight jump: 5 kg for barbell and machine leg / full-body lifts, 2.5 kg otherwise.
double weightStep(Exercise? ex) {
  if (ex == null) return 2.5;
  final big = (ex.muscle == 'Legs' || ex.muscle == 'Full body') && (ex.equipment == 'Barbell' || ex.equipment == 'Machine');
  return big ? 5 : 2.5;
}

double _round25(double kg) => (kg / 2.5).round() * 2.5;

/// The member's sets for [exId] in their most recent sessions, newest first.
List<List<SetEntry>> recentSessions(List<WorkoutLog> workouts, String exId, {int limit = 3}) {
  final sorted = [...workouts]..sort((a, b) => b.date.compareTo(a.date));
  final out = <List<SetEntry>>[];
  for (final w in sorted) {
    for (final e in w.entries) {
      if (e.ex == exId && e.sets.isNotEmpty) {
        out.add(e.sets);
        break;
      }
    }
    if (out.length >= limit) break;
  }
  return out;
}

/// Next weight / reps for one exercise of today's plan, or null when there is nothing to base it on.
OverloadHint? suggestOverload({required PlanItem item, required List<WorkoutLog> workouts, Exercise? exercise}) {
  final range = repRange(item.reps);
  if (range == null) return null;
  final (lo, hi) = range;
  final history = recentSessions(workouts, item.ex);
  if (history.isEmpty) return null;
  final last = history.first;
  final minReps = last.map((s) => s.reps).reduce((a, b) => a < b ? a : b);
  final kg = last.map((s) => s.kg).reduce((a, b) => a > b ? a : b);

  if (kg <= 0 || exercise?.equipment == 'Bodyweight') {
    return OverloadHint(kind: OverloadKind.bodyweightReps, kg: kg, reps: minReps + 1, sets: item.sets);
  }

  final workSets = last.where((s) => s.kg >= kg).toList();
  final allSetsDone = last.length >= item.sets;
  final hitTop = allSetsDone && workSets.length >= item.sets && workSets.every((s) => s.reps >= hi);
  if (hitTop) return OverloadHint(kind: OverloadKind.increaseWeight, kg: kg + weightStep(exercise), reps: lo, sets: item.sets);

  final missed = minReps < lo;
  if (missed && history.length >= 2) {
    final prev = history[1];
    final prevKg = prev.map((s) => s.kg).reduce((a, b) => a > b ? a : b);
    final prevMissed = prev.any((s) => s.reps < lo);
    if (prevKg == kg && prevMissed) {
      final lighter = _round25(kg * 0.9);
      return OverloadHint(kind: OverloadKind.deload, kg: lighter < kg ? lighter : (kg - 2.5).clamp(0, kg), reps: lo, sets: item.sets);
    }
  }
  if (missed || !allSetsDone) return OverloadHint(kind: OverloadKind.repeat, kg: kg, reps: missed ? lo : (minReps < hi ? minReps : hi), sets: item.sets);
  return OverloadHint(kind: OverloadKind.addReps, kg: kg, reps: (minReps + 1).clamp(lo, hi), sets: item.sets);
}
