// Joint-angle rep counter for squats and push-ups, ported from web/src/pages/FormCheck.tsx.
// Pure Dart so it is unit-tested without a camera; the screen feeds it ML Kit landmarks.
import 'dart:math' as math;

class Pt {
  const Pt(this.x, this.y, [this.visibility = 1]);
  final double x, y, visibility;
}

enum FormMode { squat, pushup }

/// Angle ABC in degrees, 0–180.
double jointAngle(Pt a, Pt b, Pt c) {
  final rad = math.atan2(c.y - b.y, c.x - b.x) - math.atan2(a.y - b.y, a.x - b.x);
  var deg = (rad * 180 / math.pi).abs();
  if (deg > 180) deg = 360 - deg;
  return deg;
}

/// One body side's landmarks, picked by the caller (whichever side the camera sees better).
class Side {
  const Side({required this.shoulder, required this.elbow, required this.wrist, required this.hip, required this.knee, required this.ankle});
  final Pt shoulder, elbow, wrist, hip, knee, ankle;
}

class RepCounter {
  RepCounter(this.mode);
  final FormMode mode;
  int reps = 0;
  bool _down = false;
  double _min = 180;
  double? lastAngle;
  String cue = 'Stand side-on to the camera, full body in frame.';

  void reset() {
    reps = 0;
    _down = false;
    _min = 180;
    lastAngle = null;
  }

  /// Feeds one frame. Returns true when this frame completed a rep.
  bool update(Side s) => mode == FormMode.squat ? _squat(s) : _pushup(s);

  bool _squat(Side s) {
    final k = jointAngle(s.hip, s.knee, s.ankle);
    final torso = (math.atan2(s.shoulder.x - s.hip.x, s.hip.y - s.shoulder.y) * 180 / math.pi).abs();
    lastAngle = k;
    _min = math.min(_min, k);
    if (!_down && k < 100) _down = true;
    if (_down && k > 160) {
      _down = false;
      reps++;
      cue = _min > 95
          ? 'Rep counted — sit a little deeper next one.'
          : torso > 50
              ? 'Good depth. Keep the chest prouder.'
              : 'Clean rep. Brace and go again.';
      _min = 180;
      return true;
    }
    if (!_down && k < 140 && k > 110) cue = 'Keep going — hips below knees.';
    return false;
  }

  bool _pushup(Side s) {
    final e = jointAngle(s.shoulder, s.elbow, s.wrist);
    final line = jointAngle(s.shoulder, s.hip, s.ankle);
    lastAngle = e;
    _min = math.min(_min, e);
    if (!_down && e < 95) _down = true;
    if (_down && e > 155) {
      _down = false;
      reps++;
      cue = line < 155
          ? 'Rep counted — hips are sagging, squeeze glutes.'
          : _min > 90
              ? 'Rep counted — lower your chest a bit more.'
              : 'Strong rep. Body in one line.';
      _min = 180;
      return true;
    }
    return false;
  }
}

/// Picks the body side the camera sees better (higher mean landmark visibility).
/// [lm] is keyed by ML Kit landmark names: `leftShoulder`, `rightKnee`, ….
/// Returns null when either side is missing a joint or the best side is barely visible.
Side? bestSide(Map<String, Pt> lm, {double minVisibility = 0.5}) {
  Side? side(String p) {
    final parts = [for (final j in ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle']) lm['$p$j']];
    if (parts.any((e) => e == null)) return null;
    return Side(shoulder: parts[0]!, elbow: parts[1]!, wrist: parts[2]!, hip: parts[3]!, knee: parts[4]!, ankle: parts[5]!);
  }

  double vis(Side? s) => s == null ? -1 : [s.shoulder, s.elbow, s.wrist, s.hip, s.knee, s.ankle].fold(0.0, (a, p) => a + p.visibility) / 6;
  final l = side('left'), r = side('right');
  final best = vis(l) >= vis(r) ? l : r;
  return vis(best) < minVisibility ? null : best;
}
