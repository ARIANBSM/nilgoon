# NILGOON — Coach Dashboard

> **Role-model update:** role administration (including approving coaches and assigning
> Athlete/Coach/Admin roles) is now exclusive to the verified **Owner Control Panel** — see
> [`OWNER_CONTROL.md`](OWNER_CONTROL.md). Coach accounts no longer have an Admin/approval page, and
> Admin accounts are read-only. Where this document mentions “admin” administration, the Owner
> panel (`#/owner/*`) is the current mechanism.

A real, database-backed coach workspace on top of the existing NILGOON swimmer app. Coaches see only
swimmers who have explicitly approved a connection, and they see the **actual** Morning Check-ins and
the **actual** NILGOON Readiness Scores — the same rows and the same scoring engine the swimmer uses.
Nothing is simulated, and there is no separate demo dataset.

---

## 1. What was built

| Area | What it does |
|---|---|
| Roles | `athlete`, `coach`, `admin`, `owner` in `user_roles`. Signing up as “Coach” only *requests* coach access (`coach_status = pending`); only the verified Owner can approve it or assign roles (see [`OWNER_CONTROL.md`](OWNER_CONTROL.md)). The role can never be set by the user themselves. |
| Connections | Single-use, expiring invitation codes. The swimmer looks up the code, sees **who** is asking and **what** would be shared, then explicitly approves or declines. Either side can revoke; access ends on the next request. |
| Overview | Six team stats (connected, active today, check-ins today, missing, average readiness with contributor count, needs attention), a priority-sorted card grid with status colour (green/yellow/red/gray), and a 14-day team readiness chart. |
| My Swimmers | Search, status/group/date/score filters, sortable columns, CSV export of the filtered set. |
| Swimmer profile | Readiness ring, personal 28-day baseline comparison, transitive score breakdown (components, weights, sources, formulas), original Morning Check-in values with explicit “Not recorded” vs. a real value, Gym Training Report history (body areas, muscle groups, primary/secondary focus, duration, RPE, load, exercise details, notes; filterable by body area and training focus, read-only), 7/30/90/custom history charts, sortable history table with a per-day detail modal, private notes, CSV + printable report. |
| Attention Required | Six documented, configurable monitoring rules evaluated per swimmer against their own history. Each alert shows metric, previous comparison value, latest value, detection date and swimmer; “mark reviewed” is append-only (history is kept). |
| Analytics | Team readiness trend, average sleep quality / duration, fatigue, stress, daily completion rate, weekly rollup and aggregate group comparison. Every average shows its contributor count. |
| Training Groups | Create / rename / delete groups, assign or remove connected swimmers, per-group aggregate statistics. Group membership is not visible to other athletes. |
| Notes | Private per-swimmer notes (title, body, created, updated). Readable only by their author; the Owner can read for support. Athletes never see them. |
| Settings | Alert thresholds with documentation, account/role info, privacy notes, personal audit trail. |
| Owner Control Panel | Separate `#/owner/*` workspace: user/role/coach/admin management, audit logs, platform settings — see [`OWNER_CONTROL.md`](OWNER_CONTROL.md). |
| Exports | CSV (swimmer check-ins with selectable metrics, team roster, team daily aggregates) and printable HTML reports. Every export records the period and coverage. |

### UX research inputs

Practical patterns taken from TritonWear (team hub: weekly recovery snapshot, per-athlete cards, colour
coded status), Phlex (readiness + training-load framing on the coach dashboard), Lumin Sports
(clickable overview metrics → trends, personalised colour flags, permissions per role), AthleteMonitoring
(z-score baseline alerts, configurable alert thresholds, reviewed-alert workflow), TrainingPeaks
(compliance/consistency + calendar-style history) and TeamBuildr (sortable roster tables, CSV export).
No branding, copy or visual assets were copied — the interface keeps NILGOON's own navy/blue identity.

---

## 2. Architecture

