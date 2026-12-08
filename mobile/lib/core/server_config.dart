import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../state/providers.dart';
import 'config.dart';

/// The API base URL the app talks to. Starts from the build-time `--dart-define=API_URL`
/// and can be changed at runtime (login screen → Server, or Settings), persisted on device.
/// Empty means "no server": only the offline demo is offered.
final apiBaseUrlProvider = NotifierProvider<ApiBaseUrl, String>(ApiBaseUrl.new);

class ApiBaseUrl extends Notifier<String> {
  static const prefsKey = 'fitcognix:apiUrl';

  @override
  String build() => ref.read(prefsProvider).getString(prefsKey) ?? AppConfig.apiUrl;

  /// Accepts `host:port`, `http(s)://host[:port]` with or without the `/api` suffix.
  static String normalise(String raw) {
    var u = raw.trim();
    if (u.isEmpty) return '';
    if (!u.startsWith(RegExp(r'https?://'))) u = 'http://$u';
    while (u.endsWith('/')) {
      u = u.substring(0, u.length - 1);
    }
    if (!u.endsWith('/api')) u = '$u/api';
    return u;
  }

  Future<void> set(String raw) async {
    final u = normalise(raw);
    final prefs = ref.read(prefsProvider);
    if (u.isEmpty || u == AppConfig.apiUrl) {
      await prefs.remove(prefsKey);
      state = AppConfig.apiUrl;
    } else {
      await prefs.setString(prefsKey, u);
      state = u;
    }
  }
}
