# FitCognix mobile

Flutter app for FitCognix members — and trainers, in the same app — on Android and iOS. English, हिन्दी and ಕನ್ನಡ; light and dark. It talks only to the FitCognix API in `../server` (AI keys never live on the phone) and falls back to a seeded offline demo when no server is reachable.

## Run it

Needs Flutter **stable 3.50+** (Dart 3.14).

```bash
cd mobile
flutter pub get
flutter analyze
flutter test

flutter run                                                  # login screen → "Try the demo" works offline
flutter run --dart-define=API_URL=http://10.0.2.2:3000/api   # Android emulator → API on the host
flutter run --dart-define=API_URL=http://192.168.1.20:3000/api   # phone on the same Wi-Fi
flutter build apk --release --dart-define=API_URL=https://api.fitcognix.in/api
```

| Build define | Meaning |
| --- | --- |
| `API_URL` | Default API base URL including `/api`. Empty → demo only until a server is set in the app. |
| `RAZORPAY_KEY` | Razorpay **key id** (public) for native checkout. Without it, the server's stub order flow is used. |
| `NO_GOOGLE_FONTS` | `true` to skip Google Fonts (tests set this in code). |

The server URL can be changed at runtime: **Connect a server** on the login screen or **Settings → Server**. *Test* calls the public `GET /api/health`. It is stored on the device; `/api` is added if missing and plain `host:port` becomes `http://host:port/api`.

Local API for development: `docker compose up -d postgres redis`, then in `server/` set `OTP_DEV_ECHO=true` so `POST /auth/otp/request` returns the code and the app pre-fills it.

Optional native setup:
- **Push (FCM)**: add `android/app/google-services.json` and `ios/Runner/GoogleService-Info.plist`. Without them push is disabled quietly; the device token is registered with `POST /notifications/devices` after a live sign-in.
- **Release signing**: CI signs the release APK with the debug key. Add a keystore and `signingConfigs.release` before shipping to Play.

## What's in it

