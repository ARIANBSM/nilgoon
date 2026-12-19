# NILGOON — Owner Control Panel

The website has a single, verified **Owner** account with exclusive authority over roles and
permissions. The Coach Dashboard and any administrative surface are no longer part of the public
navigation, and every role decision is enforced inside Postgres.

---

## 1. Role model

| Role | Access | How it is granted |
|---|---|---|
| **Athlete** | Personal dashboard, Morning Check-ins, Readiness Score, training log, profile, coach connection page. No coach/admin/owner areas. | Default for every new signup. |
| **Coach** | Coach Dashboard (`#/coach/*`) — only swimmers who approved a connection; read-only athlete data. | Only by the Owner (or a pending signup request approved by the Owner). |
| **Admin** | Read-only Admin console (`#/admin`) with the account directory. Cannot change roles, suspend, read coach notes or audit logs. | Only by the Owner. |
| **Owner** | Owner Control Panel (`#/owner/*`): overview, user management, role management, coach/admin management, audit logs, platform settings. | Fixed once by a trusted database migration; can never be created, changed or suspended through any API. |

Navigation is derived from the role in the database:

- Athletes see only: Dashboard, Performance, Training, History, Profile, Methodology. The old
  "Coach" tab is gone; the swimmer-side coach connection screen is reached from **Profile → Coach
  connection** or an invitation link (`#/connect?invite=…`) and is not a tab.
- Approved coaches land on `#/coach/overview`; their swimmer-app view has no coach/admin/owner tabs.
- Admins get one extra swimmer-shell item, **Admin console** (`#/admin`).
- Owner lands on `#/owner/overview`; the Owner route is never a tab for anyone else.

---

## 2. How the Owner account is established (security)

The Owner identity is **not** in frontend code, environment variables, URL parameters or browser
storage. It is created by a trusted database migration:

1. The migration [`supabase/owner_control.sql`](supabase/owner_control.sql) creates a private schema
   readable only by the database owner:

   ```sql
   private.owner_bootstrap (id boolean pk, owner_email text, applied_at timestamptz)
   ```

2. The project owner (in Supabase SQL Editor / Management API, i.e. as the database owner) sets the
   verified email and calls the server-side function:

   ```sql
   update private.owner_bootstrap set owner_email = 'you@example.com' where id;
   select public.apply_owner_bootstrap();   -- returns the Owner's user id
   ```

3. `apply_owner_bootstrap()` is `SECURITY DEFINER`, executable only by the database owner (revoked
   from `anon` and `authenticated`). It resolves the existing auth account for that email, refuses
   if a different Owner already exists, and writes `role = 'owner'`.

Protections that hold even against direct API calls:

- **Unique single-owner index** (`user_roles_single_owner`) — at most one row with `role = 'owner'`.
- **`guard_owner_role` trigger** — blocks inserting an Owner, changing the Owner's role, changing
  the Owner's status or suspending the Owner. Only the migration path (transaction-local
  `app.owner_bootstrap` flag inside the bootstrap function) can set it.
- **Owner RPCs** (`owner_set_user_role`, `owner_set_account_status`,
  `owner_update_platform_settings`, `owner_list_users`, `owner_user_activity`) check `is_owner()` in
  the database; `owner_set_user_role` only accepts `athlete | coach | admin`.
- **Old admin role RPCs are dropped** (`admin_set_role`, `admin_set_coach_status`); the previous
  admin-broadcast read policies on check-ins, notes, invitations and audit logs were removed.
- The Owner cannot be suspended (RPC, direct PATCH and trigger all refuse).
- The browser only holds the public anon key; the service-role key is never shipped.

**Accessing the panel:** sign in as the Owner account. You land on `#/owner/overview`
(also reachable at `https://<site>/#/owner/overview` while signed in as Owner; anyone else is
redirected to their own dashboard, and the database would refuse every call anyway). The swimmer
dashboard is still available via *My swimmer dashboard*.

---

## 3. Owner Control Panel

Sidebar: **System Overview · User Management · Role Management · Coach Management · Admin
Management · Security & Audit Logs · Platform Settings**, plus profile, swimmer-dashboard link,
theme toggle and logout.

- **System Overview** — totals by role, suspended accounts, active coach↔swimmer connections,
  check-ins today, role distribution, pending coach approvals, latest audit events.
