-- ============================================================================
-- NILGOON — Owner Control Panel & centralised role management
-- Run AFTER supabase/schema.sql and supabase/coach_dashboard.sql.
-- Idempotent: safe to re-run.
--
-- Role model
--   athlete : default for every new account
--   coach   : ONLY assigned by the Owner (or requested, then approved by Owner)
--   admin   : read-only administrative directory; cannot change roles
--   owner   : exactly one account, fixed by a trusted database migration;
--             no RPC, API call or admin can create, change or suspend it.
--
-- Enforcement
--   · helpers is_owner()/is_admin()/is_approved_coach() require role AND
--     account status = active, so suspension revokes access instantly
--   · RESTRICTIVE policy "account_must_be_active" on every table blocks all
--     reads/writes of suspended accounts even through direct REST calls
--   · all role changes go through owner_* RPCs that check is_owner()
--   · old admin role-management RPCs are dropped
-- ============================================================================

-- ---------------------------------------------------------------- schema bits
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ------------------------------------------------------------- user_roles ext
alter table public.user_roles add column if not exists status text not null default 'active';
alter table public.user_roles add column if not exists suspended_at timestamptz;
alter table public.user_roles add column if not exists suspended_by uuid;
alter table public.user_roles add column if not exists role_updated_at timestamptz;
alter table public.user_roles add column if not exists role_updated_by uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_roles_status_check') then
    alter table public.user_roles
      add constraint user_roles_status_check check (status in ('active', 'suspended'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_roles_role_check2') then
    -- the original check allowed athlete/coach/admin only; extend it for owner
    begin
      alter table public.user_roles drop constraint if exists user_roles_role_check;
      alter table public.user_roles add constraint user_roles_role_check
        check (role in ('athlete', 'coach', 'admin', 'owner'));
    exception when others then null;
    end;
  end if;
end $$;

update public.user_roles set role = 'admin' where role = 'admin' and status is null;

-- exactly one Owner row can ever exist
create unique index if not exists user_roles_single_owner
  on public.user_roles (role) where role = 'owner';

-- ------------------------------------------------------------- audit_log ext
alter table public.audit_log add column if not exists previous_state text;
alter table public.audit_log add column if not exists new_state text;

-- ============================================================================
-- Owner bootstrap (trusted database step — never exposed to any client)
-- ============================================================================
create table if not exists private.owner_bootstrap (
  id boolean primary key default true check (id),
  owner_email text,
  applied_at timestamptz
);
insert into private.owner_bootstrap (id) values (true) on conflict (id) do nothing;

-- Protects the Owner row from any client, admin or SQL RPC change. Only a
-- migration running as the database owner with the local bypass flag can
-- assign the initial Owner.
create or replace function public.guard_owner_role()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  bypass boolean := coalesce(current_setting('app.owner_bootstrap', true), '') = 'on';
begin
  if bypass then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.role = 'owner' then
      raise exception 'The Owner role cannot be removed';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.role = 'owner' then
      raise exception 'The Owner role can only be assigned by a trusted database migration';
    end if;
    return new;
  end if;
  -- UPDATE
  if old.role = 'owner' or new.role = 'owner' then
    if old.role <> 'owner' then
      raise exception 'The Owner role can only be assigned by a trusted database migration';
    end if;
    if new.role <> 'owner' then
      raise exception 'The Owner role cannot be changed';
    end if;
    if new.status <> 'active' then
      raise exception 'The Owner account cannot be suspended';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_owner_role on public.user_roles;
create trigger guard_owner_role
  before insert or update or delete on public.user_roles
  for each row execute function public.guard_owner_role();

-- Called once by the database owner after setting private.owner_bootstrap.owner_email.
create or replace function public.apply_owner_bootstrap()
returns text
language plpgsql
security definer
set search_path = public, private, auth
as $$
declare
  v_email text;
  v_uid uuid;
  v_owner uuid;
begin
  select owner_email into v_email from private.owner_bootstrap where id;
  if v_email is null or btrim(v_email) = '' then
    raise exception 'Set private.owner_bootstrap.owner_email to the verified owner email first';
  end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(v_email)) limit 1;
  if v_uid is null then
    raise exception 'No registered account with email %', v_email;
  end if;
  select user_id into v_owner from public.user_roles where role = 'owner' limit 1;
  if v_owner is not null and v_owner <> v_uid then
    raise exception 'An Owner already exists; ownership changes require an explicit trusted migration';
  end if;

  perform set_config('app.owner_bootstrap', 'on', true);

  insert into public.user_roles (user_id, role, coach_status, status, requested_at, approved_at, role_updated_at)
  values (v_uid, 'owner', 'none', 'active', now(), now(), now())
  on conflict (user_id) do update
    set role = 'owner',
        coach_status = 'none',
        status = 'active',
        suspended_at = null,
        suspended_by = null,
        approved_at = now(),
        role_updated_at = now();

  perform set_config('app.owner_bootstrap', 'off', true);

  update private.owner_bootstrap set applied_at = now() where id;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state, detail)
  values (null, 'system:migration', 'owner.bootstrapped', 'user', v_uid::text, null, 'owner',
          jsonb_build_object('source', 'private.owner_bootstrap'));
  return v_uid::text;
