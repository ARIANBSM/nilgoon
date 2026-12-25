-- ============================================================================
-- NILGOON — Supabase schema, Row Level Security and account helpers
-- Run this once in Supabase Dashboard → SQL Editor → New query → Run.
-- Every table is private per user: auth.uid() = user_id / id.
-- ============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  birth_year integer,
  stroke text not null default 'Freestyle',
  level text not null default 'Club',
  weekly_hours numeric,
  sleep_need_hours numeric not null default 8,
  club text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ------------------------------------------------------------- morning_checks
create table if not exists public.morning_checks (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  sleep_time text not null,
  wake_time text not null,
  sleep_duration_min integer not null default 0,
  sleep_quality smallint not null check (sleep_quality between 1 and 5),
  sleep_disturbance smallint not null check (sleep_disturbance between 1 and 5),
  rhr integer,
  hrv integer,
  fatigue smallint not null check (fatigue between 1 and 10),
  stress smallint not null check (stress between 1 and 10),
  soreness smallint not null check (soreness between 1 and 10),
  mood smallint not null check (mood between 1 and 10),
  motivation smallint not null check (motivation between 1 and 10),
  wellness smallint not null check (wellness between 1 and 10),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

alter table public.morning_checks enable row level security;

drop policy if exists "checks_select_own" on public.morning_checks;
create policy "checks_select_own" on public.morning_checks
  for select using (auth.uid() = user_id);
drop policy if exists "checks_insert_own" on public.morning_checks;
create policy "checks_insert_own" on public.morning_checks
  for insert with check (auth.uid() = user_id);
drop policy if exists "checks_update_own" on public.morning_checks;
create policy "checks_update_own" on public.morning_checks
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "checks_delete_own" on public.morning_checks;
create policy "checks_delete_own" on public.morning_checks
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------- training_sessions
create table if not exists public.training_sessions (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  type text not null,
  duration_min integer not null check (duration_min between 1 and 600),
  rpe smallint not null check (rpe between 1 and 10),
  distance_m integer,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.training_sessions enable row level security;

drop policy if exists "sessions_select_own" on public.training_sessions;
create policy "sessions_select_own" on public.training_sessions
  for select using (auth.uid() = user_id);
drop policy if exists "sessions_insert_own" on public.training_sessions;
create policy "sessions_insert_own" on public.training_sessions
  for insert with check (auth.uid() = user_id);
drop policy if exists "sessions_update_own" on public.training_sessions;
create policy "sessions_update_own" on public.training_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "sessions_delete_own" on public.training_sessions;
create policy "sessions_delete_own" on public.training_sessions
  for delete using (auth.uid() = user_id);

-- -------------------------------------------------------------- user_settings
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'dark' check (theme in ('light', 'dark')),
  unit_distance text not null default 'm' check (unit_distance in ('m', 'yd')),
  ui_rev integer not null default 2,
  motion text not null default 'system' check (motion in ('system', 'reduced')),
  language text not null default 'en' check (language in ('en', 'fa')),
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own" on public.user_settings
  for select using (auth.uid() = user_id);
drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own" on public.user_settings
  for insert with check (auth.uid() = user_id);
drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own" on public.user_settings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- --------------------------------------------- auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ------------------------------------------------------- self-delete account
-- Lets a signed-in user delete their own auth user; cascades to all data.
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_own_account() from public;
grant execute on function public.delete_own_account() to authenticated;
