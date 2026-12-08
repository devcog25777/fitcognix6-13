# FitCognix

Training, nutrition and coaching for FitCognix studios in Hubballi–Dharwad. One app for members, trainers and the front office — in English, हिन्दी and ಕನ್ನಡ.

**Live demo:** https://devcog25777.github.io/fitcognix6-13/

The demo runs entirely in your browser with a seeded member (Rahul, ten weeks into a fat-loss block at the Vidyanagar branch). Switch between **Member**, **Trainer**, **Dietitian**, **Manager** (runs the Gokul Road branch) and **Admin** (the owner, sees every branch) in the top bar. Nothing you enter leaves the device except messages to the AI coach.

![Member dashboard](assets/screenshots/dashboard.png)

## What's in it

**For members**
- Today: the day's session, calorie and protein rings, water, streak, next class
- Training programmes for every level and goal, a 43-exercise library with cues, a set-by-set logger with rest timer and PRs
- A 134-item Indian food database — idli to ragi mudde, jolada rotti to chicken sukka — with veg / egg / non-veg / vegan filters, a 7-day plan and grocery list
- Body transformation: weight, BMI, US Navy body fat, girth measurements, private before/after photos
- Class timetable with booking, cancellation and waitlist; membership card with QR check-in; renewals with discount coupons and a GST invoice you can save as PDF; membership freeze; refer-a-friend code with reward days; move your membership to another branch
- Challenges, leaderboard and badges
- AI coach with voice, workout and diet plan drafts, and a weekly review of your own logs
- Camera form check (preview): squat and push-up rep counting on the device
- **Insights (progress intelligence):** readiness score from a 10-second daily check-in, 4-week consistency score, training load vs your 4-week average, automatic difficulty advice (push on, hold, deload, level up), weekly sets per muscle, weight trend judged against your goal, and an AI-written progress report (PDF) that only narrates computed numbers and waits for trainer sign-off
- Progressive-overload targets in the set logger: add weight when every set hits the top of the range, deload after two missed sessions

**For trainers** — assigned members, assign programmes and targets, approve or send back AI-written plans, see safety-flagged questions, log sessions, message members, approve success stories.

**Community, engagement and trust (Phase 6)**
- *Challenges*: ready-made 7, 30 and 90-day templates (hydration, no added sugar, sleep reset, 10k steps, plank ladder, protein target, transformation, sunrise club) with join, a daily check-off grid and a per-challenge branch leaderboard.
- *Group activities*: Sunday run club and sunrise yoga at Unkal Lake, a Kalghatgi forest trek, a Dharwad university ride — date, place (Google Maps), host, RSVP with capacity, waitlist with automatic promotion, add to calendar (.ics). Trainers and admins add activities.
- *Success stories*: members submit a before/after result and a quote with explicit consent (photos optional and separate); the trainer approves before anything is published.
- *Sharing*: a share card drawn on a canvas, shared with the Web Share API (image where supported) or a WhatsApp link and PNG download.
- *Messages*: one thread per member–trainer and member–dietitian pair with unread counts on both sides; member messages pass the safety red-flag detector so the coach sees chest pain, fainting or injury at a glance.
- *Notification centre*: member bell with unread badge and an inbox; admins compose broadcasts to a segment (all, a branch, expiring in 7 days, inactive 14+ days, class bookers) over push (FCM), WhatsApp and in-app, send now or schedule, and see history with delivered and opened counts (simulated in the demo). Promotions reach only members who allowed marketing.
- *Body composition*: optional muscle mass and visceral fat from a scan, "when measured", with their own chart.
- *Privacy centre*: per-purpose consent (health data, photos, AI processing, marketing), download my data (JSON), delete my account. Under-18 members need a guardian's name, phone and consent at sign-up, and AI diet drafts are off for them — diet plans come from a trainer or the dietitian. Plain-language Privacy Policy and Terms aligned with India's DPDP Act 2023 (**draft for legal review**).
- *Dietitian role*: sees assigned members' food logs with 7-day averages against targets, writes diet plans (≥ 1,200 kcal, no medicines) that members see as "Dietitian plan".

**Live video classes (Phase 4)** — timetable slots can be studio, online or hybrid. Booked members (and the class trainer or branch admins as host) get a private Jitsi Meet room from 15 min before start to 15 min after the end; members join muted, recording and streaming are off, and joining marks attendance. Free by default (`meet.jit.si`; its first host signs in once with Google/GitHub to open a room) or switch to a self-hosted Jitsi with `LIVE_DOMAIN`. `GET /api/classes/:id/live`; web `/live/:id` embeds the room; the phone opens it in the browser or the Jitsi app.