```
React 19 + Vite static SPA (GitHub Pages)
   │  @supabase/supabase-js (public anon key only)
   ├── Supabase Auth (email + password, verification, reset)
   └── Supabase Postgres + Row Level Security
         profiles · morning_checks · training_sessions · user_settings   (existing)
         user_roles · coach_groups · coach_athletes · coach_invitations
         coach_notes · coach_settings · alert_reviews · audit_log       (new)
         coach_roster_profiles (restricted view)
```

- **No service-role key exists client-side.** The browser uses the same public anon key as before.
- **Authorisation is enforced by the database.** Hiding pages is a UX convenience only; every table
  has RLS and every privileged write is a `SECURITY DEFINER` RPC with its own checks.
- **The readiness engine is untouched.** `src/lib/scoring.ts` was not modified. Coach views call
  `buildDailyReport()` per check-in date, exactly like the swimmer app.
- **Existing swimmer functionality is untouched** apart from two additive changes: a “Coach” nav
  entry (connection page) and an account-type choice at signup.

### New frontend files

```
src/lib/roles.ts             role lookup, role requests, admin RPCs, audit reads
src/lib/coachCloud.ts        all coach queries + RPC wrappers + pagination
src/lib/coachInsights.ts     pure: summaries, alert rules, aggregates, series
src/lib/coachReports.ts      CSV builders, printable report helper
src/lib/coachTypes.ts        dataset / action contracts
src/lib/coachNav.ts          coach routes (#/coach/...)
src/components/coach/CoachShell.tsx   sidebar + mobile drawer shell
src/components/coach/bits.tsx         avatar, stat card, range picker, modal, …
src/pages/coach/CoachApp.tsx          data loading, mutations, page switch
src/pages/coach/Overview.tsx  Swimmers.tsx  SwimmerDetail.tsx
src/pages/coach/Attention.tsx Analytics.tsx Groups.tsx
src/pages/coach/Invitations.tsx Notes.tsx Settings.tsx Admin.tsx
src/pages/CoachConnect.tsx    swimmer-side connection manager
src/coach.css                 coach design system additions
```

Routes: `#/coach/overview`, `/coach/swimmers`, `/coach/swimmers/<athleteId>`, `/coach/attention`,
`/coach/analytics`, `/coach/groups`, `/coach/invitations`, `/coach/notes`, `/coach/settings`.
Coach accounts are administered by the Owner at `#/owner/*`. The swimmer-side connection page is
`#/connect` (optional `?invite=CODE`), reached from Profile — not a public tab.

---

## 3. Database migration

Files: [`supabase/coach_dashboard.sql`](supabase/coach_dashboard.sql) and (for Owner control +
coach access codes) [`supabase/owner_control.sql`](supabase/owner_control.sql),
[`supabase/coach_access_codes.sql`](supabase/coach_access_codes.sql) — all idempotent; run after
`supabase/schema.sql`. Apply in Supabase → SQL Editor, or with the helper
`python3 scripts/supabase_sql.py supabase/coach_dashboard.sql` using a Management API token kept
outside the repo.

### Tables

| Table | Purpose | Client access |
|---|---|---|
| `user_roles` | `role`, `coach_status`, `requested_at`, `approved_at/by` | select own (admins: all). Writes only via RPCs. |
| `coach_groups` | coach-owned training groups (unique name per coach) | coach CRUD on own rows; swimmers can read only the group they belong to. |
| `coach_athletes` | connection (`coach_id`, `athlete_id`, `group_id`, `status`, timestamps). Partial unique index on active pairs. | select: coach (own + approved), athlete (own), admin. **No insert/update/delete policies** — changes only via RPCs. |
| `coach_invitations` | single-use codes with `expires_at`, `used_at/by`, `declined_at`, `revoked_at` | coach (own + approved); athletes never read the table directly. |
| `coach_notes` | private notes per swimmer | coach own (+ active connection for writes); admin select. |
| `coach_settings` | per-coach alert thresholds (JSONB) | coach own. |
| `alert_reviews` | append-only “reviewed” records keyed `(coach_id, alert_key)` | insert/select own; **no delete/update policies**. |
| `audit_log` | actor, action, target, detail JSON | insert own actor only; select own or admin. |
| `coach_roster_profiles` (view) | name, birth year, stroke, level, club, hours, sleep need — **no email** | security-definer view filtered by `coach_has_access`/self/admin/active connection; anon revoked. |

