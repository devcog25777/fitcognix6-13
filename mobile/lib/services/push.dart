import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Push notifications (class reminders, renewal nudges, trainer replies).
///
/// Guarded: if the app is built without Firebase config files
/// (android/app/google-services.json, ios/Runner/GoogleService-Info.plist)
/// initialisation fails quietly and [enabled] stays false.
class PushService {
  PushService._();
  static final instance = PushService._();

  bool enabled = false;
  String? token;

  Future<void> init() async {
    try {
      await Firebase.initializeApp();
      final m = FirebaseMessaging.instance;
      await m.requestPermission();
      // The server sends through FCM HTTP v1 `message.token`, which takes the registration
      // token; move to register()/onRegistered (FID) together with the server.
      // ignore: deprecated_member_use
      token = await m.getToken();
      enabled = true;
      FirebaseMessaging.onMessage.listen((msg) => debugPrint('FitCognix push: ${msg.notification?.title}'));
      // The token is registered with POST /notifications/devices after a live sign-in (AppController.refreshFromServer).
    } catch (e) {
      enabled = false;
      debugPrint('FitCognix push disabled: $e');
    }
  }
}