**Camera form check (Phase 4)** — on-device pose AI (MediaPipe on web, ML Kit on the phone) for 9 movements: squat, push-up, lunge, Romanian deadlift, shoulder press, biceps curl, lateral raise, glute bridge and a timed plank. Each rep gets a tempo, range and one fault (depth, tempo, chest drop, sagging hips, torso lean, knee-dominant hinge, back arch, lockout, elbow swing, raising too high, no pause); the plank clock only runs in a straight line. Saved sessions (counts and main fault, never video) go to `/api/form-sessions` and the trainer desk. Engine: `web/src/lib/formEngine.ts`, mirrored in `mobile/lib/domain/form_engine.dart`, both tested on synthetic poses (`npm run test:form`, `flutter test`).

**Wearable sync** — with health-data consent, the phone app reads 14 days of steps, sleep, resting heart rate and active energy from Health Connect (Android) or Apple Health (iOS) and uploads them; the web app imports an Apple Health `export.xml` (streamed, last 90 days) or a CSV. Readiness uses device sleep when there is no check-in and lowers the score when resting HR is 4–7+ bpm above the member's 28-day normal. Withdrawing consent deletes the data.

**Plan library** — trainer-approved workout and diet plans (South Indian veg fat loss, North Indian non-veg recomposition, vegetarian weight gain, vegan, home full-body, upper/lower, PPL, strength for women, HIIT, yoga) filtered by goal, level and diet. Assign one and the member gets an already-approved plan; approve an AI draft and save it to the library in one click. Diet plans under 1,200 kcal and anything naming medicines are refused.

**For the owner** — members, renewals, dues, revenue vs expenses, check-ins and peak hours, class occupancy, trainer performance, retention, inactive members, goodwill extensions, discount coupons, CSV / Excel / PDF reports, branch filter.

**Multi-branch (Phase 5)** — the owner sees every branch; a branch manager sees only their own (the same rule on web, API and phone).
- *Franchise onboarding*: an eight-step checklist (LOI and fee, partner KYC, GSTIN with checksum, agreement, fit-out audit, staff, local prices, go-live). Go-live creates the branch, which then appears in every switcher, P&L and transfer list.
- *Branch P&L*: collections → GST out → payroll, rent, utilities, servicing, marketing → franchise royalty on net revenue → EBITDA and margin, per branch and consolidated, any of the last six months, CSV / Excel / PDF.
- *Staff payroll and attendance*: daily roll call (present, half day, leave, absent; Sundays off), payroll with loss of pay, PT commission, PF (12 %, ₹15,000 ceiling), ESI (0.75 % up to ₹21,000), Karnataka professional tax, approve → paid, payslips as PDF.
- *Member transfers*: the source branch (or the member, from the app) requests; the destination branch or the owner approves. The unused value moves: a cheaper branch gives more days, a dearer one fewer, or the member pays the top-up to keep every day. ₹500 fee, waived on annual plans.
- *Cross-branch analytics*: ranking by margin with revenue share, revenue per member, staff cost %, check-ins, class fill and renewals, plus six-month revenue by branch — on the admin dashboard and the Branches page. The API keeps a monthly fact table per branch (`BranchMonthlyFact`), rebuilt nightly, exportable for BI tools.

| | |
| --- | --- |
| ![Nutrition](assets/screenshots/nutrition.png) | ![Progress](assets/screenshots/progress.png) |
| ![Admin](assets/screenshots/admin.png) | ![Coach in Kannada](assets/screenshots/coach-kannada.png) |

![Insights](assets/screenshots/insights.png)

![Plan library](assets/screenshots/library.png)

![Devices](assets/screenshots/devices.png)

![Form check](assets/screenshots/formcheck.png)

![Live classes](assets/screenshots/live-classes.png)

![Mobile](assets/screenshots/mobile.png)

![Branches](assets/screenshots/branches.png)

| | |
| --- | --- |
| ![Community](assets/screenshots/community.png) | ![Messages](assets/screenshots/messages.png) |
| ![Notifications](assets/screenshots/notifications.png) | ![Dietitian desk](assets/screenshots/dietitian.png) |

![Privacy centre](assets/screenshots/privacy.png)

## AI that doesn't run out

The coach can use Pollinations (free, no key), Google Gemini, Groq, OpenRouter, Cerebras, Mistral, Hugging Face, Cloudflare Workers AI, GitHub Models, a local Ollama, any OpenAI-compatible endpoint, OpenAI or Anthropic. Put them in any order. If one returns an auth error, runs out of credits, rate-limits or times out, the next one answers and the failed one cools down.

![AI providers](assets/screenshots/ai-providers.png)

Every answer passes a safety layer: no diagnosis or medicine advice, a doctor/trainer note when someone mentions chest pain, fainting, pregnancy, diabetes medication, injury, being under 18 or disordered eating — and every AI plan stays "Reviewed by trainer: pending" until a trainer signs it off.

Details, free tiers and where to get each key: [docs/AI-PROVIDERS.md](docs/AI-PROVIDERS.md).

### Adding a key

1. Open **Settings → AI providers**.
2. Expand a provider, paste the key, pick a model, press **Test**.
3. Switch it on and drag it where you want it in the list.

In the demo, keys stay in your browser's local storage. In production they live in `server/.env` and the app talks only to the FitCognix API.

## Run it

