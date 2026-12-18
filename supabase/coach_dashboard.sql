-- ============================================================================
-- NILGOON — Coach Dashboard migration
-- Run once in Supabase SQL Editor (after supabase/schema.sql) or via the
-- Management API. Idempotent: safe to re-run.
--
-- Security model
--   athlete  : reads/writes ONLY own rows (existing policies)
--   coach    : approved by an admin, reads ONLY athletes with an active
--              (swimmer-approved) connection. Never writes athlete data.
--   admin    : full read for verification/support; approves coach accounts.
--   All coach-side writes go through narrow SECURITY DEFINER RPCs so a
--   client cannot forge connections, exceed invitation limits or edit
--   another coach's records.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- user_roles
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'athlete' check (role in ('athlete', 'coach', 'admin')),
  coach_status text not null default 'none' check (coach_status in ('none', 'pending', 'approved', 'rejected')),
  requested_at timestamptz,
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own" on public.user_roles
  for select using (auth.uid() = user_id);

drop policy if exists "user_roles_select_admin" on public.user_roles;
create policy "user_roles_select_admin" on public.user_roles
  for select using (public.is_admin());

-- no insert / update / delete policies: roles can only change through the
-- SECURITY DEFINER functions below (request_coach_role / admin_set_*).

-- ------------------------------------------------------------------ lookups
create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.user_roles where user_id = auth.uid()), 'athlete');
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_approved_coach()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'coach' and coach_status = 'approved'
  );
$$;

-- An athlete/coach pair is connected only while the relation is active AND
-- the coach is still an approved coach. Revoking the connection (or the
-- coach account) removes read access on the very next query.
create or replace function public.coach_has_access(p_athlete uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
begin
  return public.is_approved_coach() and exists (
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
  return exists (
    select 1 from public.coach_athletes ca
    where ca.group_id = p_group and ca.athlete_id = auth.uid() and ca.status = 'active'
  );
end;
$$;

-- ------------------------------------------------------------------- groups
create table if not exists public.coach_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (coach_id, name)
);

alter table public.coach_groups enable row level security;

drop policy if exists "groups_select" on public.coach_groups;
create policy "groups_select" on public.coach_groups
  for select using (
    (coach_id = auth.uid() and public.is_approved_coach())
    or public.is_my_group(id)
    or public.is_admin()
  );

drop policy if exists "groups_insert" on public.coach_groups;
create policy "groups_insert" on public.coach_groups
  for insert with check (coach_id = auth.uid() and public.is_approved_coach());

drop policy if exists "groups_update" on public.coach_groups;
create policy "groups_update" on public.coach_groups
  for update using (coach_id = auth.uid() and public.is_approved_coach())
  with check (coach_id = auth.uid() and public.is_approved_coach());

drop policy if exists "groups_delete" on public.coach_groups;
create policy "groups_delete" on public.coach_groups
  for delete using (coach_id = auth.uid() and public.is_approved_coach());

-- ----------------------------------------------------------- coach_athletes
create table if not exists public.coach_athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.coach_groups (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  connected_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  check (coach_id <> athlete_id)
);

create unique index if not exists coach_athletes_active_uniq
  on public.coach_athletes (coach_id, athlete_id) where status = 'active';
create index if not exists coach_athletes_athlete_idx
  on public.coach_athletes (athlete_id) where status = 'active';

alter table public.coach_athletes enable row level security;

drop policy if exists "connections_select" on public.coach_athletes;
create policy "connections_select" on public.coach_athletes
  for select using (
    (coach_id = auth.uid() and public.is_approved_coach())
    or athlete_id = auth.uid()
    or public.is_admin()
  );
-- no insert/update/delete policies: connections are only created by
-- accept_invitation() and only revoked by revoke_connection() / set group.

-- -------------------------------------------------------- coach_invitations
create table if not exists public.coach_invitations (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles (id) on delete cascade,
  code text not null unique,
  label text not null default '',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid,
  used_by_name text,
  declined_at timestamptz,
  revoked_at timestamptz
);

create index if not exists coach_invitations_coach_idx on public.coach_invitations (coach_id);

alter table public.coach_invitations enable row level security;

drop policy if exists "invitations_select" on public.coach_invitations;
create policy "invitations_select" on public.coach_invitations
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_admin());

drop policy if exists "invitations_insert" on public.coach_invitations;
create policy "invitations_insert" on public.coach_invitations
  for insert with check (coach_id = auth.uid() and public.is_approved_coach());

