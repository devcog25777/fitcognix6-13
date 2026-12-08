import 'package:fitcognix/data/seed.dart';
import 'package:fitcognix/domain/live.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('live classes', () {
    final start = DateTime.utc(2026, 12, 9, 13);
    test('room opens 15 min early and closes 15 min after the end', () {
      expect(liveWindow(start, 60, DateTime.utc(2026, 12, 9, 12, 44)).state, LiveState.early);
      expect(liveWindow(start, 60, DateTime.utc(2026, 12, 9, 12, 45)).state, LiveState.open);
      expect(liveWindow(start, 60, DateTime.utc(2026, 12, 9, 14, 15)).state, LiveState.open);
      expect(liveWindow(start, 60, DateTime.utc(2026, 12, 9, 14, 16)).state, LiveState.ended);
    });

    test('join link mutes members and keeps recording off', () {
      final u = joinUrl('meet.jit.si', 'FitCognix-abc', displayName: 'Asha', host: false, subject: 'Zumba Gold');
      expect(u, startsWith('https://meet.jit.si/FitCognix-abc#'));
      expect(u, contains('config.startWithAudioMuted=true'));
      expect(u, contains('config.fileRecordingsEnabled=false'));
      expect(joinUrl('meet.jit.si', 'r', displayName: 'Coach', host: true, subject: 's'), contains('config.startWithAudioMuted=false'));
    });

    test('weekly occurrence lands on the right weekday and time', () {
      final wed = DateTime(2026, 12, 9, 10); // a Wednesday
      final d = weeklyOccurrence(3, '10:00', wed); // Thursday slot
      expect(d.weekday, DateTime.thursday);
      expect(d.hour, 10);
      expect(d.difference(wed).inHours, 24);
    });

    test('demo timetable has online and hybrid classes', () {
      final live = makeClasses().where((c) => c.isLive).map((c) => c.id).toSet();
      expect(live, {'c7', 'c15', 'c16', 'c18', 'c23'});
    });
  });
}