end;
$$;

-- --------------------------------------------------------------- helpers
create or replace function public.account_active()
returns boolean
language sql stable security definer set search_path = public
as $$
  select auth.uid() is not null
     and coalesce((select status = 'active' from public.user_roles where user_id = auth.uid()), true);
$$;

create or replace function public.user_active(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select status = 'active' from public.user_roles where user_id = p_user), true);
$$;

create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.user_roles where user_id = auth.uid()), 'athlete');
$$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'owner' and status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

create or replace function public.is_approved_coach()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid()
      and role = 'coach'
      and coach_status = 'approved'
      and status = 'active'
  );
$$;

create or replace function public.coach_has_access(p_athlete uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
begin
  return public.is_approved_coach() and public.user_active(p_athlete) and exists (
    select 1 from public.coach_athletes ca
    where ca.coach_id = auth.uid()
      and ca.athlete_id = p_athlete
      and ca.status = 'active'
  );
end;
$$;

create or replace function public.is_my_group(p_group uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
begin
  return public.account_active() and exists (
    select 1 from public.coach_athletes ca
    where ca.group_id = p_group and ca.athlete_id = auth.uid() and ca.status = 'active'
  );
end;
$$;

-- ============================================================================
-- Platform settings (single row, owner managed)
-- ============================================================================
create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  allow_new_signups boolean not null default true,
  allow_coach_requests boolean not null default true,
  invitation_max_days integer not null default 30 check (invitation_max_days between 1 and 90),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

drop policy if exists platform_settings_select_owner on public.platform_settings;
create policy platform_settings_select_owner on public.platform_settings
  for select using (public.is_owner());

-- ============================================================================
-- Suspension: a RESTRICTIVE policy on every table blocks ALL access for
-- suspended accounts (permissive own-row policies are AND-ed with this).
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'morning_checks', 'training_sessions', 'user_settings', 'user_roles',
    'coach_groups', 'coach_athletes', 'coach_invitations', 'coach_notes', 'coach_settings',
    'alert_reviews', 'audit_log', 'platform_settings'
  ]
  loop
    execute format('drop policy if exists "account_must_be_active" on public.%I', t);
    execute format(
      'create policy "account_must_be_active" on public.%I as restrictive for all to authenticated ' ||
      'using (public.account_active()) with check (public.account_active())', t);
  end loop;
end $$;

-- ============================================================================
-- Policy rewrites: Owner gets full read; Admin no longer gets blanket access
-- to athletes, notes, invitations or audit logs.
-- ============================================================================

-- profiles
drop policy if exists profiles_select_admin on public.profiles;
drop policy if exists profiles_select_owner on public.profiles;
create policy profiles_select_owner on public.profiles
  for select using (public.is_owner());

-- morning_checks
drop policy if exists checks_select_coach on public.morning_checks;
create policy checks_select_coach on public.morning_checks
  for select using (public.coach_has_access(user_id));
drop policy if exists checks_select_owner on public.morning_checks;
create policy checks_select_owner on public.morning_checks
  for select using (public.is_owner());

-- training_sessions
drop policy if exists sessions_select_coach on public.training_sessions;
create policy sessions_select_coach on public.training_sessions
  for select using (public.coach_has_access(user_id));
drop policy if exists sessions_select_owner on public.training_sessions;
create policy sessions_select_owner on public.training_sessions
  for select using (public.is_owner());

-- user_roles
drop policy if exists user_roles_select_admin on public.user_roles;
drop policy if exists user_roles_select_owner on public.user_roles;
create policy user_roles_select_owner on public.user_roles
  for select using (public.is_owner());

-- groups
drop policy if exists groups_select on public.coach_groups;
create policy groups_select on public.coach_groups
  for select using (
    (coach_id = auth.uid() and public.is_approved_coach())
    or public.is_my_group(id)
    or public.is_owner()
  );

-- connections
drop policy if exists connections_select on public.coach_athletes;
create policy connections_select on public.coach_athletes
  for select using (
    (coach_id = auth.uid() and public.is_approved_coach())
    or athlete_id = auth.uid()
    or public.is_owner()
  );

-- invitations
drop policy if exists invitations_select on public.coach_invitations;
create policy invitations_select on public.coach_invitations
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_owner());

