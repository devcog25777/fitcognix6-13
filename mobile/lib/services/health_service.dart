import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:health/health.dart';

/// One day of device data, shaped like the API's `POST /wearables/sync` body.
class WearableDay {
  WearableDay(this.date);
  final String date;
  int? steps;
  int? sleepMinutes;
  int? restingHr;
  int? activeKcal;

  bool get isEmpty => steps == null && sleepMinutes == null && restingHr == null && activeKcal == null;

  Map<String, dynamic> toJson() => {
        'date': date,
        if (steps != null) 'steps': steps,
        if (sleepMinutes != null) 'sleepMinutes': sleepMinutes,
        if (restingHr != null) 'restingHr': restingHr,
        if (activeKcal != null) 'activeKcal': activeKcal,
      };
}

/// Health Connect (Android) and Apple Health (iOS): steps, sleep, resting heart rate, active energy.
/// Read-only. Callers must only use this after the member granted health-data consent.
class HealthService {
  final _health = Health();
  bool _configured = false;

  static const types = [
    HealthDataType.STEPS,
    HealthDataType.SLEEP_ASLEEP,
    HealthDataType.RESTING_HEART_RATE,
    HealthDataType.ACTIVE_ENERGY_BURNED,
  ];

  /// 'apple_health' on iOS, 'health_connect' on Android.
  static String get source => Platform.isIOS ? 'apple_health' : 'health_connect';

  Future<bool> _authorise() async {
    if (!_configured) {
      await _health.configure();
      _configured = true;
    }
    return _health.requestAuthorization(types, permissions: types.map((_) => HealthDataAccess.READ).toList());
  }

  static String _iso(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  /// Asks for read access and returns today's steps, or null if unavailable/denied.
  Future<int?> todaySteps() async {
    try {
      if (!await _authorise()) return null;
      final now = DateTime.now();
      return await _health.getTotalStepsInInterval(DateTime(now.year, now.month, now.day), now);
    } catch (e) {
      debugPrint('health: $e');
      return null;
    }
  }

  /// Daily totals for the last [days] days (today included), oldest first. Null if denied/unavailable.
  /// Sleep is counted for the night that ends on each date.
  Future<List<WearableDay>?> lastDays({int days = 14}) async {
    try {
      if (!await _authorise()) return null;
      final now = DateTime.now();
      final start = DateTime(now.year, now.month, now.day).subtract(Duration(days: days - 1));
      final out = <String, WearableDay>{};
      WearableDay at(DateTime d) => out.putIfAbsent(_iso(d), () => WearableDay(_iso(d)));

      for (var i = 0; i < days; i++) {
        final d0 = start.add(Duration(days: i));
        final d1 = i == days - 1 ? now : d0.add(const Duration(days: 1));
        final steps = await _health.getTotalStepsInInterval(d0, d1);
        if (steps > 0) at(d0).steps = steps;
      }

      final points = _health.removeDuplicates(await _health.getHealthDataFromTypes(
        types: const [HealthDataType.SLEEP_ASLEEP, HealthDataType.RESTING_HEART_RATE, HealthDataType.ACTIVE_ENERGY_BURNED],
        startTime: start.subtract(const Duration(hours: 12)),
        endTime: now,
      ));
      final hr = <String, List<double>>{};
      final kcal = <String, double>{};
      final sleep = <String, double>{};
      for (final p in points) {
        final v = p.value;
        final n = v is NumericHealthValue ? v.numericValue.toDouble() : null;
        switch (p.type) {
          case HealthDataType.SLEEP_ASLEEP:
            final mins = p.dateTo.difference(p.dateFrom).inMinutes.toDouble();
            if (mins > 0 && mins < 16 * 60) sleep[_iso(p.dateTo)] = (sleep[_iso(p.dateTo)] ?? 0) + mins;
          case HealthDataType.RESTING_HEART_RATE:
            if (n != null) hr.putIfAbsent(_iso(p.dateFrom), () => []).add(n);
          case HealthDataType.ACTIVE_ENERGY_BURNED:
            if (n != null) kcal[_iso(p.dateFrom)] = (kcal[_iso(p.dateFrom)] ?? 0) + n;
          default:
            break;
        }
      }
      final first = _iso(start);
      sleep.forEach((k, v) { if (k.compareTo(first) >= 0) at(DateTime.parse(k)).sleepMinutes = v.round(); });
      hr.forEach((k, v) { if (k.compareTo(first) >= 0) at(DateTime.parse(k)).restingHr = (v.reduce((a, b) => a + b) / v.length).round(); });
      kcal.forEach((k, v) { if (k.compareTo(first) >= 0) at(DateTime.parse(k)).activeKcal = v.round(); });

      final list = out.values.where((d) => !d.isEmpty).toList()..sort((a, b) => a.date.compareTo(b.date));
      return list;
    } catch (e) {
      debugPrint('health: $e');
      return null;
    }
  }
}
