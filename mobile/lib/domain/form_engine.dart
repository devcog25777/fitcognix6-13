// Camera form-check engine (Phase 4), a port of web/src/lib/formEngine.ts — keep the two in step
// (same ids, thresholds, fault ids and cues). Pure Dart so it is unit-tested without a camera.
// It is a counting and cueing aid, never an injury assessment.
import 'dart:math' as math;

import 'rep_counter.dart' show Pt, Side, jointAngle;

export 'rep_counter.dart' show Pt, Side, jointAngle, bestSide;

enum FormView { side, front }

/// Lean of the segment from→to away from vertical (to above from), degrees 0–180.
double leanAngle(Pt from, Pt to) => (math.atan2(to.x - from.x, from.y - to.y) * 180 / math.pi).abs();

class Body {
  const Body({this.left, this.right});
  final Side? left;
  final Side? right;
}

double _vis(Side? s) => s == null
    ? -1
    : (s.shoulder.visibility + s.elbow.visibility + s.wrist.visibility + s.hip.visibility + s.knee.visibility + s.ankle.visibility) / 6;

/// The side the camera sees better, or null when neither is clear enough.
Side? clearerSide(Body b, {double min = 0.5}) {
  final s = _vis(b.left) >= _vis(b.right) ? b.left : b.right;
  return _vis(s) < min ? null : s;
}

