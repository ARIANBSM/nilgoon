-- ============================================================================
-- NILGOON — Admin access codes (Owner-issued, single-use, expiring)
-- Run AFTER supabase/owner_control.sql. Idempotent.
--
-- Mirrors coach_access_codes for the read-only Admin console:
--   · only the verified Owner can create / list / revoke codes
--   · a code is single-use, expires (1–90 days) and can be cancelled
--   · redeem_admin_access_code() is the ONLY non-Owner path that can turn an
--     athlete account into an Admin — and it requires a valid code created by
--     the Owner. It never grants Owner.
--   · every create / redeem / revoke writes an audit_log row.
-- ============================================================================

create table if not exists public.admin_access_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid,
  used_by_email text,
  revoked_at timestamptz
);

create index if not exists admin_access_codes_created_idx
  on public.admin_access_codes (created_at desc);

alter table public.admin_access_codes enable row level security;

drop policy if exists admin_access_codes_owner on public.admin_access_codes;
create policy admin_access_codes_owner on public.admin_access_codes
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists account_must_be_active on public.admin_access_codes;
create policy account_must_be_active on public.admin_access_codes
  as restrictive for all to authenticated
  using (public.account_active())
  with check (public.account_active());

-- ------------------------------------------------------------ Owner RPCs

create or replace function public.owner_create_admin_code(p_label text default '', p_days integer default 7)
returns setof public.admin_access_codes
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_code text;
  v_id uuid;
  v_exp timestamptz;
  v_days integer := greatest(1, least(90, coalesce(p_days, 7)));
  attempts integer := 0;
begin
  if not public.is_owner() then
    raise exception 'Only the verified Owner can create admin access codes';
  end if;
  v_exp := now() + (v_days || ' days')::interval;

  loop
    attempts := attempts + 1;
    v_code := upper(replace(gen_random_uuid()::text, '-', ''));
    v_code := 'ADM-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    begin
      insert into public.admin_access_codes (code, label, created_by, expires_at)
      values (v_code, coalesce(btrim(p_label), ''), auth.uid(), v_exp)
      returning admin_access_codes.id into v_id;
      exit;
    exception when unique_violation then
      if attempts >= 8 then
        raise exception 'Could not generate a unique admin code';
      end if;
    end;
  end loop;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, new_state, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'owner.admin_code_created', 'admin_code', v_id::text, 'active',
          jsonb_build_object('label', coalesce(btrim(p_label), ''), 'expires_at', v_exp));

  return query select c.* from public.admin_access_codes c where c.id = v_id;
end;
$$;

create or replace function public.owner_list_admin_codes()
returns setof public.admin_access_codes
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the verified Owner can view admin access codes';
  end if;
  return query
    select c.* from public.admin_access_codes c
    order by c.created_at desc
    limit 100;
end;
$$;

create or replace function public.owner_revoke_admin_code(p_id uuid)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  c record;
begin
  if not public.is_owner() then
    raise exception 'Only the verified Owner can cancel admin access codes';
  end if;
  select * into c from public.admin_access_codes where id = p_id for update;
  if not found then raise exception 'Code not found'; end if;
  if c.used_at is not null then raise exception 'This code has already been used'; end if;
  update public.admin_access_codes set revoked_at = now() where id = p_id;
  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id, detail)
  values (auth.uid(), (select email from auth.users where id = auth.uid()),
          'owner.admin_code_revoked', 'admin_code', p_id::text,
          jsonb_build_object('label', c.label));
end;
$$;

-- ------------------------------------------------------------- Redemption

create or replace function public.redeem_admin_access_code(p_code text)
returns text
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  c record;
  ur record;
  v_email text;
  v_prev text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not public.account_active() then raise exception 'Account is suspended'; end if;
  if v_code = '' then raise exception 'Enter an admin access code'; end if;

  select * into c from public.admin_access_codes where code = v_code for update;
  if not found then raise exception 'Admin access code not found'; end if;
  if c.revoked_at is not null then raise exception 'This code was cancelled by the Owner'; end if;
  if c.used_at is not null then raise exception 'This code has already been used'; end if;
  if c.expires_at <= now() then raise exception 'This code has expired'; end if;

  select role, coach_status into ur from public.user_roles where user_id = auth.uid() for update;
  v_prev := coalesce(ur.role, 'athlete');
  if v_prev = 'owner' then
    raise exception 'The Owner already has full access';
  end if;
  if v_prev = 'admin' then
    raise exception 'This account already has admin access';
  end if;
  if v_prev = 'coach' then
    raise exception 'Coach accounts must be changed by the Owner in the Owner panel';
  end if;

  select email into v_email from auth.users where id = auth.uid();

  insert into public.user_roles (user_id, role, coach_status, approved_at, approved_by,
                                 role_updated_at, role_updated_by, updated_at)
  values (auth.uid(), 'admin', 'none', now(), c.created_by, now(), c.created_by, now())
  on conflict (user_id) do update
    set role = 'admin',
        coach_status = 'none',
        approved_at = now(),
        approved_by = c.created_by,
        role_updated_at = now(),
        role_updated_by = c.created_by,
        updated_at = now();

  update public.admin_access_codes
     set used_at = now(), used_by = auth.uid(), used_by_email = v_email
   where id = c.id;

  insert into public.audit_log (actor_id, actor_email, action, target_type, target_id,
                                previous_state, new_state, detail)
  values (auth.uid(), v_email, 'owner.admin_code_redeemed', 'user', auth.uid()::text,
          v_prev, 'admin',
          jsonb_build_object('code_id', c.id, 'label', c.label, 'created_by', c.created_by));

  return 'admin';
end;
$$;

-- -------------------------------------------------------------- privileges
revoke all on function public.owner_create_admin_code(text, integer) from public, anon;
revoke all on function public.owner_list_admin_codes() from public, anon;
revoke all on function public.owner_revoke_admin_code(uuid) from public, anon;
revoke all on function public.redeem_admin_access_code(text) from public, anon;

grant execute on function public.owner_create_admin_code(text, integer) to authenticated;
grant execute on function public.owner_list_admin_codes() to authenticated;
grant execute on function public.owner_revoke_admin_code(uuid) to authenticated;
grant execute on function public.redeem_admin_access_code(text) to authenticated;

notify pgrst, 'reload schema';
