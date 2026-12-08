import 'package:fitcognix/core/server_config.dart';
import 'package:fitcognix/core/util.dart';
import 'package:fitcognix/domain/rep_counter.dart';
import 'package:fitcognix/domain/safety.dart';
import 'package:flutter_test/flutter_test.dart';

Side _squatSide(double kneeAngleDeg) {
  // Hip above knee, ankle straight below knee; rotate hip around the knee to get the angle.
  const knee = Pt(0, 0);
  const ankle = Pt(0, 1);
  final rad = kneeAngleDeg * 3.141592653589793 / 180;
  final hip = Pt(-_sin(rad), _cos(rad));
  return Side(shoulder: Pt(hip.x, hip.y - 1), elbow: Pt(hip.x, hip.y - 0.5), wrist: Pt(hip.x, hip.y), hip: hip, knee: knee, ankle: ankle);
}

double _sin(double r) => _taylor(r, true);
double _cos(double r) => _taylor(r, false);
double _taylor(double x, bool sin) {
  var term = sin ? x : 1.0, sum = term;
  for (var n = 1; n < 20; n++) {
    final k = sin ? 2 * n : 2 * n - 1;
    term *= -x * x / (k * (k + 1));
    sum += term;
  }
  return sum;
}

void main() {
  group('rep counter', () {
    test('joint angle', () {
      expect(jointAngle(const Pt(1, 0), const Pt(0, 0), const Pt(0, 1)), closeTo(90, 0.01));
      expect(jointAngle(const Pt(-1, 0), const Pt(0, 0), const Pt(1, 0)), closeTo(180, 0.01));
    });

    test('counts a squat only after going below 100° and back above 160°', () {
      final c = RepCounter(FormMode.squat);
      expect(c.update(_squatSide(175)), isFalse);
      expect(c.update(_squatSide(120)), isFalse);
      expect(c.update(_squatSide(175)), isFalse, reason: 'half rep does not count');
      expect(c.update(_squatSide(85)), isFalse);
      expect(c.update(_squatSide(170)), isTrue);
      expect(c.reps, 1);
      c.reset();
      expect(c.reps, 0);
    });

    test('bestSide picks the more visible side and rejects low visibility', () {
      Map<String, Pt> side(String p, double v) => {for (final j in ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle']) '$p$j': Pt(p == 'left' ? 1 : 2, 0, v)};
      final s = bestSide({...side('left', 0.9), ...side('right', 0.6)});
      expect(s!.hip.x, 1);
      expect(bestSide({...side('left', 0.2), ...side('right', 0.3)}), isNull);
      expect(bestSide(const {}), isNull);
    });
  });

  group('health maths', () {
    test('BMI with Asian cut-offs', () {
      expect(bmi(81.2, 176), closeTo(26.2, 0.1));
      expect(bmiBand(22.9), 'Normal');
      expect(bmiBand(23.5), 'Overweight');
    });

    test('calorie target has a floor and adjusts for goal', () {
      final loss = calorieTarget(gender: 'male', kg: 86, cm: 176, age: 29, goal: 'fat_loss');
      final gain = calorieTarget(gender: 'male', kg: 86, cm: 176, age: 29, goal: 'weight_gain');
      expect(gain - loss, 800);
      expect(calorieTarget(gender: 'female', kg: 40, cm: 150, age: 60, goal: 'fat_loss'), 1300);
    });

    test('Navy body fat and GST split', () {
      expect(navyBodyFat('male', 176, 92, 38), inInclusiveRange(18, 26));
      expect(navyBodyFat('female', 160, 80, 32).isNaN, isTrue);
      final g = gstSplit(1180);
      expect(g.taxable, closeTo(1000, 0.001));
      expect(g.cgst + g.sgst, closeTo(180, 0.001));
    });
  });

  group('safety layer', () {
    test('flags red-flag questions in English, Hindi and Kannada', () {
      expect(detectRedFlags('I get chest pain when I run'), contains(RedFlag.chestPain));
      expect(detectRedFlags('दौड़ते समय सीने में दर्द होता है'), contains(RedFlag.chestPain));
      expect(detectRedFlags('ನಾನು ಗರ್ಭಿಣಿ, ವ್ಯಾಯಾಮ ಮಾಡಬಹುದೇ?'), contains(RedFlag.pregnancy));
      expect(detectRedFlags('What should I eat after leg day?'), isEmpty);
      expect(safetyNote([RedFlag.chestPain], 'en'), isNotNull);
      expect(safetyNote(const [], 'en'), isNull);
    });

    test('system prompt forbids diagnosis and prescriptions', () {
      final p = systemPrompt('kn', 'Name: Rahul').toLowerCase();
      expect(p, contains('kannada'));
      expect(p.contains('diagnos') || p.contains('medic'), isTrue);
    });
  });

  test('server URL normalisation', () {
    expect(ApiBaseUrl.normalise('192.168.1.20:3000'), 'http://192.168.1.20:3000/api');
    expect(ApiBaseUrl.normalise('https://api.fitcognix.in/'), 'https://api.fitcognix.in/api');
    expect(ApiBaseUrl.normalise('https://api.fitcognix.in/api'), 'https://api.fitcognix.in/api');
    expect(ApiBaseUrl.normalise('  '), '');
  });
}