-- notes
drop policy if exists notes_select on public.coach_notes;
create policy notes_select on public.coach_notes
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_owner());

-- alert reviews
drop policy if exists alert_reviews_select on public.alert_reviews;
create policy alert_reviews_select on public.alert_reviews
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_owner());

-- audit log: users see their own actions; the Owner sees everything
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log
  for select using (actor_id = auth.uid() or public.is_owner());

-- coach roster view (no admin; owner sees all; suspended users see nothing)
create or replace view public.coach_roster_profiles
with (security_invoker = off) as
select
  p.id, p.full_name, p.birth_year, p.stroke, p.level, p.weekly_hours, p.sleep_need_hours, p.club, p.created_at
from public.profiles p
where public.account_active()
  and (
    public.coach_has_access(p.id)
    or p.id = auth.uid()
    or public.is_owner()
    or exists (
      select 1 from public.coach_athletes ca
      where ca.athlete_id = auth.uid() and ca.coach_id = p.id and ca.status = 'active'
    )
    or exists (
      select 1 from public.coach_athletes ca
      where ca.athlete_id = p.id and ca.coach_id = auth.uid() and ca.status = 'active'
    )
  );

revoke all on public.coach_roster_profiles from anon;
grant select on public.coach_roster_profiles to authenticated;

-- ============================================================================
-- Account lifecycle + existing RPC guards (suspension aware)
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_signups boolean;
  v_requests boolean;
  wants_coach boolean;
begin
  select allow_new_signups, allow_coach_requests into v_signups, v_requests
    from public.platform_settings where id;
  if coalesce(v_signups, true) is false then
    raise exception 'Registration is currently closed';
  end if;
  wants_coach := coalesce((new.raw_user_meta_data ->> 'requested_role') = 'coach', false)
                 and coalesce(v_requests, true);

  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_roles (user_id, role, coach_status, requested_at, status)
  values (
    new.id,
    case when wants_coach then 'coach' else 'athlete' end,
    case when wants_coach then 'pending' else 'none' end,
    case when wants_coach then now() else null end,
    'active'
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.request_coach_role()
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_role text;
  v_status text;
  v_requests boolean;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account suspended'; end if;
  select allow_coach_requests into v_requests from public.platform_settings where id;
  if coalesce(v_requests, true) is false then raise exception 'Coach requests are currently disabled'; end if;
  select role, coach_status into v_role, v_status from public.user_roles where user_id = auth.uid();
  if v_role = 'owner' or v_role = 'admin' then
    raise exception 'This account cannot request a coach role';
  end if;
  if v_role = 'coach' and v_status = 'approved' then return; end if;
  insert into public.user_roles (user_id, role, coach_status, requested_at, updated_at, status)
  values (auth.uid(), 'coach', 'pending', now(), now(), 'active')
  on conflict (user_id) do update
    set role = 'coach', coach_status = 'pending', requested_at = now(), updated_at = now();
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'coach.role_requested', 'user',
          auth.uid()::text, coalesce(v_role, 'athlete'), 'coach(pending)');
end;
$$;

-- Replace the old admin functions: only the Owner may change roles now.
drop function if exists public.admin_set_role(uuid, text);
drop function if exists public.admin_set_coach_status(uuid, text);