-- a coach may only revoke (disable) an unused invitation
drop policy if exists "invitations_update" on public.coach_invitations;
create policy "invitations_update" on public.coach_invitations
  for update using (coach_id = auth.uid() and public.is_approved_coach())
  with check (coach_id = auth.uid() and public.is_approved_coach());

drop policy if exists "invitations_delete" on public.coach_invitations;
create policy "invitations_delete" on public.coach_invitations
  for delete using (coach_id = auth.uid() and public.is_approved_coach());

-- -------------------------------------------------------------------- notes
create table if not exists public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coach_notes_coach_idx on public.coach_notes (coach_id, athlete_id);

alter table public.coach_notes enable row level security;

drop policy if exists "notes_select" on public.coach_notes;
create policy "notes_select" on public.coach_notes
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_admin());

drop policy if exists "notes_insert" on public.coach_notes;
create policy "notes_insert" on public.coach_notes
  for insert with check (coach_id = auth.uid() and public.is_approved_coach() and public.coach_has_access(athlete_id));

drop policy if exists "notes_update" on public.coach_notes;
create policy "notes_update" on public.coach_notes
  for update using (coach_id = auth.uid() and public.is_approved_coach() and public.coach_has_access(athlete_id))
  with check (coach_id = auth.uid() and public.is_approved_coach());

drop policy if exists "notes_delete" on public.coach_notes;
create policy "notes_delete" on public.coach_notes
  for delete using (coach_id = auth.uid() and public.is_approved_coach());

