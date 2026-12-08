# Changelog

## 0.8.0 — Phase 6 on the phone (2026-12-09)

Repository moved to **fitcognix6-13**; the demo now lives at https://devcog25777.github.io/fitcognix6-13/ (Vite base `/fitcognix6-13/` in `web/vite.config.ts`, `.github/workflows/deploy.yml` and the prebuilt `docs/`).

**Mobile (Flutter)** — the Phase 6 screens, mirroring the web and built on `lib/domain/community.dart`; en / hi / kn; the offline demo works with no server and live mode talks to the Phase 6 API.
- **Community → Challenges**: all eight ready-made 7 / 30 / 90-day templates, join, one check-off a day with a progress grid, "days behind" nudge, per-challenge branch leaderboard; finishing a challenge lands in the inbox.
- **Community → Activities**: run club, lake yoga, Kalghatgi trek, Dharwad ride, potluck — date, place with map link, host, level, places left, RSVP, waitlist with position and automatic promotion when someone leaves.
- **Community → Stories**: share a result and quote with explicit consent (photos a separate opt-in that can be withdrawn; withdrawing photo consent in the privacy centre takes them down), pending until a trainer approves; staff approve or send back; cheers.
- **Messages**: member ↔ trainer / dietitian threads, unread counts on both sides (badge on the More tab), "Seen" receipts, red-flag marker on member messages for staff, a not-for-emergencies note.
- **Notifications**: bell with unread badge on Today, inbox with mark-read and mark-all-read; taps open the linked screen.
- **Body composition**: muscle mass and visceral fat on a check-in (validated: muscle below body weight, visceral 1–59), KPIs with change since first scan and the healthy-range band; seeded monthly scans in the demo.
- **Privacy centre** (More → Privacy centre): dated consents for health data, photos, AI processing and marketing; download my data; delete my account with a typed DELETE. Onboarding asks under-18s for a guardian's name, phone and consent. Withdrawing AI consent pauses the coach, plan drafts, weekly review and food-photo logging; under-18s never get AI diet drafts.
- Fixes: `pubspec.lock` now lists `url_launcher`; tags ellipsize instead of overflowing on narrow screens.
- Tests: `flutter test` 82 (16 new in `test/phase6_screens_test.dart`, and the every-screen sweep now covers messages, a thread, the inbox and the privacy centre).

**Not verified yet**: on-device runs (Android / iOS), release signing (the APK is signed with the debug key), iOS build.

## 0.7.0 — Phase 6: community, engagement and trust (2026-12-09)

**Community**
- Ready-made 7 / 30 / 90-day challenge templates (8), join, one check-off a day with a progress grid, "days behind" nudge, per-challenge branch leaderboard; completion lands in the inbox.
- Group activities (run club and yoga at Unkal Lake, Kalghatgi trek, Dharwad ride, member potluck): date, place with map link, host, level, RSVP with capacity, waitlist with automatic promotion, .ics download; staff add activities.
- Success stories: member submits result + quote with explicit consent (photos optional, separate; withdrawing photo consent takes them down); trainer approves or sends back on the Trainer desk; cheers.
- Share cards drawn on a canvas (1080 × 1080) for challenges, leaderboard rank, progress and activities: Web Share with the image where supported, WhatsApp link and PNG download otherwise.

**Messaging** — one thread per member–trainer / member–dietitian pair, unread counts on both sides (nav badge, bell for staff), "Seen" receipts, safety red flags on member messages for staff. Nothing like it existed before (the coach chat is AI-only), so this is new rather than an extension.

**Notification centre** — member bell with unread badge, popover and full inbox; admin Notifications page: compose with templates, segments (all, branch, expiring in 7 days, inactive 14+ days, class bookers) with live counts, channel picker (push via FCM, WhatsApp, in-app), promotional flag (marketing consent only), schedule for later, history with delivered per channel and opens, cancel scheduled. Demo delivery is simulated; the API sends through the existing notifications module.

**Body composition** — optional muscle mass (kg) and visceral fat level per measurement, KPIs with change since first scan and a healthy-range band, chart with only the scans that exist.

**Privacy and trust** — Settings → Privacy centre: consents for health data, photos, AI processing and marketing (each dated), download my data (JSON incl. photos), delete my account (typed confirmation). Onboarding asks under-18s for a guardian's name, phone and consent and blocks AI diet drafts for them (pending AI diet plans stay hidden until a trainer approves). AI coach, plan drafts, weekly review and photo logging stop when AI consent is withdrawn. Draft Privacy Policy (`#/privacy`) and Terms (`#/terms`) in plain language, aligned with the DPDP Act 2023, clearly marked for legal review.