create or replace function public.accept_invitation(p_code text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  inv record;
  v_id uuid;
  v_name text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account suspended'; end if;
  select * into inv from public.coach_invitations where code = v_code for update;
  if not found then raise exception 'Invitation code not found'; end if;
  if inv.revoked_at is not null then raise exception 'This invitation was cancelled by the coach'; end if;
  if inv.used_at is not null or inv.declined_at is not null then raise exception 'This invitation has already been used'; end if;
  if inv.expires_at <= now() then raise exception 'This invitation has expired'; end if;
  if inv.coach_id = auth.uid() then raise exception 'You cannot connect to your own invitation'; end if;
  if not exists (select 1 from public.user_roles where user_id = inv.coach_id and role = 'coach'
                 and coach_status = 'approved' and status = 'active') then
    raise exception 'This coach account is not approved';
  end if;

  select ca.id into v_id from public.coach_athletes ca
   where ca.coach_id = inv.coach_id and ca.athlete_id = auth.uid() and ca.status = 'active';
  if v_id is null then
    insert into public.coach_athletes (coach_id, athlete_id, status)
    values (inv.coach_id, auth.uid(), 'active')
    returning id into v_id;
  end if;

  select full_name into v_name from public.profiles where id = auth.uid();
  update public.coach_invitations
     set used_at = now(), used_by = auth.uid(), used_by_name = coalesce(v_name, '')
   where id = inv.id;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'connection.accepted', 'connection', v_id::text,
          jsonb_build_object('coach_id', inv.coach_id, 'invitation_id', inv.id));
  return v_id;
end;
$$;

create or replace function public.decline_invitation(p_code text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  inv record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account suspended'; end if;
  select * into inv from public.coach_invitations where code = v_code for update;
  if not found then raise exception 'Invitation code not found'; end if;
  if inv.used_at is not null or inv.declined_at is not null then return; end if;
  update public.coach_invitations set declined_at = now(), used_by = auth.uid() where id = inv.id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'connection.declined', 'invitation', inv.id::text);
end;
$$;

create or replace function public.revoke_connection(p_connection uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  ca record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account suspended'; end if;
  select * into ca from public.coach_athletes where id = p_connection for update;
  if not found then raise exception 'Connection not found'; end if;
  if ca.coach_id <> auth.uid() and ca.athlete_id <> auth.uid() and not public.is_owner() then
    raise exception 'Not authorised';
  end if;
  if ca.status = 'revoked' then return; end if;
  update public.coach_athletes
     set status = 'revoked', revoked_at = now(), revoked_by = auth.uid()
   where id = ca.id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'connection.revoked', 'connection', ca.id::text,
          jsonb_build_object('by_coach', ca.coach_id = auth.uid(), 'athlete_id', ca.athlete_id, 'coach_id', ca.coach_id));
end;
$$;

create or replace function public.set_athlete_group(p_connection uuid, p_group uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  ca record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.is_approved_coach() then raise exception 'Not authorised'; end if;
  select * into ca from public.coach_athletes where id = p_connection for update;
  if not found or ca.coach_id <> auth.uid() or ca.status <> 'active' then
    raise exception 'Connection not found';
  end if;
  if p_group is not null and not exists (
    select 1 from public.coach_groups where id = p_group and coach_id = auth.uid()
  ) then
    raise exception 'Group not found';
  end if;
  update public.coach_athletes set group_id = p_group where id = p_connection;
end;
$$;

create or replace function public.log_audit(
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_detail jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account suspended'; end if;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (
    auth.uid(),
    (select email from auth.users where id = auth.uid()),
    left(p_action, 80), p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb)
  );
end;
$$;

-- enforce invitation expiry against the Owner-defined platform maximum
create or replace function public.enforce_invitation_expiry()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_max integer;
begin
  select invitation_max_days into v_max from public.platform_settings where id;
  if v_max is null then v_max := 30; end if;
  if new.expires_at <= now() then
    raise exception 'Invitation expiry must be in the future';
  end if;
  if new.expires_at > now() + make_interval(days => v_max) then
    raise exception 'Invitation expiry cannot exceed % days', v_max;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_invitation_expiry on public.coach_invitations;
create trigger enforce_invitation_expiry
  before insert on public.coach_invitations
  for each row execute function public.enforce_invitation_expiry();

-- ============================================================================
-- Owner RPCs
-- ============================================================================

create or replace function public.owner_set_user_role(p_user uuid, p_role text)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  cur record;
  v_prev text;
  v_action text;
