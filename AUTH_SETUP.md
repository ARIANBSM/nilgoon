# NILGOON — Account & Authentication Setup

NILGOON now uses **Supabase Auth** (official `@supabase/supabase-js` SDK) for real accounts, email verification, password reset and private per-user cloud storage. The app is still a static site on GitHub Pages — Supabase is the backend.

> Until the two public environment values below are added and the site is rebuilt, the app shows a clearly-labelled **“Setup required”** screen instead of a fake login. Nothing pretends to work.

## 1. Create the Supabase project

1. Sign up / log in at <https://supabase.com> and create a free project.
2. Open **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon public** key → `VITE_SUPABASE_ANON_KEY`

> Only the **anon public** key goes into the frontend. Never copy the `service_role` key into this repository, `.env`, or any `VITE_*` variable — it bypasses Row Level Security.

## 2. Create tables, RLS policies and the signup trigger

In **SQL Editor → New query**, paste and run the contents of [`supabase/schema.sql`](supabase/schema.sql). It creates:

- `profiles` — one row per user (id = `auth.users.id`), auto-created on signup by a trigger
- `morning_checks` — private check-ins, `unique(user_id, date)`
- `training_sessions` — private training reports
- `user_settings` — theme / motion / unit preferences (and `language` once `add_language.sql` is run)
- **Row Level Security** on every table: `auth.uid() = user_id` (or `id` for profiles) for select/insert/update/delete
- `delete_own_account()` RPC — lets a signed-in user delete their own auth user; cascades to all their rows

## 2b. Coach dashboard + Owner control migrations (required for coach/owner features)

Run [`supabase/coach_dashboard.sql`](supabase/coach_dashboard.sql) and then
[`supabase/owner_control.sql`](supabase/owner_control.sql) in the same SQL Editor. They add the role
model, connections, invitations, notes, alerts, audit log, platform settings, the Owner bootstrap and
all RLS policies. Both are idempotent.

Run [`supabase/training_categories.sql`](supabase/training_categories.sql) (Pool workout categories),
[`supabase/gym_classification.sql`](supabase/gym_classification.sql) (Gym body areas, muscles, focus,
exercise details) and [`supabase/muscle_selection_studio.sql`](supabase/muscle_selection_studio.sql)
(Gym fine-grained `muscle_selections`, applied after `gym_classification.sql`),
[`supabase/daily_routine.sql`](supabase/daily_routine.sql) (Daily Routine planner tables + RLS) and
[`supabase/morning_check_lock.sql`](supabase/morning_check_lock.sql) (10-minute Morning Check edit lock) and
[`supabase/wipe_records.sql`](supabase/wipe_records.sql) (`wipe_own_records()` RPC, so **Delete all
stored records** can clear locked check-ins too).

Run [`supabase/add_language.sql`](supabase/add_language.sql) to add `user_settings.language`
(`en` | `fa`, default `en`) so the chosen interface language follows a signed-in account across
devices. It is idempotent; without it the app still switches language and keeps the choice in
browser `localStorage` only.

Optionally run [`supabase/coach_access_codes.sql`](supabase/coach_access_codes.sql) and
[`supabase/admin_access_codes.sql`](supabase/admin_access_codes.sql) (Owner-issued single-use coach / admin
access codes, editable from **Coach management** and **Admin management**).

Then establish the single verified **Owner** through the trusted server-side bootstrap (no UI or
frontend code can do this):

```sql
update private.owner_bootstrap set owner_email = 'your-email@example.com' where id;
select public.apply_owner_bootstrap();
```

Sign in as that account: you land on the Owner Control Panel (`#/owner/overview`). Coach requests
stay `pending` until you approve them in **Owner → Coach Management**, or assign roles directly in
**Role Management**. Full details: [`OWNER_CONTROL.md`](OWNER_CONTROL.md) and
[`COACH_DASHBOARD.md`](COACH_DASHBOARD.md).

## 3. Configure Auth URLs

Go to **Authentication → URL Configuration**:

- **Site URL**: `https://<your-username>.github.io/nilgoon/` (or your custom domain)
- **Redirect URLs**: add both the production URL and `http://localhost:5173/` for local development

Also in **Authentication → Providers → Email**:

- Enable **Confirm email** so new accounts must verify their email before using private features.

## 4. Configure and build locally

Create `.env.local` (git-ignored) in the project root:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key
```

Then:

```bash
npm install
npm run build
```

Vite bakes these **public** values into the static bundle at build time. There is no server secret.

Environment variables used by NILGOON (names only):

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
```

Test/maintenance scripts (never shipped in the browser bundle) read the Supabase Management API token
from a file **outside** the repository — see `scripts/supabase_sql.py` — and require
`SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` in that file. Never commit those values.

## 5. Deploy to the existing GitHub Pages hosting

Production is served from the **`gh-pages`** branch (Pages → Branch: `gh-pages` / root). From the repo root:

```bash
npm run build
rm -rf /tmp/nilgoon-pages && mkdir -p /tmp/nilgoon-pages
cp -r dist/* /tmp/nilgoon-pages/
cd /tmp/nilgoon-pages
cp index.html 404.html && touch .nojekyll
git init -b gh-pages && git add -A
git commit -m "Deploy NILGOON with authenticated accounts"
git push -f <your-remote-url> gh-pages
```

Hard-refresh the live URL. The first screen must be the NILGOON login / create-account welcome page.

## 6. Optional — GitHub Actions deploy

You can instead add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **repository secrets** and build in a workflow. Since the existing hosting uses the `gh-pages` branch, the simplest reliable path is building locally (or with those env vars) and pushing `dist/` to `gh-pages` as above.

## Data & privacy

- Existing local records (old `nilgoon.data.v1` key) are **never uploaded automatically**. On first sign-in, if the account is empty and local records exist, NILGOON shows an import prompt with the exact counts; importing requires an explicit click, and the local copy is left untouched.
- The dashboard, checks, sessions and settings are loaded from the signed-in user's rows only. Database RLS blocks reading or modifying other users' rows even if someone edits the frontend.
- Sessions are managed by Supabase Auth (`persistSession`, `autoRefreshToken`, PKCE). Passwords never touch NILGOON code or storage.
- Logout clears the cloud data from memory. Account deletion removes the auth user and all cascaded rows.