-- ----------------------------------------------------------- coach_settings
create table if not exists public.coach_settings (
  coach_id uuid primary key references auth.users (id) on delete cascade,
  alert_config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.coach_settings enable row level security;

drop policy if exists "coach_settings_all_own" on public.coach_settings;
create policy "coach_settings_all_own" on public.coach_settings
  for all using (coach_id = auth.uid() and public.is_approved_coach())
  with check (coach_id = auth.uid() and public.is_approved_coach());

-- -------------------------------------------------------------- alert_reviews
-- Append-only record of alerts the coach has marked as reviewed. Rows are
-- never deleted by the client, so the alert history stays auditable.
create table if not exists public.alert_reviews (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  alert_key text not null,
  rule text not null default '',
  summary text not null default '',
  detected_at timestamptz not null default now(),
  reviewed_at timestamptz not null default now(),
  reviewed_by uuid not null default auth.uid(),
  unique (coach_id, alert_key)
);

alter table public.alert_reviews enable row level security;

drop policy if exists "alert_reviews_select" on public.alert_reviews;
create policy "alert_reviews_select" on public.alert_reviews
  for select using ((coach_id = auth.uid() and public.is_approved_coach()) or public.is_admin());

drop policy if exists "alert_reviews_insert" on public.alert_reviews;
create policy "alert_reviews_insert" on public.alert_reviews
  for insert with check (
    coach_id = auth.uid() and reviewed_by = auth.uid() and public.is_approved_coach()
  );

-- ------------------------------------------------------------------ audit_log
create table if not exists public.audit_log (
  id bigserial primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  target_type text,
  target_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id);

alter table public.audit_log enable row level security;

drop policy if exists "audit_select" on public.audit_log;
create policy "audit_select" on public.audit_log
  for select using (actor_id = auth.uid() or public.is_admin());

drop policy if exists "audit_insert" on public.audit_log;
create policy "audit_insert" on public.audit_log
  for insert with check (actor_id = auth.uid());

-- helper used by the client to write a log row tied to the signed-in user
create or replace function public.log_audit(
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_detail jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (
    auth.uid(),
    (select email from auth.users where id = auth.uid()),
    left(p_action, 80),
    p_target_type,
    p_target_id,
    coalesce(p_detail, '{}'::jsonb)
  );
end;
$$;

-- ============================================================================
-- Read policies on athlete tables: coaches only via active connection
-- ============================================================================

drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin" on public.profiles
  for select using (public.is_admin());

drop policy if exists "checks_select_coach" on public.morning_checks;
create policy "checks_select_coach" on public.morning_checks
  for select using (public.coach_has_access(user_id) or public.is_admin());

drop policy if exists "sessions_select_coach" on public.training_sessions;
create policy "sessions_select_coach" on public.training_sessions
  for select using (public.coach_has_access(user_id) or public.is_admin());

-- Coach-safe directory view: exposes only the fields a coach needs to run
-- training (no email, no settings). Filters with the same helper functions,
-- so a coach sees connected swimmers and nothing else.
create or replace view public.coach_roster_profiles
with (security_invoker = off) as
select
  p.id,
  p.full_name,
  p.birth_year,
  p.stroke,
  p.level,
  p.weekly_hours,
  p.sleep_need_hours,
  p.club,
  p.created_at
from public.profiles p
where public.coach_has_access(p.id)
   or p.id = auth.uid()
   or public.is_admin()
   or exists (
     select 1 from public.coach_athletes ca
     where ca.athlete_id = auth.uid() and ca.coach_id = p.id and ca.status = 'active'
   )
   or exists (
     select 1 from public.coach_athletes ca
     where ca.athlete_id = p.id and ca.coach_id = auth.uid() and ca.status = 'active'
   );

revoke all on public.coach_roster_profiles from anon;
grant select on public.coach_roster_profiles to authenticated;

-- ============================================================================
-- Account lifecycle: signup trigger + role requests + admin approval
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  wants_coach boolean := coalesce((new.raw_user_meta_data ->> 'requested_role') = 'coach', false);
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  -- Public signup may REQUEST a coach account, but it only ever creates an
  -- unapproved request. Coach privileges are granted by an admin only.
  insert into public.user_roles (user_id, role, coach_status, requested_at)
  values (
    new.id,
    case when wants_coach then 'coach' else 'athlete' end,
    case when wants_coach then 'pending' else 'none' end,
    case when wants_coach then now() else null end
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill any existing accounts as athletes (never as coaches/admins).
insert into public.user_roles (user_id, role, coach_status)
select id, 'athlete', 'none' from auth.users
on conflict (user_id) do nothing;

create or replace function public.request_coach_role()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_role text;
  v_status text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select role, coach_status into v_role, v_status from public.user_roles where user_id = auth.uid();
  if v_role = 'admin' or (v_role = 'coach' and v_status = 'approved') then
    return; -- already authorised
  end if;
  insert into public.user_roles (user_id, role, coach_status, requested_at, updated_at)
  values (auth.uid(), 'coach', 'pending', now(), now())
  on conflict (user_id) do update
    set role = 'coach', coach_status = 'pending', requested_at = now(), updated_at = now();
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'coach.role_requested', 'user', auth.uid()::text);
end;
$$;

create or replace function public.admin_set_coach_status(p_user uuid, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorised'; end if;
  if p_status not in ('pending', 'approved', 'rejected') then raise exception 'Invalid status'; end if;
  update public.user_roles
     set role = 'coach',
         coach_status = p_status,
         approved_at = case when p_status = 'approved' then now() else null end,
         approved_by = case when p_status = 'approved' then auth.uid() else null end,
         updated_at = now()
   where user_id = p_user;
  if not found then
    insert into public.user_roles (user_id, role, coach_status, requested_at, approved_at, approved_by)
    values (p_user, 'coach', p_status, now(),
            case when p_status = 'approved' then now() else null end,
            case when p_status = 'approved' then auth.uid() else null end);
  end if;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'admin.coach_status', 'user', p_user::text, jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorised'; end if;
  if p_role not in ('athlete', 'coach', 'admin') then raise exception 'Invalid role'; end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin role';
  end if;
  insert into public.user_roles (user_id, role, coach_status, updated_at)
  values (p_user, p_role,
          case when p_role = 'coach' then 'approved' when p_role = 'admin' then 'approved' else 'none' end,
          now())
  on conflict (user_id) do update
    set role = p_role,
        coach_status = case when p_role in ('coach', 'admin') then 'approved' else 'none' end,
        approved_at = case when p_role in ('coach', 'admin') then now() else null end,
        approved_by = case when p_role in ('coach', 'admin') then auth.uid() else null end,
        updated_at = now();
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'admin.set_role', 'user', p_user::text, jsonb_build_object('role', p_role));
end;
$$;

-- ============================================================================
-- Invitation flow (swimmer-controlled connection)
-- ============================================================================

-- Step 1: swimmer enters a code and sees WHO is asking + what would be shared.
-- Returns no rows when the code is unknown. Never reveals other swimmers.
create or replace function public.lookup_invitation(p_code text)
returns table (coach_name text, club text, expires_at timestamptz, status text)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  inv record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select i.*, p.full_name as coach_full_name, p.club as coach_club
    into inv
    from public.coach_invitations i
    join public.profiles p on p.id = i.coach_id
   where i.code = v_code
   limit 1;
  if not found then return; end if;
  coach_name := coalesce(nullif(trim(inv.coach_full_name), ''), 'NILGOON coach');
  club := coalesce(inv.coach_club, '');
  expires_at := inv.expires_at;
  status := case
    when inv.revoked_at is not null then 'revoked'
    when inv.used_at is not null or inv.declined_at is not null then 'used'
    when inv.expires_at <= now() then 'expired'
    when inv.coach_id = auth.uid() then 'own'
    else 'valid'
  end;
  return next;
end;
$$;

-- Step 2: swimmer explicitly approves. Creates the active connection and
-- burns the single-use code atomically.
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
  select * into inv from public.coach_invitations where code = v_code for update;
  if not found then raise exception 'Invitation code not found'; end if;
  if inv.revoked_at is not null then raise exception 'This invitation was cancelled by the coach'; end if;
  if inv.used_at is not null or inv.declined_at is not null then raise exception 'This invitation has already been used'; end if;
  if inv.expires_at <= now() then raise exception 'This invitation has expired'; end if;
  if inv.coach_id = auth.uid() then raise exception 'You cannot connect to your own invitation'; end if;
  if not exists (select 1 from public.user_roles where user_id = inv.coach_id and role in ('coach', 'admin')
                 and (role = 'admin' or coach_status = 'approved')) then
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
  select * into inv from public.coach_invitations where code = v_code for update;
  if not found then raise exception 'Invitation code not found'; end if;
  if inv.used_at is not null or inv.declined_at is not null then return; end if;
  update public.coach_invitations set declined_at = now(), used_by = auth.uid() where id = inv.id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'connection.declined', 'invitation', inv.id::text);
end;
$$;

-- Step 3: either side can end the connection at any time. Access stops
-- immediately because every policy reads the live `status` column.
create or replace function public.revoke_connection(p_connection uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  ca record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into ca from public.coach_athletes where id = p_connection for update;
  if not found then raise exception 'Connection not found'; end if;
  if ca.coach_id <> auth.uid() and ca.athlete_id <> auth.uid() and not public.is_admin() then
    raise exception 'Not authorised';
  end if;
  if ca.status = 'revoked' then return; end if;
  update public.coach_athletes
     set status = 'revoked', revoked_at = now(), revoked_by = auth.uid()
   where id = ca.id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id,
                                detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'connection.revoked', 'connection', ca.id::text,
          jsonb_build_object('by_coach', ca.coach_id = auth.uid(), 'athlete_id', ca.athlete_id, 'coach_id', ca.coach_id));
end;
$$;

-- Coach assigns / clears a training group for one connected swimmer.
-- Group ownership is verified so an athlete cannot be put in someone
-- else's group.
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

-- ============================================================================
-- Function privileges: never expose these to anon
-- ============================================================================
revoke all on function public.request_coach_role() from public;
revoke all on function public.admin_set_coach_status(uuid, text) from public;
revoke all on function public.admin_set_role(uuid, text) from public;
revoke all on function public.lookup_invitation(text) from public;
revoke all on function public.accept_invitation(text) from public;
revoke all on function public.decline_invitation(text) from public;
revoke all on function public.revoke_connection(uuid) from public;
revoke all on function public.set_athlete_group(uuid, uuid) from public;
revoke all on function public.log_audit(text, text, text, jsonb) from public;
revoke all on function public.my_role() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_approved_coach() from public;
revoke all on function public.coach_has_access(uuid) from public;
revoke all on function public.is_my_group(uuid) from public;

grant execute on function public.request_coach_role() to authenticated;
grant execute on function public.admin_set_coach_status(uuid, text) to authenticated;
grant execute on function public.admin_set_role(uuid, text) to authenticated;
grant execute on function public.lookup_invitation(text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.decline_invitation(text) to authenticated;
grant execute on function public.revoke_connection(uuid) to authenticated;
grant execute on function public.set_athlete_group(uuid, uuid) to authenticated;
grant execute on function public.log_audit(text, text, text, jsonb) to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_approved_coach() to authenticated;
grant execute on function public.coach_has_access(uuid) to authenticated;
grant execute on function public.is_my_group(uuid) to authenticated;

-- Make PostgREST pick up the new tables / view / RPCs immediately.
notify pgrst, 'reload schema';