begin
  if not public.is_owner() then raise exception 'Only the verified Owner can change roles'; end if;
  if p_role is null or p_role not in ('athlete', 'coach', 'admin') then
    raise exception 'Invalid role. Allowed roles: athlete, coach, admin';
  end if;
  select ur.*, u.email as user_email into cur
    from public.user_roles ur join auth.users u on u.id = ur.user_id
   where ur.user_id = p_user
   for update of ur;
  if not found then
    if not exists (select 1 from auth.users where id = p_user) then
      raise exception 'User not found';
    end if;
  end if;
  if cur.user_id is not null and cur.role = 'owner' then
    raise exception 'The Owner role cannot be changed';
  end if;
  v_prev := coalesce(cur.role, 'athlete');

  if v_prev = p_role then
    if p_role = 'coach' and cur.coach_status <> 'approved' then
      update public.user_roles
         set coach_status = 'approved', approved_at = now(), approved_by = auth.uid(),
             role_updated_at = now(), role_updated_by = auth.uid(), updated_at = now()
       where user_id = p_user;
      insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state)
      values (auth.uid(), (select email from auth.users where id = auth.uid()),
              'owner.coach_approved', 'user', p_user::text, 'coach(pending)', 'coach(approved)');
      return;
    end if;
    raise exception 'User already has the % role', p_role;
  end if;

  insert into public.user_roles (user_id, role, coach_status, status, requested_at, approved_at, approved_by,
                                 role_updated_at, role_updated_by, updated_at)
  values (p_user, p_role,
          case when p_role = 'coach' then 'approved' else 'none' end,
          coalesce((select status from public.user_roles where user_id = p_user), 'active'),
          case when p_role = 'coach' then now() else null end,
          case when p_role = 'coach' then now() else null end,
          case when p_role = 'coach' then auth.uid() else null end,
          now(), auth.uid(), now())
  on conflict (user_id) do update
    set role = p_role,
        coach_status = case when p_role = 'coach' then 'approved' else 'none' end,
        approved_at = case when p_role = 'coach' then now() else null end,
        approved_by = case when p_role = 'coach' then auth.uid() else null end,
        requested_at = case when p_role = 'coach' then coalesce(public.user_roles.requested_at, now()) else public.user_roles.requested_at end,
        role_updated_at = now(),
        role_updated_by = auth.uid(),
        updated_at = now();

  v_action := case
    when p_role = 'coach' then 'owner.coach_assigned'
    when p_role = 'admin' then 'owner.admin_assigned'
    when v_prev = 'coach' then 'owner.coach_removed'
    when v_prev = 'admin' then 'owner.admin_removed'
    else 'owner.role_changed'
  end;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          v_action, 'user', p_user::text, v_prev, p_role,
          jsonb_build_object('target_email', cur.user_email, 'previous_role', v_prev, 'new_role', p_role));
end;
$$;

create or replace function public.owner_set_account_status(p_user uuid, p_status text)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  cur record;
begin
  if not public.is_owner() then raise exception 'Only the verified Owner can change account status'; end if;
  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'Invalid status';
  end if;
  select ur.*, u.email as user_email into cur
    from public.user_roles ur join auth.users u on u.id = ur.user_id
   where ur.user_id = p_user
   for update of ur;
  if not found then raise exception 'User not found'; end if;
  if cur.role = 'owner' then raise exception 'The Owner account cannot be suspended'; end if;
  if cur.status = p_status then raise exception 'Account is already %', p_status; end if;

  update public.user_roles
     set status = p_status,
         suspended_at = case when p_status = 'suspended' then now() else null end,
         suspended_by = case when p_status = 'suspended' then auth.uid() else null end,
         updated_at = now()
   where user_id = p_user;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          case when p_status = 'suspended' then 'owner.account_suspended' else 'owner.account_restored' end,
          'user', p_user::text, cur.status, p_status,
          jsonb_build_object('target_email', cur.user_email));
end;
$$;