### Helper functions (all `SECURITY DEFINER`, `search_path = public`)

`my_role()`, `is_admin()`, `is_approved_coach()`, `coach_has_access(athlete)`, `is_my_group(group)`.

### Read policies added to athlete tables

- `morning_checks` / `training_sessions`: existing own-user policies **plus**
  `coach_has_access(user_id) or is_admin()` for `SELECT` only. There is no coach write policy.
- `profiles`: own-user policies **plus** admin select. Coaches never read `profiles` directly (emails
  stay private); they use `coach_roster_profiles`.

### RPCs

| RPC | Who | What it enforces |
|---|---|---|
| `request_coach_role()` | signed-in user | sets role = coach, status = pending (never approved) |
| `redeem_coach_access_code(code)` | signed-in user | redeems an Owner-issued single-use code → role = coach, approved; audited (`supabase/coach_access_codes.sql`) |
| `owner_set_user_role(user, role)` | Owner only | athlete / coach / admin assignment, approve pending coach, audit row |
| `owner_set_account_status(user, status)` | Owner only | suspend / restore, audit row |
| `lookup_invitation(code)` | signed-in user | returns coach name, club, expiry, status — no other data |
| `accept_invitation(code)` | signed-in user | row-locked; rejects used/declined/revoked/expired/own/unapproved-coach; inserts connection; burns code; audit |
| `decline_invitation(code)` | signed-in user | marks declined |
| `revoke_connection(id)` | connection coach, connection athlete, admin | sets status = revoked; audit |
| `set_athlete_group(connection, group)` | approved coach owning the connection | verifies group ownership |
| `log_audit(action, …)` | signed-in user | writes row with the caller’s identity |

Invitation codes are generated client-side from a 32-character unambiguous alphabet
(format `XXXXX-XXXXX`) and stored with a UNIQUE constraint; lookups normalise case/whitespace.

### Signup trigger change

`handle_new_user()` now also inserts a `user_roles` row: `athlete/none` by default, or
`coach/pending` when `raw_user_meta_data.requested_role = 'coach'`. Existing users were backfilled as
`athlete/none`.

---

## 4. Owner bootstrap

Role administration and the Owner account are managed through the Owner Control Panel and its
trusted server-side bootstrap — see [`OWNER_CONTROL.md`](OWNER_CONTROL.md) §2. The former
coach-workspace “Admin & Approvals” page and its `admin_set_*` RPCs were removed.

---

## 5. Monitoring rules (Attention Required)

Configurable per coach in Settings and stored in `coach_settings.alert_config`. Defaults:

| Rule | Default trigger | Severity |
|---|---|---|
| `readiness_drop` | latest Readiness ≥ **8** points below the athlete's own 28-day baseline mean | red when drop ≥ 2× threshold or score < 45 |
| `low_readiness` | latest Readiness < 45/100 | red |
| `sleep_quality_low` | last 3 check-ins' mean sleep quality ≥ **1.0** below the prior 28-day mean (min. 5 earlier check-ins) **or** 2 of the last 3 nights rated 1–2 | red if drop ≥ 1.0 twice or 2 poor nights |
| `fatigue_rising` | last 3 check-ins' mean fatigue ≥ **1.5** above the prior 28-day mean (min. 5 earlier) **or** latest ≥ 8/10 | red if rise ≥ 2× or latest ≥ 8 |
| `stress_rising` | same construction for stress | same |
| `missing_checkin` | last check-in is **1** day old or older (or never) | red at ≥ 2× missing days |

“Prior 28-day mean” uses check-ins strictly before the last three, inside 28 days of the latest
check-in, requiring at least 5 samples. Alert keys are `rule:athleteId:detectedDate`; marking reviewed
upserts `alert_reviews` and the row is never deleted.

The dashboard status colour is derived from the same data:
`none` (gray) when there is no check-in today; otherwise red if any red alert or readiness < 45,
yellow if any amber alert, readiness < 65 or a drop ≤ −5 vs baseline, else green.

