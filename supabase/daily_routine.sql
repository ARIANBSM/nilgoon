-- ============================================================================
-- NILGOON — Daily Routine & personal planner
-- Run AFTER supabase/schema.sql (and after owner_control.sql for suspension
-- enforcement). Idempotent.
--
-- Tables
--   routine_days       one row per user per date: the day's ordered activity
--                      slots as JSONB  [{ id, name, time: "HH:MM"|null, status }]
--   routine_templates  reusable named schedules (name + time, no completion state)
--   routine_prefs      per-user display preference (12h / 24h time)
--
-- Security: Row Level Security on every table; a row is readable/writable only
-- by its owner (auth.uid() = user_id). Nobody else — not coaches, not admins,
-- not the Owner — can read another user's routine through the API. When the
-- account-status feature is installed, suspended accounts are blocked by the
-- same restrictive policy used elsewhere.
-- ============================================================================

create table if not exists public.routine_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  activities jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date),
  constraint routine_days_activities_array check (jsonb_typeof(activities) = 'array')
);

create table if not exists public.routine_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  activities jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name),
  constraint routine_templates_activities_array check (jsonb_typeof(activities) = 'array')
);

create table if not exists public.routine_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  time_format text not null default '12h' check (time_format in ('12h', '24h')),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------- RLS
alter table public.routine_days enable row level security;
alter table public.routine_templates enable row level security;
alter table public.routine_prefs enable row level security;

drop policy if exists routine_days_own on public.routine_days;
create policy routine_days_own on public.routine_days
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists routine_templates_own on public.routine_templates;
create policy routine_templates_own on public.routine_templates
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists routine_prefs_own on public.routine_prefs;
create policy routine_prefs_own on public.routine_prefs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Suspension: same restrictive policy as the rest of the schema, only when the
-- owner-control helper exists.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'account_active'
  ) then
    execute 'drop policy if exists account_must_be_active on public.routine_days';
    execute 'create policy account_must_be_active on public.routine_days as restrictive for all to authenticated using (public.account_active()) with check (public.account_active())';
    execute 'drop policy if exists account_must_be_active on public.routine_templates';
    execute 'create policy account_must_be_active on public.routine_templates as restrictive for all to authenticated using (public.account_active()) with check (public.account_active())';
    execute 'drop policy if exists account_must_be_active on public.routine_prefs';
    execute 'create policy account_must_be_active on public.routine_prefs as restrictive for all to authenticated using (public.account_active()) with check (public.account_active())';
  end if;
end $$;

notify pgrst, 'reload schema';
