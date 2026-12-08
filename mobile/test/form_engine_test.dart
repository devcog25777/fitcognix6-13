import 'dart:math' as math;

import 'package:fitcognix/domain/form_engine.dart';
import 'package:flutter_test/flutter_test.dart';

// Same synthetic poses as web/scripts/form-engine.test.ts.
Pt _p(double x, double y) => Pt(x, y, 0.95);
double _rad(double d) => d * math.pi / 180;
Pt _from(Pt o, double deg, double len) => _p(o.x + math.sin(_rad(deg)) * len, o.y + math.cos(_rad(deg)) * len);

Body _squat(double k, [double tl = 20]) {
  final ankle = _p(0.5, 0.9);
  const shin = 15.0;
  final knee = _from(ankle, 180 - shin, 0.22);
  final thighDir = 180 - shin + (180 - k);
  final hip = _from(knee, -(360 - thighDir), 0.22);
  final shoulder = _from(hip, 180 - tl, 0.3);
  final elbow = _from(shoulder, 0, 0.15);
  final wrist = _from(elbow, 0, 0.15);
  return Body(left: Side(shoulder: shoulder, elbow: elbow, wrist: wrist, hip: hip, knee: knee, ankle: ankle));
}

Body _arm(double e, [double ua = 0, double torso = 0]) {
  final hip = _p(0.5, 0.6);
  final shoulder = _from(hip, 180 - torso, 0.3);
  final elbow = _from(shoulder, ua, 0.15);
  final wrist = _from(elbow, ua + (180 - e), 0.15);
  final knee = _from(hip, 0, 0.2);
  final ankle = _from(knee, 0, 0.2);
  return Body(left: Side(shoulder: shoulder, elbow: elbow, wrist: wrist, hip: hip, knee: knee, ankle: ankle));
}

Body _plank(double dy) => Body(
      left: Side(
        shoulder: _p(0.2, 0.6),
        elbow: _p(0.2, 0.75),
        wrist: _p(0.35, 0.75),
        hip: _p(0.55, 0.61 + dy),
        knee: _p(0.72, 0.615 + dy / 2),
        ankle: _p(0.9, 0.62),
      ),
    );

List<double> _sweep(double a, double b, int n) => [for (var i = 0; i < n; i++) a + (b - a) * i / (n - 1)];
List<Body> _reps(Body Function(double) f, double top, double bottom, int count, [int half = 30]) => [
      for (var c = 0; c < count; c++) ...[..._sweep(top, bottom, half), ..._sweep(bottom, top, half)].map(f),
    ];

FormTracker _run(String id, List<Body> frames) {
  final t = FormTracker(id);
  for (var i = 0; i < frames.length; i++) {
    t.update(frames[i], i * 1000 / 30);
  }
  return t;
}

void main() {
  group('form engine', () {
    test('nine exercises, same ids and faults as the web engine', () {
      expect(formExercises.map((e) => e.id), ['squat', 'pushup', 'lunge', 'rdl', 'press', 'curl', 'lateral', 'bridge', 'plank']);
      expect(faultCues.length, 13);
    });

    test('squat: deep slow reps are clean, shallow ones flagged, quarter squats ignored', () {
      var t = _run('squat', [_squat(175), ..._reps(_squat, 175, 80, 3)]);
      expect(t.reps, 3);
      expect(t.summary().goodReps, 3);
      t = _run('squat', [_squat(175), ..._reps(_squat, 175, 97, 2)]);
      expect(t.reps, 2);
      expect(t.summary().topFault, 'depth');
      t = _run('squat', [_squat(175), ..._reps(_squat, 175, 130, 2)]);
      expect(t.reps, 0);
      t = _run('squat', [_squat(175), ..._reps(_squat, 175, 80, 2, 8)]);
      expect(t.summary().topFault, 'tempo');
    });

    test('curl and press', () {
      var t = _run('curl', [_arm(170), ..._reps(_arm, 170, 45, 4)]);
      expect(t.reps, 4);
      expect(t.summary().goodReps, 4);
      t = _run('curl', [_arm(170), ..._reps((e) => _arm(e, e < 100 ? 45 : 0), 170, 45, 2)]);
      expect(t.summary().topFault, 'swing');
      t = _run('press', [_arm(80, 170), ..._reps((e) => _arm(e, 170), 80, 172, 3)]);
      expect(t.reps, 3);
      expect(t.summary().goodReps, 3);
      t = _run('press', [_arm(80, 170), ..._reps((e) => _arm(e, 170, 22), 80, 172, 2)]);
      expect(t.summary().topFault, 'arch');
    });

    test('lateral raise height', () {
      Body lat(double a) => _arm(175, a);
      var t = _run('lateral', [lat(15), ..._reps(lat, 15, 85, 3)]);
      expect(t.summary().goodReps, 3);
      t = _run('lateral', [lat(15), ..._reps(lat, 15, 120, 2)]);
      expect(t.summary().topFault, 'high');
    });

    test('plank times only good-form seconds', () {
      var t = _run('plank', List.generate(90, (_) => _plank(0)));
      expect(t.summary().holdS, 3);
      t = _run('plank', List.generate(30, (_) => _plank(0.12)));
      expect(t.holdS, 0);
      expect(t.cue, contains('sagging'));
    });

    test('no pose asks the member to step back; summary serialises for the API', () {
      final t = _run('squat', List.generate(5, (_) => const Body()));
      expect(t.seen, isFalse);
      expect(t.cue, startsWith('Step back'));
      final s = _run('squat', [_squat(175), ..._reps(_squat, 175, 97, 1)]).summary().toJson();
      expect(s['exercise'], 'squat');
      expect(s['topFault'], 'depth');
    });
  });
}