**Dietitian role** — new role in the switcher: Dietitian desk with assigned members' 7-day kcal / protein against targets, day-by-day food log, a plan writer (≥ 1,200 kcal, no medicines or dosages) and member messages. Members see the active plan as "Dietitian plan" under Nutrition → Weekly plan.

**API** — migration `20261210090000_phase6_community_trust`; modules `messaging`, `privacy`, `dietitian`, broadcasts (`notifications/broadcasts`, 5-minute scheduled dispatcher that claims each row once), community engagement (templates, per-challenge leaderboard, stories, events with serializable RSVP); in-app channel, unread count and read-all on `/api/notifications`; `AI_PROCESSING` and `MARKETING` consents; muscle mass / visceral fat on `/api/progress`; AI routes refuse when AI consent is withdrawn and never draft diet plans for under-18s; account erasure keeps GST invoices only. Seed adds a dietitian (+919845000040), activities, a story, a thread and broadcast history.

**Mobile** — `lib/domain/community.dart` mirrors the rules (RSVP, unread, segments, check-off, minors, diet-plan safety, stories) with `test/community_test.dart`. Phase 6 screens on the phone are not built yet.

**Polish** — 360 px: page-header tabs scroll instead of overflowing; trainer review buttons wrap.

**Tests** — web `npm test` adds 34 Phase 6 checks; server 117 tests (22 new: engine parity with the web, messaging access and unread counters, broadcast scope / scheduling / marketing consent, dietitian scoping and plan safety, account deletion, AI consent and minors, stories, RSVP and waitlist, body-composition validation).

## 0.6.0 — Phase 5: multi-branch scale (2026-12-09)

Repository renamed to **fitcognix5-16** (now **fitcognix6-13**); the demo now lives at https://devcog25777.github.io/fitcognix6-13/ (Vite base `/fitcognix6-13/` in `web/vite.config.ts`, `.github/workflows/deploy.yml` and the prebuilt `docs/`).

**Multi-branch**
- New **branch manager** role (`MANAGER` on the API, "Manager" in the web and phone demos). The owner sees every branch; a manager sees only their own, and the API refuses (403) a request for any other branch.
- **Franchise onboarding**: eight-step checklist with GSTIN checksum validation; go-live creates the branch (`/api/franchise/applications`, owner only).
- **Branch P&L**: collections, GST, payroll, operating costs, franchise royalty, EBITDA and margin per branch and consolidated (`GET /api/branches/:id/pnl`; web P&L tab with CSV / Excel / PDF).
- **Staff payroll and attendance**: roll call and self clock-in, pay terms, payroll runs (draft → approved → paid) with loss of pay, PT commission, PF, ESI and Karnataka professional tax; payroll registers as CSV / XLSX / PDF and PDF payslips.
- **Member transfers**: value-preserving quotes between price tiers, request → destination approves; the member, membership and login move in one transaction (`/api/transfers`). Members can request a move from the web Membership page.
- **Analytics warehouse**: `BranchMonthlyFact` rebuilt nightly (02:30 IST) or on demand, cross-branch ranking (`GET /api/analytics/branches`) and export. The web admin dashboard shows a cross-branch comparison for the owner.
- Migration `20261209090000_phase5_multi_branch`; seed adds three branch managers, pay terms, last month's staff attendance, expenses, a franchise application and a pending transfer.
- Mobile: Branches screen (owner switcher across branches and the network total; manager pinned to their branch), `lib/domain/branch_ops.dart` mirror with tests, en / hi / kn strings.

**Gaps closed**
- Discount coupons at web checkout (with admin management) and on the invoice; referral code, invites and reward days on the web Membership page.
- Goodwill / medical extension (+7 days) from the admin renewals list.
- GST invoice as PDF: `GET /api/payments/:id/invoice.pdf` (dependency-free PDF writer, `server/src/common/pdf.ts`) and a clean print-to-PDF invoice on the web.
- PDF added to report exports (`/api/reports/export/:kind?format=pdf`) and a one-page owner report on the web admin dashboard.

**Other**
- Web demo roster grown to 860 members across three branches so branch economics are realistic; trainer desk lists the 60 most recent of a trainer's members.
- Negative amounts now render as −₹… instead of ₹-….
- Tests: web `npm test` (form engine + 28 branch-ops checks); server 95 tests (21 new: engine parity with the web, PDF writer, role scoping over HTTP).