create or replace function public.owner_update_platform_settings(
  p_allow_new_signups boolean,
  p_allow_coach_requests boolean,
  p_invitation_max_days integer
) returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  prev record;
begin
  if not public.is_owner() then raise exception 'Only the verified Owner can change platform settings'; end if;
  if p_invitation_max_days is null or p_invitation_max_days < 1 or p_invitation_max_days > 90 then
    raise exception 'Invitation maximum days must be between 1 and 90';
  end if;
  select * into prev from public.platform_settings where id for update;
  update public.platform_settings
     set allow_new_signups = coalesce(p_allow_new_signups, allow_new_signups),
         allow_coach_requests = coalesce(p_allow_coach_requests, allow_coach_requests),
         invitation_max_days = p_invitation_max_days,
         updated_at = now(),
         updated_by = auth.uid()
   where id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, previous_state, new_state)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'owner.platform_settings', 'platform', 'settings',
          jsonb_build_object('allow_new_signups', prev.allow_new_signups,
                             'allow_coach_requests', prev.allow_coach_requests,
                             'invitation_max_days', prev.invitation_max_days)::text,
          jsonb_build_object('allow_new_signups', coalesce(p_allow_new_signups, prev.allow_new_signups),
                             'allow_coach_requests', coalesce(p_allow_coach_requests, prev.allow_coach_requests),
                             'invitation_max_days', p_invitation_max_days)::text);
end;
$$;

create or replace function public.get_platform_settings()
returns table (allow_new_signups boolean, allow_coach_requests boolean, invitation_max_days integer)
language sql stable security definer set search_path = public
as $$
  select
    coalesce((select allow_new_signups from public.platform_settings where id), true),
    coalesce((select allow_coach_requests from public.platform_settings where id), true),
    coalesce((select invitation_max_days from public.platform_settings where id), 30);
$$;

create or replace function public.owner_list_users()
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  coach_status text,
  account_status text,
  created_at timestamptz,
  role_updated_at timestamptz,
  role_updated_by_email text,
  checkin_count bigint,
  last_checkin date,
  session_count bigint,
  coach_count bigint,
  athlete_count bigint,
  pending_invites bigint,
  coaches text
)
language plpgsql stable security definer set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not public.is_owner() then raise exception 'Owner access required'; end if;
  return query
  select
    u.id,
    coalesce(p.full_name, ''),
    u.email::text,
    coalesce(ur.role, 'athlete'),
    coalesce(ur.coach_status, 'none'),
    coalesce(ur.status, 'active'),
    u.created_at,
    ur.role_updated_at,
    (select au.email::text from auth.users au where au.id = ur.role_updated_by),
    (select count(*) from public.morning_checks mc where mc.user_id = u.id),
    (select max(mc.date) from public.morning_checks mc where mc.user_id = u.id),
    (select count(*) from public.training_sessions ts where ts.user_id = u.id),
    (select count(*) from public.coach_athletes ca where ca.athlete_id = u.id and ca.status = 'active'),
    (select count(*) from public.coach_athletes ca where ca.coach_id = u.id and ca.status = 'active'),
    (select count(*) from public.coach_invitations ci
      where ci.coach_id = u.id and ci.used_at is null and ci.declined_at is null
        and ci.revoked_at is null and ci.expires_at > now()),
    (select string_agg(coalesce(cp.full_name, cu.email::text, 'Coach'), ', ' order by ca.connected_at)
       from public.coach_athletes ca
       join auth.users cu on cu.id = ca.coach_id
       left join public.profiles cp on cp.id = ca.coach_id
      where ca.athlete_id = u.id and ca.status = 'active')
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.user_roles ur on ur.user_id = u.id
  order by u.created_at desc;
end;
$$;