Alerts are monitoring prompts from self-reported check-ins. They are **not** medical diagnoses,
injury-risk predictions or a statement that an athlete is safe to train.

---

## 6. Aggregation rules (Analytics / overview)

- A day's team average uses only swimmers who submitted that day; missing submissions are excluded
  and reported through contributor counts (never counted as zero).
- Readiness averages use only non-null scores (insufficient-data days are excluded).
- Completion = submitted swimmer-days ÷ (connected swimmers × days in range).
- Weekly buckets are consecutive 7-day windows starting at the range start.
- Group comparison uses aggregate values only.

---

## 7. Tests

| Suite | Command | Result |
|---|---|---|
| Pure logic unit tests (alert rules, summaries, gaps, aggregates, CSV, routes, nav) | `node scripts/coach_unit_test.mjs` | 28 passed, 0 failed |
| Owner/role/suspension/audit/security tests (live) | `python3 scripts/owner_rls_test.py` | 88 passed, 0 failed |
| Coach workflow authorisation tests (live) | `python3 scripts/coach_rls_test.py` | 55 passed, 0 failed |
| Type check + production build | `npm run build` (`tsc -b && vite build`) | clean |
| Lint | `npm run lint` | warnings only (style rules) |
| Browser walkthrough (Playwright/Chromium against the production build) | manual script | verified: coach login, swimmer invite + accept, real check-ins visible, 0-data swimmer, alerts, mark reviewed, group assign, note create/edit, settings save, CSV download, print report, admin approval, pending-coach gate, mobile layouts, light/dark, athlete app regression |

The RLS suite proves independently of the frontend: pending/unapproved coaches read nothing; a coach
reads only connected swimmers; a coach cannot update or delete check-ins; another coach cannot read
connections, invitations, notes, or data; a swimmer cannot read another swimmer's rows, roles or
notes; expired and reused invitations are rejected; revocation removes access immediately; athletes
can self-disconnect; `alert_reviews` cannot be deleted; admin RPCs reject non-admins; anon has no
access.

Test scripts create `ng-test-*@example.com` accounts and delete them at the end. `scripts/seed_demo.py`
seeds a demo scenario into the live project for UI checks — do not run it against production data
you intend to keep; delete `ng-demo-%@example.com` afterwards.

---

## 8. Configuration

Required at build time (public, safe to expose):

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
```

No server secret, service-role key, or SMTP credential is used by the app. Database changes require
the project owner’s Supabase access once (SQL Editor or Management API).

---

## 9. Deployment

Same as before:

```bash
npm ci
npm run build
# publish dist/ to the gh-pages branch (Pages → gh-pages / root)
```

`vite.config.ts` keeps `base: './'` and hash routing, so no server rewrites are needed.

---

## 10. Limitations & notes

- **Email choice.** Coach verification is an Owner approval step; there is no automated identity
  check. Verify coaches through your own process (club affiliation etc.) before approving.
- **Data fetched on load.** The coach dashboard loads all check-ins/sessions for connected swimmers
  (paginated, 1000 rows per request). Fine for club-sized squads (tens of swimmers / years of data).
  Very large programmes would need date-bounded queries or server-side aggregates.
- **Readiness is computed client-side** using the existing engine; very large history × many
  swimmers increases compute time in the browser (charts compute only on days with check-ins).
- **Viewing history includes all records on file** for a connected swimmer, not only records created
  after connecting. The swimmer is told this in the approval screen.
- **No realtime push.** New check-ins appear on refresh / next load. Alerts are recomputed on load.
- **Coach notes** are visible to platform administrators for support; athletes never see them.
  Notes are free text and may include sensitive information — handle accordingly.
- **Printing** uses a hidden iframe and the browser print dialog; layout depends on the browser's
  print engine.
- **Underage swimmers.** For athletes under 18, obtain appropriate guardian consent before
  connecting; the product provides athlete approval and revocation but does not verify age or
  consent itself.
- **No clinical claims.** Readiness scores and alerts are relative monitoring indicators, not
  medical devices or diagnoses.
