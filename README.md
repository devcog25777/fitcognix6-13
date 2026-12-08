# FitCognix

Training, nutrition and coaching for FitCognix studios in Hubballi–Dharwad. One app for members, trainers and the front office — in English, हिन्दी and ಕನ್ನಡ.

**Live demo:** https://devcog25777.github.io/fitcognix/

The demo runs entirely in your browser with a seeded member (Rahul, ten weeks into a fat-loss block at the Vidyanagar branch). Switch between **Member**, **Trainer** and **Admin** in the top bar. Nothing you enter leaves the device except messages to the AI coach.

![Member dashboard](assets/screenshots/dashboard.png)

## What's in it

**For members**
- Today: the day's session, calorie and protein rings, water, streak, next class
- Training programmes for every level and goal, a 43-exercise library with cues, a set-by-set logger with rest timer and PRs
- A 134-item Indian food database — idli to ragi mudde, jolada rotti to chicken sukka — with veg / egg / non-veg / vegan filters, a 7-day plan and grocery list
- Body transformation: weight, BMI, US Navy body fat, girth measurements, private before/after photos
- Class timetable with booking, cancellation and waitlist; membership card with QR check-in; renewals with a GST invoice
- Challenges, leaderboard and badges
- AI coach with voice, workout and diet plan drafts, and a weekly review of your own logs
- Camera form check (preview): squat and push-up rep counting on the device

**For trainers** — assigned members, assign programmes and targets, approve or send back AI-written plans, see safety-flagged questions, log sessions.

**For the owner** — members, renewals, dues, revenue vs expenses, check-ins and peak hours, class occupancy, trainer performance, retention, inactive members, CSV / Excel export, branch filter.

| | |
| --- | --- |
| ![Nutrition](assets/screenshots/nutrition.png) | ![Progress](assets/screenshots/progress.png) |
| ![Admin](assets/screenshots/admin.png) | ![Coach in Kannada](assets/screenshots/coach-kannada.png) |

![Mobile](assets/screenshots/mobile.png)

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

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds `web/` (base `/fitcognix/`) and publishes `web/dist` to the `gh-pages` branch with a `404.html` SPA fallback and `.nojekyll`. Pages serves that branch (Settings → Pages → Source: Deploy from a branch → `gh-pages` / root). A pre-built copy is also committed in `docs/`, so Pages can serve from **main / docs** instead. Refresh it with:

```bash
cd web && npm run build && rm -rf ../docs/assets && cp -r dist/* ../docs/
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
3. **Phase 3 — Coaching depth.** Trainer-approved plan library, progressive overload suggestions, food photo logging in production, wearable sync (Google Fit, Apple Health).
4. **Phase 4 — Computer vision.** On-device form check for more lifts, rep tempo and range-of-motion scoring, coach review of recorded sets.
5. **Phase 5 — Multi-branch scale.** Franchise onboarding, branch-level P&L, staff payroll and attendance, member transfers between branches, analytics warehouse.

## Licence

Proprietary. © FitCognix. All rights reserved — see [LICENSE](LICENSE).