- **User Management** — all accounts with full name, email, user ID (copyable), registration date,
  role, account status, assigned coach / connected swimmers, check-in counts; search + role/status
  filters; per-user **Activity** modal (counts, last check-in/session, connections, invitations,
  recent audit events); **Suspend / Restore**.
- **Role Management** — role distribution, per-user current role, last change (when + by whom),
  role selector (Athlete / Coach / Admin) and a **confirmation dialog** that explains the
  consequences; pending coach approval; Owner row is locked/non-transferable.
- **Coach Management** — pending coach requests (approve/reject), approved coaches with connected
  swimmer counts and pending invitations, activity, **Remove coach role**.
- **Admin Management** — current admins with who assigned them, activity, remove; promote an
  Athlete/Coach to Admin.
- **Security & Audit Logs** — searchable, category-filtered append-only log (timestamp, actor,
  action, target user, previous state, new state).
- **Platform Settings** — *allow new registrations* (signup trigger refuses while off),
  *allow coach requests at signup* (new accounts then start as athletes), *max invitation validity*
  (1–90 days, enforced by a trigger on invitation insert). Changes require confirmation.

### What a role change does

- Athlete → Coach: `role = coach`, `coach_status = approved`; Coach Dashboard unlocks on the next
  request. Existing data untouched.
- Coach → Athlete/Admin: coach role check fails immediately in every RLS policy and RPC — the Coach
  Dashboard and all swimmer data become inaccessible. Connections, groups, notes and invitations are
  **preserved**, not deleted. If the user returns to Coach, their previous swimmer connections apply
  again.
- Admin assignment/removal: toggles the read-only Admin console only.
### Admin access codes (`supabase/admin_access_codes.sql`)

Same model as coach codes, for the read-only Admin console: **Admin Management → Admin access codes** creates a
single-use `ADM-XXXX-XXXX` code (1–90 days, cancellable). An athlete redeems it from the mobile panels menu
(**Dashboard → Admin**); the database sets `role = admin`, burns the code and audits
`owner.admin_code_created` / `owner.admin_code_redeemed` / `owner.admin_code_revoked`. Owner and Coach accounts are
rejected; an admin cannot create, list or redeem admin codes.

### Coach access codes (optional fast path)

Instead of approving each signup manually, the Owner can issue a **coach access code** from
**Coach Management → Coach access codes**:

- Codes are created/relisted/cancelled only by the Owner (`owner_create_coach_code`,
  `owner_list_coach_codes`, `owner_revoke_coach_code`); stored in `coach_access_codes`, a table only the
  Owner can read directly.
- Format `XXXX-XXXX-XXXX` (48 bits, generated server-side), **single-use**, expires in 1–90 days
  (default 7), and can be cancelled before use.
- Share the code or the activation link `#/connect?coachcode=CODE`.
- A person who has just signed up as “Coach” enters it on the **Awaiting approval** screen; anyone
  else enters it in **Profile → Coach connection → Activate coach access**. On success the database
  sets `role = coach`, `coach_status = approved`, marks the code used and writes
  `owner.coach_code_redeemed` to the audit log. Coach Dashboard access is available on the next load.
- Rejections enforced in the database: unknown / expired / cancelled / already-used codes, suspended
  accounts, Owner accounts, Admin accounts, and accounts that already have coach access.
- Admins, coaches and athletes cannot create, list, redeem-for-someone-else or revoke codes.
- Every create / revoke / redeem is in the Audit Log (actor, target, previous/new state, timestamp).

- **Suspension** sets `user_roles.status = 'suspended'`. A RESTRICTIVE RLS policy
  (`account_must_be_active`) on every public table plus status checks inside all helpers/RPCs block
  every read/write immediately, including direct REST calls. `my_account_state()` (self only) still
  lets the app show a clear suspended screen. Restoring re-enables access instantly. Data is kept.

---

## 4. Database additions (in `supabase/owner_control.sql`)

- `user_roles`: `status` (`active|suspended`), `suspended_at`, `suspended_by`, `role_updated_at`,
  `role_updated_by`; role check extended to include `owner`; unique owner index; owner guard trigger.
- `audit_log`: `previous_state`, `new_state` columns (text) alongside existing `detail` JSONB.
- `private.owner_bootstrap` + `apply_owner_bootstrap()`.
- `platform_settings` (single row) + `get_platform_settings()` (public RPC), owner update RPC.
- `account_active()`, `user_active(uid)`, `is_owner()` helpers; `is_admin()` / `is_approved_coach()`
  now require `status = 'active'`; `coach_has_access()` also requires the athlete to be active.