```bash
# web app
cd web
npm install
npm run dev          # http://localhost:5173

# API (needs Postgres + Redis, or use docker compose)
cp server/.env.example server/.env
docker compose up -d postgres redis
cd server
npm install
npx prisma migrate deploy && npm run seed
npm run start:dev    # http://localhost:3000/api
```

`docker compose up` builds and runs the API, Postgres and Redis together.

### Mobile app (Flutter, Android and iOS)

The member app lives in `mobile/` (Flutter stable 3.50, Riverpod, go_router, dio, ARB l10n in en / hi / kn, light and dark themes). It runs against the API above or, with no server, in a seeded offline demo.

```bash
cd mobile
flutter pub get
flutter test
flutter run                                              # offline demo; pick a server later in the app
flutter run --dart-define=API_URL=http://10.0.2.2:3000/api   # Android emulator → API on your machine
flutter build apk --release --dart-define=API_URL=https://api.fitcognix.in/api
```

The server URL can also be set at runtime from the login screen (**Connect a server**) or **Settings**. With `OTP_DEV_ECHO=true` on the server the OTP is filled in for you. Every push to `main` that touches `mobile/` runs `.github/workflows/mobile.yml`, which analyses, tests and uploads the APK as a build artifact (Actions → Mobile APK → Artifacts). Details: [mobile/README.md](mobile/README.md).

### Deploying the web app

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds `web/` (base `/fitcognix6-13/`) and publishes `web/dist` to the `gh-pages` branch with a `404.html` SPA fallback and `.nojekyll`. Pages serves that branch (Settings → Pages → Source: Deploy from a branch → `gh-pages` / root). A pre-built copy is also committed in `docs/`, so Pages can serve from **main / docs** instead. Refresh it with:

```bash
cd web && npm run build -- --base=/fitcognix6-13/ && rm -rf ../docs/assets && cp -r dist/* ../docs/ && cp dist/index.html ../docs/404.html
```

## Repository

```
web/      Vite + React + TypeScript app (Recharts, HashRouter)
server/   NestJS + Prisma + Redis API skeleton
mobile/   Flutter member + trainer app (Android, iOS)
docs/     Architecture, AI providers, and the built site for Pages
assets/   Screenshots
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Roadmap

1. **Phase 1 — Prototype (now).** Member, trainer and admin web app on demo data; AI gateway with failover; safety layer.
2. **Phase 2 — Live studio (in progress).** API connected end to end: OTP login, Razorpay live payments and webhooks, QR check-in at the front desk, WhatsApp renewal reminders. Flutter app for Android and iOS — member flows, trainer desk and offline demo done; CI builds the APK.
3. **Phase 3 — Coaching depth (done).** food photo logging with switchable free vision models, progressive-overload targets (web, mobile, API), progress intelligence — readiness and recovery, consistency, training load, auto difficulty adjustment, muscle balance, goal-aware body trend, AI progress reports with trainer review (`/api/insights`), trainer-approved plan library (`/api/library`), wearable sync (`/api/wearables`, Health Connect / Apple Health / file import).
4. **Phase 4 — Computer vision and live classes (done).** On-device form check for 9 movements with rep tempo, range-of-motion and fault scoring; coaches review saved session summaries on the trainer desk (no video is stored); live video classes for online and hybrid slots (`/api/form-sessions`, `/api/classes/:id/live`).
5. **Phase 5 — Multi-branch scale (done).** Branch manager role scoped to one branch (owner sees all); franchise onboarding with GSTIN checksum and go-live (`/api/franchise/applications`); branch-level P&L with franchise royalty (`/api/branches/:id/pnl`); staff roll call, pay terms, payroll runs and PDF payslips with PF / ESI / Karnataka PT (`/api/staff/*`, `/api/payroll/*`); member transfers that carry unused value between price tiers (`/api/transfers`); analytics warehouse with nightly monthly facts and a cross-branch ranking (`/api/analytics/branches`); web Branches page and admin comparison; mobile branch summary and switcher. Also: coupons at checkout, referral rewards, goodwill extensions, GST invoice and report exports as PDF.
6. **Phase 6 — Community, engagement and trust (done).** Challenge templates with daily check-off and leaderboards, group activities with RSVP and waitlist, consented trainer-approved success stories, share cards (Web Share / WhatsApp), trainer and dietitian messaging with unread counts, member inbox and admin broadcasts by segment and channel with scheduling, body composition (muscle mass, visceral fat), privacy centre (consents, export, deletion), under-18 guardian consent, draft DPDP-aligned Privacy Policy and Terms, dietitian role (`/api/stories`, `/api/events`, `/api/challenges/templates`, `/api/messages`, `/api/notifications/broadcasts`, `/api/privacy`, `/api/dietitian`). The phone app has the same Phase 6 screens (v0.8.0): challenges, activities, stories, messages, inbox, body composition and the privacy centre, on top of `lib/domain/community.dart`.

## Licence

Proprietary. © FitCognix. All rights reserved — see [LICENSE](LICENSE).
