# NILGOON — Swimmer Performance & Monitoring

A privacy-first athlete-monitoring platform for competitive swimmers with private accounts. Every
morning a swimmer answers a short wellness check; NILGOON scores sleep, recovery, fatigue, stress
and wellness against that swimmer's **own** rolling baseline, and turns them into one readiness
number with a plain-language explanation.

Live app: **https://arianbsm.github.io/nilgoon/**

NILGOON requires a private account. Check-ins, sessions and profile details sync to a
Supabase-backed Postgres database and are protected by row-level security. Available in English and
Persian (فارسی, right-to-left with Vazirmatn), with no analytics, ads or third-party trackers
beyond the Google Fonts stylesheet for the Latin interface fonts (Vazirmatn is bundled locally).

---

## Contents

- [What it does](#what-it-does)
- [Coach dashboard](#coach-dashboard)
- [Roles & Owner Control Panel](#roles--owner-control-panel)
- [Scoring methodology](#scoring-methodology)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Languages & RTL](#languages--rtl)
- [Project structure](#project-structure)
- [Data model & storage](#data-model--storage)
- [Privacy](#privacy)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Limitations](#limitations)

---

## What it does

**Morning Check** (floating modal, ~45 seconds)
Sleep and wake time with automatic duration, 1–5 sleep quality and disturbance, 1–10 fatigue,
stress, soreness, mood, motivation and general wellness, plus optional resting HR and HRV
(rMSSD). Inputs are validated (a 30-minute "night" or a 250 bpm resting HR is rejected), any past
day can be edited, and a score summary appears immediately after saving.

**Performance**
Six 0–100 scores — Sleep, Fatigue, Recovery, Stress, Wellness and Overall Readiness — each with an
expandable breakdown showing every component, its weight, its raw source and the formula. Status
is shown as Good / Normal / Moderate / Needs attention.

**Dashboard**
Today's readiness ring, latest inputs, and trend charts for readiness, sleep duration, sleep
quality, resting HR, fatigue/stress and recovery over 7 / 30 / 90 days. Charts draw gaps where no
entry exists — nothing is interpolated across missing days.

**Training load**
Session-RPE logging (`duration × RPE`) with a three-type Training Report: **Pool** (then one of six
swimming categories — Aerobic / Endurance, Threshold, Sprint / Speed, Technique / Skills, Race
Simulation, Recovery), **Gym** (then body areas, optional specific muscles and a training focus), or
**Dryland**. Pool categories live in `training_sessions.workout_category`; Gym classification lives
in structured columns (`body_regions`, `muscle_groups`, `muscle_selections`, `training_focus`,
`secondary_focus`, `exercise_count`, `working_sets`, `exercise_details`). Neither changes the load
formula. Gym credentials: multi-select body areas (Upper Body, Lower Body, Core, Full Body — selecting
all three individual areas becomes Full Body), an optional **Muscle Selection Studio**, one primary
focus plus an optional secondary focus, optional exercise-level details, and no distance field.

**Muscle Selection Studio** (inside the Gym Training Report, no navigation or reload):
“Select Specific Muscles (Optional)” opens a full-panel, dark-navy anatomy studio over the wizard so
the form stays mounted. It ships an original hand-authored SVG body with instant **Front / Back**
views, 20 required group entries and **28 individually selectable regions** (chest, abs, quadriceps,
calves, trapezius, triceps and hamstrings are subdivided); both sides of a paired muscle share one
stable ID, and Forearms/Calves appear in both views. Clicking a region selects it and shows its common
name, anatomical name, location, selection status and **Primary target / Secondary / assisting**
role controls; a summary panel groups selected muscles by role with individual remove, a live count
and **Clear All**. The first new region defaults to primary and later ones to secondary until changed.
The anatomy model, information card and summary stay synchronized, with keyboard-operable SVG
regions, a focus trap, Escape/Back/Cancel draft discard and a sticky mobile footer. Confirm commits
the draft, merges any required body areas into the existing selection (never removing them), derives
the legacy coarse `muscle_groups` for existing analytics/filters/CSV/coach views, and shows a compact
summary in the wizard. English/LTR and Persian/RTL switch live without losing draft selections.
The studio stores stable IDs only; its optional JSON shape is
`muscleSelections: [{ id, role }]`. Old coarse-only Gym rows are upgraded to representative fine
regions when loaded/edited. The new `muscle_selections` Supabase column is added by
[`supabase/muscle_selection_studio.sql`](supabase/muscle_selection_studio.sql). Before that migration,
saves with no specific muscles still work and coach reads fall back gracefully; a save with specific
muscles fails loudly with a migration message instead of silently dropping data.
Daily and weekly load charts, 7-day and 28-day rolling totals, the acute:chronic ratio with a strain
flag, a workout filter across the charts and history table, and a Gym insights block (frequency,
duration, body-area/focus distribution, RPE trend, weekly/monthly activity, exercise history).
Old Pool sessions without a category show as “Pool — Uncategorized”; old Gym sessions without a
classification show as “Gym — Unclassified” and are never assigned invented categories.

**Daily Routine**
A dedicated personal planner tab (immediately before You; notebook-and-pencil icon). Seven empty
activity slots by default — every slot has an editable name, an editable 12h/24h time picker on the
right, independent ✓ done / ✕ not done status, and delete; **Add slot** grows the day without
duplicating anything. Live completion percentage (completed ÷ total × 100; empty slots never count
as completed), daily history with date navigation and a week strip, per-user reusable templates,
“copy previous day”, and a per-account 12h/24h display preference. Routines are stored per user and
per date in Supabase (`routine_days`, `routine_templates`, `routine_prefs`) with owner-only RLS —
one account can never read or write another account’s routine.

**History**
Every entry in a sortable table with per-day readiness, inline edit, per-entry delete and CSV
export. Morning Check-ins can be edited or deleted only within **10 minutes** of submitting — after
that they become permanent records (enforced in the UI and by database RLS).

**Profile**
Name, birth year, specialty (Freestyle / Backstroke / Breaststroke / Butterfly / IM), level,
weekly hours and personal sleep need — the field that drives the sleep target. Also shows the
computed personal baselines, CSV exports, JSON backup/restore and a "delete all records" action.

**Methodology**
The complete formula documentation, in the product, on one page.

---

## Languages & RTL

- **English (default) and فارسی (Persian, RTL)** are switchable live — no reload — from the icon in the top
  bar (every shell), **Settings → Language** on the signed-in account, or the login screen. Native names
  are always shown (`English` / `فارسی`); the full selector sits next to the theme toggle in
  Profile → Preferences, a compact toggle in the Mobile / Coach / Owner shells.
- **Translation system** — `src/lib/i18n/`: `core.ts` (language metadata, direction, `Intl` number/date
  formatting, Jalali calendar conversion, Latin-digit convention, localStorage read/write), `store.ts`
  (reactive language store shared by React and plain modules), `react.tsx` (`useLang`, `useT`, `<T>`,
  `translateNode`), `en.ts` (empty — English source text is the key) and `fa.ts` (~2,000 Persian strings).
  Missing Persian keys fall back to the English text; `npm run test:i18n` guards coverage, placeholders
  and digits.
- **Persian typography** — Vazirmatn variable font (SIL OFL, `src/assets/fonts/`, bundled locally, three
  subset `@font-face`s in `src/i18n.css`), larger line-height and relaxed letter-spacing for Persian
  glyphs. Technical abbreviations (HRV, RHR, RPE, VO2 Max, AU, bpm, CSV, Supabase…) stay Latin with
  Persian descriptions.
- **Dates and numbers** — Persian mode shows the Jalali (Shamsi) calendar with Gregorian weekday/month
  mapping (e.g. `جمعه، 4 دی 1405`), 24-hour clocks and Latin digits throughout; English is unchanged.
- **RTL layout** — `<html lang="fa-IR" dir="rtl" data-lang="fa">` is applied before the first paint
  (inline boot script + `main.tsx`), CSS uses logical properties, charts mirror their geometry, and
  `src/i18n.css` carries the RTL adjustments. English stays LTR and pixel-identical.
- **Persistence** — `user_settings.language` (`en` | `fa`, Supabase) for signed-in accounts, with a
  device cache in `localStorage` under `nilgoon.lang.v1` for guests and the next visit. Apply
  [`supabase/add_language.sql`](supabase/add_language.sql) once in **SQL Editor** to enable account sync
  (until then the app works and the choice is kept on this device).

---

## Roles & Owner Control Panel

One verified **Owner** account holds exclusive authority over roles. Full reference:
[`OWNER_CONTROL.md`](OWNER_CONTROL.md).

- **Owner Control Panel** — a separate workspace at `#/owner/*`, never a public tab: System Overview,
  User Management, Role Management, Coach Management, Admin Management, Audit Logs, Platform Settings.
- **Roles** — Athlete (default), Coach (Owner-assigned only), Admin (read-only console), Owner (fixed by
  a trusted database migration; exactly one; cannot be created or changed through any API).
- **Owner authentication** — identity comes from `private.owner_bootstrap` + the server-side
  `apply_owner_bootstrap()`; never from frontend variables, storage or URLs. A unique index and a
  trigger protect the Owner row.
- **Suspension** — a restrictive RLS policy on every table plus `status = 'active'` checks in all
  helpers and RPCs block suspended accounts immediately, even with a valid JWT.
- **Navigation** — athletes see only swimmer features (the old “Coach” tab is removed; coach sharing
  lives under Profile → Coach connection). Coaches land on the Coach Dashboard, admins get a read-only
  Admin console, the Owner lands in the Owner panel. Unauthorized URLs redirect and the database
  rejects them regardless.

## Coach dashboard

A separate, database-secured workspace for coaches — `#/coach/overview` — built on the same Supabase
project and the same scoring engine. Only accounts the Owner has given the Coach role can open it. Full technical reference: [`COACH_DASHBOARD.md`](COACH_DASHBOARD.md).

- **Accounts & roles** — athlete / coach / admin / owner. Signing up as “Coach” only requests access;
  the Owner approves it, assigns the Coach role directly, or issues a single-use **coach access code**
  (Coach Management → Coach access codes) that the coach redeems from the Awaiting-approval screen or
  Profile → Coach connection. See [`OWNER_CONTROL.md`](OWNER_CONTROL.md).
- **Connections** — single-use, expiring invitation codes. The swimmer sees who is asking and exactly
  what will be shared, then approves or declines. Either side can disconnect; access stops immediately.
- **Overview** — connected / active / today's check-ins / missing / average readiness (with contributor
  count) / needs attention, plus a priority-sorted team grid and a 14-day team readiness chart.
- **Swimmer profile** — readiness ring + personal baseline comparison, full score breakdown with
  formulas, original Morning Check-in values (missing stays “Not recorded”, never 0), 7/30/90/custom
  charts with gaps, sortable history with per-day detail, private notes, CSV and printable report.
- **Attention Required** — six documented, configurable rules evaluated against each swimmer's own
  history; alerts show previous vs latest value, date and swimmer, and can be marked reviewed without
  deleting the record.
- **Analytics** — team trends, sleep / fatigue / stress, completion rate, weekly rollup, aggregate
  group comparison (always with contributor counts).
- **Training groups, notes, invitations, settings, admin approvals** and an audit log.

The coach dashboard reads the real `morning_checks` / `training_sessions` rows; Row Level Security
allows a coach to read only swimmers with an active, swimmer-approved connection, and never to modify
athlete data. Setup is one SQL migration: [`supabase/coach_dashboard.sql`](supabase/coach_dashboard.sql).

---

## Scoring methodology

The full in-product version lives on the **Methodology** page. Summary:

### Normalisation (all items → 0–100, higher is better)

| Item type | Mapping |
|---|---|
| 10 = worst (fatigue, stress, soreness) | `(10 − r) / 9 × 100` |
| 10 = best (mood, motivation, wellness) | `(r − 1) / 9 × 100` |
| 5 = best (sleep quality) | `(r − 1) / 4 × 100` |
| 5 = worst (sleep disturbance) | `(5 − r) / 4 × 100` |

### Individual scores

```
Sleep    = 0.45·duration + 0.35·quality + 0.20·continuity
Fatigue  = (10 − fatigue)/9 × 100  −  min(25, max(0, z)·8)
Stress   = (10 − stress)/9  × 100  −  min(25, max(0, z)·8)
Wellness = 0.30·wellness + 0.20·mood + 0.20·motivation
           + 0.20·inverted soreness + 0.10·inverted fatigue
Recovery = 0.30·sleep + 0.20·fatigue + 0.15·soreness
           + 0.20·RHR-vs-baseline + 0.15·HRV-vs-baseline
           (reduced up to 8 pts after a hard previous day)
Readiness = 0.30·sleep + 0.30·recovery + 0.15·fatigue
            + 0.10·stress + 0.15·wellness
            × clamp(1 − 0.04·(yesterdayLoad/chronicLoad − 1), 0.92, 1)
```

Sleep duration scores 100 inside **93–115% of the swimmer's personal sleep need**, −20 points per
hour short of that band and −12 per hour over it.

### Personal baselines — no fixed population thresholds

RHR and HRV are compared only with the athlete's own history:

```
window   = rolling 28 days, ending the day BEFORE the scored day
minimum  = 5 prior samples, otherwise the metric is excluded
RHR      z = (today − mean) / SD   →  82 − 27·z   (SD floored at 2 bpm)
HRV      z = (today − mean) / SD   →  82 + 24·z above baseline, 82 + 30·z below (SD floored at 1 ms)
```

An average morning scores 82 (Normal). The SD floor stops a very stable history from turning a
2 bpm change into an extreme z-score. A junior, a tapering swimmer and an athlete with naturally
high RHR are all treated fairly because the reference is themselves.

### Missing data is never zero

Each composite checks what share of its intended weight is actually present. Below **60% coverage**
the score is `null` and renders as **"Insufficient data"**; between 60% and 100% it is computed and
internally marked *partial*. Confidence propagates bottom-up — a composite is never more confident
than its weakest input. Charts show gaps, not imputed points.

### Training load

`session load (AU) = duration (min) × session RPE (1–10)` — the Foster session-RPE method.
Daily, 7-day and 28-day totals; acute:chronic = `(7d/7) ÷ (28d/28)`, flagged above ~1.5 or below
~0.8 once five training days of history exist.

Published methods this builds on: Hooper & Mackinnon (1995) wellness questionnaire and Hooper
Index, session-RPE load (Foster et al., 2001), HRV-guided training literature (rMSSD with rolling
baseline), self-report monitoring reviews (Saw et al., 2016) and the acute:chronic workload ratio
literature (Gabbett). **Weights are practitioner-style defaults, not individually validated
coefficients. These are scores — decision aids, not clinical measurements.**

---

## Tech stack

- **React 19 + TypeScript** — typed data model and scoring engine
- **Vite 8** — dev server and production build (~310 kB JS, ~94 kB gzipped)
- **Hand-written SVG charts** — no chart library, no canvas; lines break on missing days
- **Supabase** — Auth + Postgres + Row Level Security (`supabase/schema.sql`, `supabase/coach_dashboard.sql`)
- **localStorage** — legacy `nilgoon.data.v1` store, offered once for explicit import; `nilgoon.lang.v1`
  caches the interface language choice
- **i18n** — custom framework-free English/Persian layer, Vazirmatn bundled locally, Jalali dates
- **Plain CSS** with custom properties — light and dark themes, no UI framework

The build is fully static; Supabase is the only backend.

---

## Getting started

Requires Node.js 20+.

```bash
git clone https://github.com/ARIANBSM/nilgoon.git
cd nilgoon
npm install
npm run dev          # http://localhost:5173
```

### Scripts

```bash
npm run dev          # dev server with HMR
npm run build        # type-check (tsc -b) + production build into dist/
npm run preview      # serve the built dist/ locally
npm run lint         # oxlint
```

### Running the tests

```bash
npm test                              # all six unit suites below (148 tests, cross-platform)
npm run test:unit                     # 28 pure-logic tests (alerts, summaries, aggregates, CSV, routes, nav)
npm run test:training                 # 21 tests: six Pool categories, legacy mapping, filters, unchanged load
npm run test:gym                      # 29 tests: gym categories, body regions, muscle groups, insights
npm run test:routine                  # 19 tests: 7 default slots, progress, statuses, times, templates
npm run test:muscles                  # 23 tests: Muscle Studio catalog, roles, legacy mapping, anatomy, CSV
npm run test:i18n                     # 28 tests: language store, Jalali dates, digits, Persian pack integrity
npm run build                         # type-check + production build
python3 scripts/owner_rls_test.py     # 130 live Owner/role/suspension/audit/coach+admin code checks
python3 scripts/coach_rls_test.py     # 55 live coach-workflow RLS checks
python3 scripts/training_rls_test.py  # 15 live training-category persistence/constraint checks
python3 scripts/routine_rls_test.py   # 35 live Daily Routine persistence/isolation checks
python3 scripts/check_lock_test.py    # 12 live Morning Check 10-minute edit-lock checks
# (live scripts need .env.local + a Supabase Management API token kept outside the repo)
```

The RLS suite creates and removes its own `ng-test-*@example.com` accounts.

### Running the scoring engine standalone

The scoring library is pure TypeScript with no React or DOM imports, so it can be compiled and
tested from Node directly:

```bash
npx tsc --ignoreConfig src/lib/scoring.ts src/lib/utils.ts src/lib/types.ts \
  --outDir /tmp/ngtest --module commonjs --target es2022 --skipLibCheck
node -e "const s=require('/tmp/ngtest/scoring.js'); \
  console.log(s.sleepScore.__name || 'loaded')"
```

Boundary cases worth asserting after any change to the maths: sleep `22:30→06:30 = 480`,
`01:00→08:00 = 420`, and a nonsensical same-evening pair (must error, not return 1430); 4 prior
samples → no baseline, 5 → baseline; RHR at mean / −3 SD / +3 SD → ≈82 / 100 / ≈1; empty database →
every score `null`.

---

## Project structure

```
nilgoon/
├── .github/workflows/deploy.yml    # build + publish to GitHub Pages
├── public/favicon.svg
├── index.html
├── src/
│   ├── main.tsx                    # entry point
│   ├── App.tsx                     # shell: nav, routing, state, modal wiring
│   ├── index.css                   # design system (tokens, components, responsive)
│   ├── muscle-studio.css           # Muscle Selection Studio + wizard picker layer
│   ├── lib/
│   │   ├── types.ts                # domain types: MorningCheck, TrainingSession, scores, muscle selections
│   │   ├── muscles.ts              # stable muscle IDs, roles, legacy mapping, body-area sync helpers
│   │   ├── muscleAnatomy.ts        # original hand-authored front/back SVG path data (mirrorable)
│   │   ├── utils.ts                # dates, sleep maths, statistics, baselines, status bands
│   │   ├── scoring.ts              # THE ENGINE — all formulas, explanations, daily report
│   │   ├── storage.ts              # localStorage load/save/sanitise, CRUD helpers
│   │   └── export.ts               # CSV + JSON export, download helper
│   ├── components/
│   │   ├── ui.tsx                  # Card, ScoreTile, Ring, Bar, StatusPill, Segmented
│   │   ├── charts.tsx              # measured SVG line/bar/sparkline charts
│   │   ├── icons.tsx               # inline icon set + logo
│   │   ├── TrainingReportModal.tsx # Pool/Gym/Dryland wizard + studio launch/compact summary
│   │   ├── MuscleSelectionStudio.tsx # full-panel studio: info, roles, summary, draft/confirm
│   │   ├── MuscleAnatomyModel.tsx  # interactive SVG anatomy (front/back, hover/selection/keyboard)
│   │   └── MorningCheckModal.tsx   # the daily check form, validation, saved summary
│   └── pages/
│       ├── Dashboard.tsx
│       ├── Performance.tsx
│       ├── Training.tsx
│       ├── History.tsx
│       ├── Profile.tsx
│       ├── Methodology.tsx
│       ├── CoachConnect.tsx        # swimmer-side connection manager (#/coach)
│       └── coach/                  # coach dashboard pages (Overview, Swimmers, …)
├── src/lib/coach*.ts               # coach data access, insights, reports, nav
├── src/lib/owner*.ts               # owner RPC client, types, routes
├── src/pages/owner/                # Owner Control Panel pages (#/owner/*)
├── src/pages/AdminConsole.tsx      # read-only admin directory (#/admin)
├── src/coach.css · src/owner.css   # coach + owner design system additions
├── supabase/coach_dashboard.sql    # connections, invitations, notes, alerts, RLS
├── supabase/owner_control.sql      # roles, Owner bootstrap, suspension, audit, settings, RLS
├── supabase/coach_access_codes.sql # Owner-issued single-use coach access codes
├── supabase/admin_access_codes.sql # Owner-issued single-use admin access codes
├── supabase/training_categories.sql # training_sessions.workout_category + constraints
├── supabase/gym_classification.sql  # Gym body areas, muscles, focus, exercise details + constraints
├── supabase/muscle_selection_studio.sql # Gym muscle_selections jsonb + refreshed constraints/index
├── supabase/morning_check_lock.sql # 10-minute edit lock on morning_checks (RLS)
├── supabase/daily_routine.sql      # routine_days, routine_templates, routine_prefs + RLS
├── supabase/add_language.sql       # user_settings.language for account-synced English / Persian
├── src/lib/workoutCategories.ts    # Pool/Gym/Dryland meta, six swimming categories, legacy mapping
├── src/lib/i18n/                   # core.ts · store.ts · react.tsx · en.ts · fa.ts (Persian pack)
├── src/components/LanguageSwitch.tsx · src/i18n.css · src/assets/fonts/ (Vazirmatn + OFL licence)
├── src/lib/routine.ts · routineCloud.ts · src/pages/DailyRoutine.tsx · src/routine.css
├── COACH_DASHBOARD.md              # coach dashboard technical reference
├── OWNER_CONTROL.md                # Owner panel & role model technical reference
├── scripts/coach_unit_test.mjs     # pure logic tests (node)
├── scripts/training_unit_test.mjs  # training category/load tests (node)
├── scripts/routine_unit_test.mjs   # Daily Routine model tests (node)
├── scripts/muscle_studio_unit_test.mjs # Muscle Studio catalog/roles/anatomy/legacy/CSV tests (node)
├── scripts/i18n_unit_test.mjs      # language store, Jalali dates, Persian pack integrity (node)
├── scripts/owner_rls_test.py       # live Owner/role/security checks
├── scripts/coach_rls_test.py       # live coach-workflow RLS checks
├── scripts/training_rls_test.py    # live training category persistence checks
├── scripts/routine_rls_test.py     # live Daily Routine persistence/isolation checks
├── scripts/check_lock_test.py      # live 10-minute Morning Check edit-lock checks
├── vite.config.ts                  # base: './' → works on project pages and custom domains
├── tsconfig*.json
└── package.json
```

Layering is deliberate: `lib/` has no React, `components/` has no page-specific logic, `pages/`
compose them. Every score is computed once in `lib/scoring.ts` and rendered as data — no page
recomputes a formula.

---

## Data model & storage

One morning check per day, keyed by ISO date (`YYYY-MM-DD`):

```ts
MorningCheck {
  id, date, sleepTime, wakeTime, sleepDurationMin,   // duration derived from the two times
  sleepQuality 1-5, sleepDisturbance 1-5,
  rhr: number | null, hrv: number | null,            // null = not measured, never 0
  fatigue, stress, soreness, mood, motivation, wellness,  // 1-10
  notes?, createdAt, updatedAt
}

TrainingSession {
  id, date, type, durationMin, rpe 1-10, distanceM | null, notes?,
  workoutCategory?,                    // Pool only — one of six swimming categories
  bodyRegions?, muscleGroups?,         // Gym only — controlled enumerations (muscleGroups derived from fine IDs)
  muscleSelections?: { id: MuscleRegionId; role: 'primary' | 'secondary' }[], // Gym only — optional stable IDs
  trainingFocus?, secondaryFocus?,     // Gym only — explosive_power | strength | hypertrophy |
                                       //   muscular_endurance | circuit_conditioning | general_standard
  exerciseCount?, workingSets?, exerciseDetails?: GymExercise[]
}
Profile         { fullName, birthYear, stroke, level, weeklyHours, sleepNeedHours, club }
```

The whole store is versioned (`schema: 1`) and sanitised on load — malformed or partially written
data is repaired rather than crashing the app. Pure state-update helpers live in `src/lib/storage.ts`
(shared by the UI and the unit tests); Supabase persistence lives in `src/lib/cloud.ts`.
`localStorage` keeps only the legacy pre-account records (offered once for import), the painted
theme and the interface language cache (`nilgoon.lang.v1`); the chosen language of a signed-in
account lives in `user_settings.language`.

---

## Privacy

- NILGOON requires an account. Morning checks, sessions, profile details and display preferences are stored in your private Supabase database and protected by row-level security, so only your signed-in account can read or change them.
- No analytics, ads or third-party trackers. The Latin interface fonts load from the Google Fonts stylesheet (the only external runtime asset); the Persian font Vazirmatn is bundled with the app.
- A Morning Check can be edited or deleted within 10 minutes of submitting. **Delete all stored records** in Profile clears every check-in and session through the `wipe_own_records()` function, and **Delete account** removes the auth user and all records.
- CSV exports (checks, sessions), a full JSON backup and restore are user-initiated. Restoring a backup adds records missing from your account and keeps existing check-ins for dates already saved.
- The legacy `nilgoon.data.v1` `localStorage` key holds pre-account records offered once for import, plus the last painted theme. Nothing from it is uploaded unless you approve the import.
- Interface language: a signed-in account keeps its choice in `user_settings.language` (visible only to that account through RLS); before sign-in or for guests, `nilgoon.lang.v1` in `localStorage` remembers the device language so the app opens in it.
- No API keys, tokens or personal athlete data are committed to this repository. `.gitignore` excludes `.env*`, key material and build output.

---

## Accounts & authentication

NILGOON requires a Supabase-backed account. See [`AUTH_SETUP.md`](AUTH_SETUP.md) for the SQL schema, RLS policies, environment variables and deployment steps. Coach + Owner features need two additional migrations — [`supabase/coach_dashboard.sql`](supabase/coach_dashboard.sql) and [`supabase/owner_control.sql`](supabase/owner_control.sql) — plus the one-time Owner bootstrap (see [`OWNER_CONTROL.md`](OWNER_CONTROL.md) §2). Gym classification needs [`supabase/gym_classification.sql`](supabase/gym_classification.sql) (idempotent, applied after `schema.sql` and `training_categories.sql`), and the Muscle Selection Studio column needs [`supabase/muscle_selection_studio.sql`](supabase/muscle_selection_studio.sql) (idempotent, applied after `gym_classification.sql`; until then saves with no specific muscles still work, while a non-empty specific-muscle save fails with a migration message instead of losing data). Language preference sync needs [`supabase/add_language.sql`](supabase/add_language.sql) (idempotent; the app works without it, keeping the choice on the device). Until `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set at build time, the app shows a clearly-labelled setup screen instead of a fake login.

## Deployment

GitHub Pages serves the site from the **`gh-pages`** branch: `main` holds the source, and a build
of `dist/` (with `.nojekyll`, `index.html`, `404.html` and `assets/`) is published to `gh-pages`
after each change. There is no GitHub Actions build workflow in this repository, so the build env
variables must be present locally when you build.

**Manual deploy** (also valid for Netlify, Vercel, Cloudflare Pages or any static host):

```bash
npm ci
VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run build   # → dist/
```

Publish the contents of `dist/` to `gh-pages` (or upload them to any static host). `vite.config.ts`
sets `base: './'`, so the build works from a project subpath (`user.github.io/nilgoon/`) or a
custom domain without changes. Routing is hash-based (`#/performance`), so no server-side rewrite
rules are needed; the published `gh-pages` branch also ships `index.html` as `404.html` for
direct-link safety.

---

## Roadmap

Architected for, not yet built:

- **Backend & accounts** — shipped via Supabase Auth + Postgres + RLS.
- **Coach dashboard** — shipped: see [`COACH_DASHBOARD.md`](COACH_DASHBOARD.md).
- **Wearable import** — HRV/RHR auto-fill from Apple Health / Garmin / Oura exports.
- **Baseline personalisation** — per-athlete weight fitting once enough history exists.
- **Competition block tracking** — taper/shape modelling on top of the existing load series.

---

## Limitations

- Weights are documented defaults from monitoring practice, not coefficients validated on this
  athlete. Treat scores as relative indicators.
- HRV is only meaningful with consistent measurement conditions (same device, same time, similar
  posture). It is optional everywhere and excluded when absent.
- Readiness does not predict performance or injury for an individual.
- Data is per-account in Supabase; the legacy local store is only offered for manual import.
- No clinical thresholds are applied. Persistent poor scores warrant a conversation with a coach or
  doctor, not a change in training made by an app.

---

Built for swimmers. Inspired by the monitoring concepts behind WHOOP, Oura, TrainingPeaks,
AthleteMonitoring and Firstbeat Sports — with an independent NILGOON identity and no shared
branding or interface.