- Restrictive `account_must_be_active` policy on: `profiles`, `morning_checks`, `training_sessions`,
  `user_settings`, `user_roles`, `coach_groups`, `coach_athletes`, `coach_invitations`,
  `coach_notes`, `coach_settings`, `alert_reviews`, `audit_log`, `platform_settings`.
- Owner read policies on: profiles, morning_checks, training_sessions, user_roles, coach_groups,
  coach_athletes, coach_invitations, coach_notes, alert_reviews, audit_log, platform_settings.
- New RPCs: `owner_set_user_role`, `owner_set_account_status`, `owner_update_platform_settings`,
  `owner_list_users`, `owner_user_activity`, `admin_list_users`, `get_platform_settings`,
  `my_account_state`; coach access codes live in `supabase/coach_access_codes.sql`
  (`owner_create_coach_code`, `owner_list_coach_codes`, `owner_revoke_coach_code`,
  `redeem_coach_access_code`). Dropped: `admin_set_role`, `admin_set_coach_status`.
- RPCs `request_coach_role`, `accept_invitation`, `decline_invitation`, `revoke_connection`,
  `set_athlete_group`, `log_audit` now reject suspended accounts; `handle_new_user` honours the
  platform switches; `enforce_invitation_expiry` trigger enforces the Owner's max validity.
- `coach_roster_profiles` view rebuilt: requires an active viewer and an active athlete; owner sees
  all; admin no longer included.

---

## 5. Frontend map

```
src/lib/roles.ts             MyAccount (role/status flags), fetchMyAccount (RPC), platform settings
src/lib/ownerCloud.ts        Owner RPCs + read-only admin directory RPC
src/lib/ownerNav.ts          #/owner/* parser + nav
src/lib/ownerTypes.ts        Owner data/action contracts
src/lib/nav.ts               swimmer routes; no coach tab; navFor(isAdmin)
src/components/owner/OwnerShell.tsx     separate owner layout (mobile drawer included)
src/components/owner/parts.tsx          role badges, role-change / suspend dialogs, activity modal
src/pages/owner/OwnerApp.tsx            owner data loading + page switch
src/pages/owner/OwnerOverview.tsx  OwnerUsers.tsx  OwnerRoles.tsx  OwnerCoaches.tsx
src/pages/owner/OwnerAdmins.tsx    OwnerAudit.tsx  OwnerSettings.tsx
src/pages/AdminConsole.tsx              read-only admin directory (inside swimmer shell)
src/pages/CoachConnect.tsx              swimmer-side connection page (#/connect, from Profile)
src/owner.css                           owner design system additions
```

Removed: `src/pages/coach/Admin.tsx`, the "Admin & Approvals" coach nav entry, the public "Coach"
tab, and `admin_set_*` calls. The Coach Dashboard itself is unchanged apart from reading the new
role model — all existing coach features and swimmer relationships keep working.

---

## 6. Tests

| Suite | Command | Result |
|---|---|---|
| Pure logic (incl. owner/coach route parsing + role-based nav) | `node scripts/coach_unit_test.mjs` | 28 passed, 0 failed |
| Owner model: roles, escalation, suspension, audit, settings, coach + admin access codes (130 checks) | `python3 scripts/owner_rls_test.py` | 130 passed, 0 failed |
| Coach workflow: invites, connections, read-only, groups, notes, revocation (55 checks) | `python3 scripts/coach_rls_test.py` | 55 passed, 0 failed |
| Type-check + build | `npm run build` | clean |
| Browser walkthrough (production build) | manual | Owner login & every panel, confirm dialogs, role changes, approve coach, promote/demote admin, suspend + suspended gate, audit, settings save, coach/admin/athlete route guards, mobile 390px, athlete app regression |

`owner_rls_test.py` temporarily moves the Owner role to a throw-away test account and always
restores the original Owner in a `finally` block. `owner_swap.py` does the same for manual UI tests
(`to-test` / `restore`). Both delete their test accounts and audit rows afterwards.

Key scenarios proven independently of the UI: default Athlete on signup; pending coach has zero
access; Athlete/Coach/Admin cannot call role RPCs or PATCH their own role; Admin cannot promote to
Owner, read check-ins/notes/audit; Owner role is immutable and single; suspended accounts read/write
nothing even with a valid JWT; invitation limits and closed signups enforced by triggers; audit rows
cannot be edited or deleted by anyone via the API.
