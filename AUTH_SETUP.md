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
- `user_settings` — theme / motion / unit preferences
- **Row Level Security** on every table: `auth.uid() = user_id` (or `id` for profiles) for select/insert/update/delete
- `delete_own_account()` RPC — lets a signed-in user delete their own auth user; cascades to all their rows

## 2b. Coach dashboard migration (required for coach accounts)

Run [`supabase/coach_dashboard.sql`](supabase/coach_dashboard.sql) in the same SQL Editor. It adds
`user_roles`, `coach_groups`, `coach_athletes`, `coach_invitations`, `coach_notes`, `coach_settings`,
`alert_reviews`, `audit_log`, the `coach_roster_profiles` view, the role/connection RPCs and the
additional read-only policies for coaches. It is idempotent.

Then make yourself the first administrator (required — no UI can grant admin):

```sql
update public.user_roles
   set role = 'admin', coach_status = 'approved', approved_at = now()
 where user_id = (select id from auth.users where email = 'your-email@example.com');
```

Coach signups are `pending` until approved in **Coach dashboard → Admin & approvals**. Full details:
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
