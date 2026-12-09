# Release signing (Android) and the iOS build

Signing is optional. Without it, CI still builds everything: the APK and the app bundle (AAB) are
signed with Flutter's debug key, which is fine for testing on phones but **not** accepted by the
Play Store, and an update signed with a different key cannot install over it. Set up a release key
once, before the first Play Store upload, and keep it for the life of the app.

## 1. Create the upload keystore (once, on your own computer)

You need a JDK (Android Studio ships one; `keytool` is in its `jbr/bin`).

```bash
keytool -genkeypair -v \
  -keystore fitcognix-upload.jks \
  -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 \
  -alias fitcognix
```

It asks for a keystore password, your name and organisation, and a key password (press Enter to
reuse the keystore password). Write the passwords down in a password manager.

**Back up `fitcognix-upload.jks` and the passwords somewhere safe and private.** If you lose them you
cannot publish updates under the same signature (Play App Signing can reset an *upload* key, but it
takes a support request). Never commit the `.jks` file: `.gitignore` already blocks `*.jks`,
`*.keystore` and `key.properties`.

## 2. Add the four repository secrets (for CI)

Turn the keystore into one line of base64:

```bash
# macOS
base64 -i fitcognix-upload.jks | pbcopy
# Linux
base64 -w0 fitcognix-upload.jks > keystore.b64
# Windows (PowerShell)
[Convert]::ToBase64String([IO.File]::ReadAllBytes("fitcognix-upload.jks")) | Set-Clipboard
```

On GitHub open the repository → **Settings → Secrets and variables → Actions → New repository
secret**, and add:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 text from above |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `fitcognix` (or the alias you chose) |
| `ANDROID_KEY_PASSWORD` | the key password |

The next run of **Mobile APK** (`.github/workflows/mobile.yml`) says "Release keystore found in
repository secrets" and signs both the APK and the AAB with it. Delete the secrets and it goes back
to the debug key. Secrets are not passed to workflows from forks.

Check the signature of a downloaded APK with `apksigner verify --print-certs fitcognix-0.9.0.apk`
(Android build-tools): it should show your name, not `CN=Android Debug`.

## 3. Signing a local build (optional)

Create `mobile/android/key.properties` (ignored by git):

```properties
storeFile=/absolute/path/to/fitcognix-upload.jks
storePassword=…
keyAlias=fitcognix
keyPassword=…
```

`flutter build apk --release` and `flutter build appbundle --release` then sign with it.
`storeFile` may also be relative to `mobile/android/`. If the file is missing or incomplete the build
falls back to the environment variables above, then to the debug key, and prints a warning.

## 4. Publishing to the Play Store

Upload the **AAB** (`fitcognix-<version>.aab` on the GitHub release) in Play Console and enrol in
Play App Signing: Google keeps the app-signing key and your keystore becomes the upload key. Bump
`version:` in `mobile/pubspec.yaml` (the `+N` build number must grow with every upload).

## iOS

`.github/workflows/ios.yml` builds on `macos-latest` with `flutter build ios --release --no-codesign`
and attaches `fitcognix-<version>-ios-unsigned.zip` (the `Runner.app`) to each published release. It
proves the iOS build compiles; an unsigned app does not install on an iPhone.

To ship to TestFlight you need a paid Apple Developer Program membership:

1. Open `mobile/ios/Runner.xcworkspace` in Xcode, select the Runner target → *Signing &
   Capabilities*, choose your team and keep the bundle id `in.fitcognix.fitcognix` (or change it).
   The **HealthKit** and **Push Notifications** capabilities are already declared in
   `Runner/Runner.entitlements`.
2. Add `GoogleService-Info.plist` from Firebase to `Runner/` for push notifications.
3. `flutter build ipa --release`, then upload `build/ios/ipa/*.ipa` with Transporter or Xcode.

The deployment target is iOS 15.5 (Google ML Kit pose detection needs it); `ios/Podfile` and the
Xcode project agree on it.
