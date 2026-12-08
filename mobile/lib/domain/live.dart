// Live video classes — window + demo link helpers (mirror server/src/classes/live.ts and
// web/src/lib/live.ts). With the API the join URL comes from GET /api/classes/:id/live.
import 'dart:convert';

const openEarlyMin = 15;
const closeLateMin = 15;
const liveDomain = 'meet.jit.si';

enum LiveState { early, open, ended }

class LiveWindow {
  const LiveWindow(this.state, this.opensAt, this.closesAt);
  final LiveState state;
  final DateTime opensAt, closesAt;
}

LiveWindow liveWindow(DateTime startsAt, int minutes, [DateTime? now]) {
  final n = now ?? DateTime.now();
  final opens = startsAt.subtract(const Duration(minutes: openEarlyMin));
  final closes = startsAt.add(Duration(minutes: minutes + closeLateMin));
  final state = n.isBefore(opens) ? LiveState.early : (n.isAfter(closes) ? LiveState.ended : LiveState.open);
  return LiveWindow(state, opens, closes);
}

/// Jitsi link with members muted on join and recording/streaming off.
String joinUrl(String domain, String room, {required String displayName, required bool host, required String subject}) {
  final cfg = <String, Object>{
    'config.subject': subject,
    'config.startWithAudioMuted': !host,
    'config.startWithVideoMuted': false,
    'config.prejoinConfig.enabled': true,
    'config.disableDeepLinking': false,
    'config.fileRecordingsEnabled': false,
    'config.liveStreamingEnabled': false,
    'config.transcription.enabled': false,
    'userInfo.displayName': displayName,
  };
  final hash = cfg.entries.map((e) => '${e.key}=${Uri.encodeComponent(jsonEncode(e.value))}').join('&');
  return 'https://$domain/${Uri.encodeComponent(room)}#$hash';
}

/// This week's start of a weekly slot (weekday 0 = Monday, time HH:mm) on the device clock.
DateTime weeklyOccurrence(int weekday, String time, [DateTime? now]) {
  final n = now ?? DateTime.now();
  final monday = DateTime(n.year, n.month, n.day - (n.weekday - 1));
  final parts = time.split(':');
  return DateTime(monday.year, monday.month, monday.day + weekday, int.parse(parts[0]), int.parse(parts[1]));
}
