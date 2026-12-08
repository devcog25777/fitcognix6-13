import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/server_config.dart';
import '../data/api/api.dart';
import '../data/api/token_store.dart';
import '../data/catalog.dart';
import '../data/local_store.dart';

/// Overridden in main() once assets and prefs are loaded.
final catalogProvider = Provider<Catalog>((ref) => throw UnimplementedError('catalogProvider must be overridden'));
final prefsProvider = Provider<SharedPreferences>((ref) => throw UnimplementedError('prefsProvider must be overridden'));

final localStoreProvider = Provider<LocalStore>((ref) => LocalStore(ref.watch(prefsProvider)));
final tokenStoreProvider = Provider<TokenStore>((ref) => SecureTokenStore());
/// Rebuilt whenever the server URL changes in Settings or on the login screen.
final apiProvider = Provider<FitCognixApi>((ref) => FitCognixApi(tokens: ref.watch(tokenStoreProvider), baseUrl: ref.watch(apiBaseUrlProvider)));