/// ML Kit landmark map (`leftShoulder`, `rightKnee`, …) → [Body].
Body bodyFromLandmarks(Map<String, Pt> lm) {
  Side? side(String p) {
    final parts = [for (final j in ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle']) lm['$p$j']];
    if (parts.any((e) => e == null)) return null;
    return Side(shoulder: parts[0]!, elbow: parts[1]!, wrist: parts[2]!, hip: parts[3]!, knee: parts[4]!, ankle: parts[5]!);
  }

  return Body(left: side('left'), right: side('right'));
}

class Fault {
  const Fault(this.id, this.cue);
  final String id;
  final String cue;
}

typedef MeasureFn = double Function(Side s, Body b);
typedef DuringFn = Fault? Function(Side s, Body b);
typedef AfterFn = Fault? Function(double deepest, double durationS);

class FormSpec {
  const FormSpec({
    required this.id,
    required this.label,
    required this.view,
    required this.setup,
    required this.metricLabel,
    required this.shown,
    this.metric,
    this.low = 0,
    this.high = 0,
    this.during,
    this.after,
    this.midCue,
    required this.good,
  });
  final String id, label, setup, metricLabel, good;
  final FormView view;
  final MeasureFn shown;
  final MeasureFn? metric;
  final double low, high;
  final DuringFn? during;
  final AfterFn? after;
  final String? midCue;
}

Fault? _tooFast(double min, double d) => d < min ? const Fault('tempo', 'Slow down — control the lowering, about 2 seconds.') : null;
double _knee(Side s) => jointAngle(s.hip, s.knee, s.ankle);
double _elbow(Side s) => jointAngle(s.shoulder, s.elbow, s.wrist);
double _hipAngle(Side s) => jointAngle(s.shoulder, s.hip, s.knee);
double _bothKnees(Body b) => math.min(b.left == null ? 180 : _knee(b.left!), b.right == null ? 180 : _knee(b.right!));

final List<FormSpec> formExercises = [
  FormSpec(
    id: 'squat', label: 'Squat', view: FormView.side, setup: 'Side-on, phone at hip height, 2–3 m away, full body in frame.', metricLabel: 'Knee angle',
    shown: (s, b) => _knee(s), metric: (s, b) => _knee(s), low: 100, high: 160,
    during: (s, b) => _knee(s) < 120 && leanAngle(s.hip, s.shoulder) > 50 ? const Fault('chest', 'Chest is dropping — keep it proud and brace.') : null,
    after: (d, t) => d > 95 ? const Fault('depth', 'Sit a little deeper — hips to knee height.') : _tooFast(1.2, t),
    midCue: 'Keep going — hips back and down.', good: 'Clean rep. Brace and go again.',
  ),
  FormSpec(
    id: 'pushup', label: 'Push-up', view: FormView.side, setup: 'Side-on, phone on the floor 2 m away, head to heels in frame.', metricLabel: 'Elbow angle',
    shown: (s, b) => _elbow(s), metric: (s, b) => _elbow(s), low: 95, high: 155,
    during: (s, b) => jointAngle(s.shoulder, s.hip, s.ankle) < 155 ? const Fault('hips', 'Hips are sagging — squeeze glutes, body in one line.') : null,
    after: (d, t) => d > 90 ? const Fault('depth', 'Lower your chest a bit more — elbows to 90°.') : _tooFast(1, t),
    good: 'Strong rep. Body in one line.',
  ),
  FormSpec(
    id: 'lunge', label: 'Lunge', view: FormView.side, setup: 'Side-on, room for a long step, full body in frame.', metricLabel: 'Front knee',
    shown: (s, b) => _bothKnees(b), metric: (s, b) => _bothKnees(b), low: 105, high: 155,
    during: (s, b) => _bothKnees(b) < 130 && leanAngle(s.hip, s.shoulder) > 25 ? const Fault('torso', 'Stay tall — shoulders over hips.') : null,
    after: (d, t) => d > 100 ? const Fault('depth', 'Drop the back knee closer to the floor.') : _tooFast(1.2, t),
    good: 'Good lunge. Push through the front heel.',
  ),
  FormSpec(
    id: 'rdl', label: 'Romanian deadlift', view: FormView.side, setup: 'Side-on, bar or dumbbells, hips to feet in frame.', metricLabel: 'Hip angle',
    shown: (s, b) => _hipAngle(s), metric: (s, b) => _hipAngle(s), low: 125, high: 165,
    during: (s, b) => _hipAngle(s) < 140 && _knee(s) < 125 ? const Fault('knees', 'Turning into a squat — softer knees, push hips back.') : null,
    after: (d, t) => _tooFast(1.5, t),
    midCue: 'Hinge — hips back, weight close to the legs.', good: 'Nice hinge. Squeeze glutes to stand tall.',
  ),
  FormSpec(
    id: 'press', label: 'Shoulder press', view: FormView.side, setup: 'Side-on, seated or standing, head to hips in frame.', metricLabel: 'Elbow angle',
    shown: (s, b) => _elbow(s), metric: (s, b) => 180 - _elbow(s), low: 40, high: 75,
    during: (s, b) => leanAngle(s.hip, s.shoulder) > 15 ? const Fault('arch', 'Leaning back — ribs down, brace your core.') : null,
    after: (d, t) => d < 160 ? const Fault('lockout', 'Press all the way up — finish with straight arms.') : _tooFast(1, t),
    good: 'Good press. Control it back to the shoulders.',
  ),
  FormSpec(
    id: 'curl', label: 'Biceps curl', view: FormView.side, setup: 'Side-on, standing tall, shoulder to hip in frame.', metricLabel: 'Elbow angle',
    shown: (s, b) => _elbow(s), metric: (s, b) => _elbow(s), low: 70, high: 140,
    during: (s, b) => jointAngle(s.hip, s.shoulder, s.elbow) > 35
        ? const Fault('swing', 'Elbow is drifting forward — pin it to your side.')
        : leanAngle(s.hip, s.shoulder) > 15
            ? const Fault('swing', 'No swinging — stand still and lift with the arm.')
            : null,
    after: (d, t) => _tooFast(1.2, t),
    good: 'Clean curl. Lower slowly.',
  ),
  FormSpec(
    id: 'lateral', label: 'Lateral raise', view: FormView.front, setup: 'Face the camera, arms by your sides, head to hips in frame.', metricLabel: 'Arm angle',
    shown: (s, b) => jointAngle(s.hip, s.shoulder, s.elbow), metric: (s, b) => 180 - jointAngle(s.hip, s.shoulder, s.elbow), low: 110, high: 150,
    during: (s, b) => jointAngle(s.hip, s.shoulder, s.elbow) > 105 ? const Fault('high', 'Stop at shoulder height — no higher.') : null,
    after: (d, t) => _tooFast(1.2, t),
    good: 'Smooth raise. Lead with the elbows.',
  ),
  FormSpec(
    id: 'bridge', label: 'Glute bridge', view: FormView.side, setup: 'Side-on, lying down, knees bent, shoulders to feet in frame.', metricLabel: 'Hip angle',
    shown: (s, b) => _hipAngle(s), metric: (s, b) => 180 - _hipAngle(s), low: 20, high: 40,
    after: (d, t) => t < 1.5 ? const Fault('pause', 'Pause one second at the top and squeeze.') : null,
    good: 'Good bridge. Ribs down, squeeze at the top.',
  ),
  FormSpec(
    id: 'plank', label: 'Plank (hold)', view: FormView.side, setup: 'Side-on, forearms down, head to heels in frame.', metricLabel: 'Body line',
    shown: (s, b) => jointAngle(s.shoulder, s.hip, s.ankle),
    good: 'Solid line — breathe and hold.',
  ),
];

final Map<String, FormSpec> formById = {for (final e in formExercises) e.id: e};

/// Plain-language cue for each fault id (summaries and the trainer view).
const faultCues = <String, String>{
  'depth': 'Work on range of motion — go a little deeper each rep.',
  'tempo': 'Slow the lowering down to about 2 seconds.',
  'chest': 'Keep the chest up and brace before each squat.',
  'hips': 'Keep the body in one line — squeeze glutes.',
  'torso': 'Stay tall through the lunge.',
  'knees': 'Hinge from the hips with softer knees.',
  'arch': 'Brace and keep the ribs down when pressing.',
  'lockout': 'Finish each press with straight arms.',
  'swing': 'Pin the elbows and stop swinging.',
  'high': 'Raise only to shoulder height.',
  'pause': 'Pause and squeeze at the top.',
  'sag': 'Hips sagging — squeeze glutes.',
  'pike': 'Hips too high — lower into one line.',
};

Fault? plankCheck(Side s) {
  final line = jointAngle(s.shoulder, s.hip, s.ankle);
  if (leanAngle(s.ankle, s.shoulder) < 45) return const Fault('upright', 'Get into position — forearms down, legs straight.');
  if (line >= 160) return null;
  final midY = (s.shoulder.y + s.ankle.y) / 2;
  return s.hip.y > midY
      ? const Fault('sag', 'Hips are sagging — squeeze glutes and tuck the pelvis.')
      : const Fault('pike', 'Hips are too high — lower them into one line.');
}

class RepRecord {
  const RepRecord(this.n, this.durationS, this.deepest, this.fault);
  final int n;
  final double durationS;
  final int deepest;
  final String? fault;
}

class FormSummary {
  const FormSummary({required this.exercise, required this.reps, required this.goodReps, this.avgTempoS, required this.holdS, this.topFault});
  final String exercise;
  final int reps, goodReps, holdS;
  final double? avgTempoS;
  final String? topFault;

  Map<String, dynamic> toJson() => {
        'exercise': exercise,
        'reps': reps,
        'goodReps': goodReps,
        if (avgTempoS != null) 'avgTempoS': avgTempoS,
        'holdS': holdS,
        if (topFault != null) 'topFault': topFault,
      };
}

double _r1(double v) => (v * 10).round() / 10;

class FormTracker {
  FormTracker(String id)
      : spec = formById[id]!,
        cue = formById[id]!.setup;

  final FormSpec spec;
  int reps = 0;
  final List<RepRecord> records = [];
  double holdS = 0;
  String cue;
  int? shown;
  bool seen = false;
  bool _armed = false, _down = false;
  double _startT = 0;
  int _deepest = 0;
  Fault? _fault;
  double? _lastT, _ema;

  void reset() {
    reps = 0;
    records.clear();
    holdS = 0;
    shown = null;
    seen = false;
    _armed = false;
    _down = false;
    _startT = 0;
    _fault = null;
    _lastT = null;
    _ema = null;
    cue = spec.setup;
  }

  /// Feeds one frame ([tMs] in milliseconds). Returns true when this frame completed a rep.
  bool update(Body body, double tMs) {
    final s = clearerSide(body);
    final dt = _lastT == null ? 0.0 : math.min(0.5, (tMs - _lastT!) / 1000);
    _lastT = tMs;
    seen = s != null;
    if (s == null) {
      cue = 'Step back — I need to see you from shoulders to feet.';
      return false;
    }
    final sp = spec;
    final angleNow = sp.shown(s, body).round();
    shown = angleNow;

    if (sp.id == 'plank') {
      final f = plankCheck(s);
      if (f == null) holdS += dt;
      cue = f?.cue ?? sp.good;
      return false;
    }

    final raw = sp.metric!(s, body);
    final m = _ema = _ema == null ? raw : _ema! * 0.5 + raw * 0.5;
    if (!_armed) {
      if (m > sp.high) {
        _armed = true;
        cue = 'Ready — ${sp.label.toLowerCase()} when you are.';
      }
      return false;
    }
    if (!_down && m < sp.high - 5 && _startT == 0) {
      _startT = tMs;
      _deepest = angleNow;
      _fault = null;
    }
    if (_startT != 0) {
      _deepest = sp.id == 'press' ? math.max(_deepest, angleNow) : math.min(_deepest, angleNow);
      final f = sp.during?.call(s, body);
      if (f != null) {
        _fault ??= f;
        cue = f.cue;
      } else if (sp.midCue != null && !_down) {
        cue = sp.midCue!;
      }
    }
    if (!_down && m < sp.low) _down = true;
    if (_down && m > sp.high) {
      final durationS = _r1((tMs - _startT) / 1000);
      final f = _fault ?? sp.after?.call(_deepest.toDouble(), durationS);
      reps++;
      records.add(RepRecord(reps, durationS, _deepest, f?.id));
      cue = f == null ? sp.good : 'Rep $reps counted — ${f.cue[0].toLowerCase()}${f.cue.substring(1)}';
      _down = false;
      _startT = 0;
      _fault = null;
      return true;
    }
    if (!_down && _startT != 0 && m > sp.high) _startT = 0;
    return false;
  }

  FormSummary summary() {
    final good = records.where((r) => r.fault == null).length;
    final counts = <String, int>{};
    for (final r in records) {
      if (r.fault != null) counts[r.fault!] = (counts[r.fault!] ?? 0) + 1;
    }
    String? top;
    var best = 0;
    for (final e in counts.entries) {
      if (e.value > best) {
        best = e.value;
        top = e.key;
      }
    }
    return FormSummary(
      exercise: spec.id,
      reps: reps,
      goodReps: good,
      avgTempoS: records.isEmpty ? null : _r1(records.fold(0.0, (a, r) => a + r.durationS) / records.length),
      holdS: holdS.round(),
      topFault: top,
    );
  }
}