create or replace function public.owner_user_activity(p_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, auth
as $$
declare
  v jsonb;
begin
  if not public.is_owner() then raise exception 'Owner access required'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'User not found'; end if;

  v := jsonb_build_object(
    'user', (
      select jsonb_build_object(
        'id', u.id, 'full_name', coalesce(p.full_name, ''), 'email', u.email,
        'role', coalesce(ur.role, 'athlete'), 'coach_status', coalesce(ur.coach_status, 'none'),
        'account_status', coalesce(ur.status, 'active'), 'created_at', u.created_at,
        'role_updated_at', ur.role_updated_at, 'suspended_at', ur.suspended_at)
      from auth.users u
      left join public.profiles p on p.id = u.id
      left join public.user_roles ur on ur.user_id = u.id
      where u.id = p_user
    ),
    'counts', jsonb_build_object(
      'checkins', (select count(*) from public.morning_checks where user_id = p_user),
      'sessions', (select count(*) from public.training_sessions where user_id = p_user),
      'connections_active', (select count(*) from public.coach_athletes
                              where (coach_id = p_user or athlete_id = p_user) and status = 'active'),
      'notes_written', (select count(*) from public.coach_notes where coach_id = p_user),
      'invitations', (select count(*) from public.coach_invitations where coach_id = p_user)
    ),
    'last_checkin', (select max(date)::text from public.morning_checks where user_id = p_user),
    'last_session', (select max(date)::text from public.training_sessions where user_id = p_user),
    'connections', coalesce((
      select jsonb_agg(x) from (
        select ca.id, ca.status, ca.connected_at, ca.revoked_at,
               coalesce(cp.full_name, cu.email::text) as coach_name, cu.email::text as coach_email,
               coalesce(ap.full_name, au.email::text) as athlete_name, au.email::text as athlete_email
        from public.coach_athletes ca
        join auth.users cu on cu.id = ca.coach_id
        join auth.users au on au.id = ca.athlete_id
        left join public.profiles cp on cp.id = ca.coach_id
        left join public.profiles ap on ap.id = ca.athlete_id
        where ca.coach_id = p_user or ca.athlete_id = p_user
        order by ca.connected_at desc
        limit 20
      ) x
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(z) from (
        select code, label, expires_at, used_at, declined_at, revoked_at, used_by_name
        from public.coach_invitations
        where coach_id = p_user
        order by created_at desc
        limit 10
      ) z
    ), '[]'::jsonb),
    'recent_audit', coalesce((
      select jsonb_agg(y) from (
        select id, action, actor_id, actor_email, target_type, target_id,
               previous_state, new_state, detail, created_at
        from public.audit_log
        where actor_id = p_user or target_id = p_user::text
        order by created_at desc
        limit 12
      ) y
    ), '[]'::jsonb)
  );
  return v;
end;
$$;

create or replace function public.admin_list_users()
returns table (
  user_id uuid, full_name text, email text, role text, account_status text,
  created_at timestamptz, checkin_count bigint
)
language plpgsql stable security definer set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not (public.is_admin() or public.is_owner()) then raise exception 'Admin access required'; end if;
  return query
  select u.id, coalesce(p.full_name, ''), u.email::text, coalesce(ur.role, 'athlete'),
         coalesce(ur.status, 'active'), u.created_at,
         (select count(*) from public.morning_checks mc where mc.user_id = u.id)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.user_roles ur on ur.user_id = u.id
  order by u.created_at desc;
end;
$$;

-- ============================================================================
-- Privileges
-- ============================================================================
revoke all on function public.apply_owner_bootstrap() from public, anon, authenticated;
revoke all on function public.owner_set_user_role(uuid, text) from public, anon;
revoke all on function public.owner_set_account_status(uuid, text) from public, anon;
revoke all on function public.owner_update_platform_settings(boolean, boolean, integer) from public, anon;
revoke all on function public.owner_list_users() from public, anon;
revoke all on function public.owner_user_activity(uuid) from public, anon;
revoke all on function public.admin_list_users() from public, anon;

grant execute on function public.owner_set_user_role(uuid, text) to authenticated;
grant execute on function public.owner_set_account_status(uuid, text) to authenticated;
grant execute on function public.owner_update_platform_settings(boolean, boolean, integer) to authenticated;
grant execute on function public.owner_list_users() to authenticated;
grant execute on function public.owner_user_activity(uuid) to authenticated;
grant execute on function public.admin_list_users() to authenticated;

revoke all on function public.get_platform_settings() from public;
grant execute on function public.get_platform_settings() to anon, authenticated;
revoke all on function public.account_active() from public, anon;
grant execute on function public.account_active() to authenticated;
revoke all on function public.user_active(uuid) from public, anon;
grant execute on function public.user_active(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ============================================================================
-- Own-account state (usable even while suspended so the UI can explain it).
-- Returns only the caller's own role/status — no other data is readable.
-- ============================================================================
create or replace function public.my_account_state()
returns table (role text, coach_status text, status text)
language sql stable security definer set search_path = public
as $$
  select
    coalesce((select role from public.user_roles where user_id = auth.uid()), 'athlete'),
    coalesce((select coach_status from public.user_roles where user_id = auth.uid()), 'none'),
    coalesce((select status from public.user_roles where user_id = auth.uid()), 'active');
$$;

revoke all on function public.my_account_state() from public, anon;
grant execute on function public.my_account_state() to authenticated;

notify pgrst, 'reload schema';