| Tab / screen | Member flow | API |
| --- | --- | --- |
| Login | Phone OTP (+91), language picker, server picker, offline demo | `POST /auth/otp/request`, `/auth/otp/verify` |
| Onboarding | Profile, goal, level, diet, PAR-Q (any "yes" → see-a-doctor note) → calorie/protein targets | `POST /members/me/onboard` |
| Today | Session for the day, calorie + protein rings, water, streak, next class, weight trend | derived from cached logs |
| Train | Programmes, 43-exercise library with cues, set logger pre-filled from last session, rest timer with haptics, PRs (Epley e1RM), weekly volume | `GET /programmes`, `/exercises`, `POST /workouts` |
| Nutrition | 134-item Indian food DB with veg / egg / non-veg / vegan filters, meal-slot logging, water, 7-day chart, 7-day plan + grocery list | `GET /foods`, `POST/DELETE /meals`, `PUT /water` |
| Progress | Weight, BMI (Asian cut-offs), US Navy body fat, lean mass, five girths, body composition (muscle mass, visceral fat with healthy-range band, change since first scan), charts, private photos (device only) | `GET/POST /progress` |
| Classes | Week timetable, book, cancel, waitlist with automatic promotion, PT credits | `GET /classes`, `POST/DELETE /classes/:id/book` |
| Membership | Digital card with QR `FCX:<memberCode>:<validTill>`, plans, Razorpay checkout, GST invoice, freeze | `/plans`, `/payments/*`, `/memberships/*` |
| Coach | Chat in en/hi/kn with voice in/out, plan drafts, weekly review — **through the server's AI gateway only** | `POST /ai/complete`, `/ai/plans` |
| Community | Eight ready-made 7 / 30 / 90-day challenges with one check-off a day, progress grid, "days behind" nudge and a per-challenge branch leaderboard; group activities (run club, yoga, trek, ride, potluck) with RSVP, capacity, waitlist with automatic promotion and a map link; success stories with explicit quote consent, optional photo consent (withdrawable) and trainer approval; overall leaderboard and badges | `/challenges`, `/challenges/templates`, `/challenges/:id/leaderboard`, `/events`, `/stories`, `/leaderboard` |
| **Messages** (Phase 6) | One thread per member–trainer / member–dietitian pair, unread counts on both sides (More tab badge), "Seen" receipts, safety red flags on member messages for staff | `/messages/threads`, `/messages/threads/:id` |
| **Notifications** (Phase 6) | Bell with unread badge on Today, inbox with mark-read / mark-all-read, taps open the linked screen | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` |
| **Privacy centre** (Phase 6) | Dated consents for health data, photos, AI processing and marketing; download my data (JSON, copied to the clipboard); delete my account (type DELETE); guardian name, phone and consent for under-18s (also asked in onboarding). Withdrawing AI consent pauses the coach, plan drafts, weekly review and photo logging; under-18s never get AI diet drafts | `/privacy/consents`, `/privacy/export`, `DELETE /privacy/account`, `POST /members/me/consents` |
| Form check | On-device ML Kit pose → squat / push-up rep counter and cues (preview) | none — frames never leave the phone |
| Settings | Language (ARB l10n), theme (dark / light / system), server, data source, role (demo), Health Connect / Apple Health steps, sign out | `PATCH /members/me` |
| **Branches** (Phase 5) | From More for manager / admin / owner: last month's net revenue, EBITDA margin, active members, staff present and pending transfers. The owner switches between every branch and the network total; a branch manager sees only their own branch | `GET /analytics/branches` (server-scoped) |
| **Desk** (trainer mode) | Shown as a tab for trainer / admin / owner: assigned members (attention-first: inactive 7+ days, expiring), safety-flagged questions, assign programme, approve / send back AI plans, QR check-in scanner, session log | `GET /trainers/me/members`, `/trainers/me/flags`, `PATCH /ai/plans/:id/review`, `POST /attendance/checkin`, `POST /trainers/sessions` |

**Safety.** The coach never diagnoses or prescribes. Every question is screened on the device (`lib/domain/safety.dart`, mirroring the server) for chest pain, fainting, pregnancy, diabetes medication, heart/BP, injury, under-18 and disordered eating in all three languages; flagged answers carry a doctor/trainer note, and AI plans stay "pending" until a trainer approves them.

## Architecture

```
lib/
├── main.dart, app.dart, router.dart   bootstrap, MaterialApp.router, go_router (StatefulShellRoute tabs + auth/onboarding redirects)
├── core/            config (dart-defines), server_config (runtime API URL), theme (FcPalette light/dark), l10n helpers, util (dates, ₹, BMI, Navy BF, GST)
├── data/
│   ├── api/         FitCognixApi (dio, JWT interceptor, ApiException), token store (flutter_secure_storage)
│   ├── models.dart, app_state.dart, catalog.dart (bundled foods/exercises/programmes), seed.dart (demo), local_store.dart (cache + outbox)
├── domain/          pure Dart: derived stats, meal planner, rep counter, safety layer — unit-tested
├── state/           Riverpod: AppController (single store; optimistic writes → outbox → API), providers
├── features/<name>/ one folder per screen (auth, onboarding, today, train, nutrition, progress, classes, membership, coach, community, formcheck, settings, trainer, more, shell)
├── services/        push (FCM), razorpay, voice (speech_to_text + flutter_tts), health
├── widgets/         design system: FcPage, FcCard, Ring, Seg, Tag, Note, charts
└── l10n/            app_{en,hi,kn}.arb → gen/ (flutter gen-l10n)
```

**Offline-first.** Every action updates local state first (instant UI), persists it, and in live mode queues the write in an outbox flushed in order when the network is back (on launch, resume and after each write). Writes the server rejects as invalid are dropped so one bad row can't block the queue. Demo mode never touches the network.

## Tests

`flutter test` runs the suites below:
- `domain_test.dart` — rep counter, side selection, BMI / calorie / Navy / GST maths, safety red flags in en/hi/kn, server URL normalisation
- `api_test.dart` — OTP flow and bearer token, AI gateway request shape, offline vs server errors (fake dio adapter)
- `controller_test.dart` — booking / waitlist / promotion, food, water, body and workout logs, plan review, sign-out
- `trainer_test.dart` — member QR parsing, demo check-in, `/trainers/me/members` mapping, state JSON round trip
- `branch_ops_test.dart` — branch visibility by role, payslip (PF / ESI / Karnataka PT), transfer quotes, GSTIN checksum, network totals (same maths as web and server)
- `community_test.dart` — Phase 6 rules from `lib/domain/community.dart`: RSVP and waitlist promotion, per-side unread counts, broadcast segments, challenge check-off, under-18 guardian and AI-diet rules, diet-plan safety, story publishing (same rules as web and server). `phase6_screens_test.dart` — the Phase 6 screens and controller in the offline demo: check-off and leaderboard, RSVP / waitlist / promotion, stories and consent, unread counts and red flags, inbox, AI-consent and under-18 gating, body-composition validation, JSON round trip, delete account, and hi / kn at 360 px.
- `widget_test.dart` — login → demo, trainer Desk tab, language + theme switching, and every screen rendered in en/hi/kn × dark/light with no layout errors

## CI

`.github/workflows/mobile.yml` runs `flutter analyze`, `flutter test` and `flutter build apk --release` on pushes to `main` that touch `mobile/` (and on PRs), then uploads `app-release.apk` as the `fitcognix-apk-<sha>` artifact. Set the repository variable `API_URL` to bake a default server into the APK.

## Not yet done

- iOS build/signing in CI (needs a macOS runner and Apple certificates).
- Offline cache for classes and plans beyond the last fetch; drift/SQLite if the cache outgrows shared_preferences.
- Form check is a preview (squat, push-up); more lifts in Phase 4.
