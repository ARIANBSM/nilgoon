-- ============================================================================
-- NILGOON — "Delete all stored records" (wipe_own_records RPC)
-- Run AFTER supabase/schema.sql + morning_check_lock.sql. Idempotent.
--
-- Morning Checks are locked for edit/delete 10 minutes after submission, so a
-- plain client DELETE cannot clear them. This SECURITY DEFINER function clears
-- every morning check and training session owned by the signed-in account.
-- It scopes on auth.uid() and cannot touch another account's rows.
-- ============================================================================

create or replace function public.wipe_own_records()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from public.morning_checks where user_id = uid;
  delete from public.training_sessions where user_id = uid;
end;
$$;

revoke all on function public.wipe_own_records() from public;
revoke all on function public.wipe_own_records() from anon;
grant execute on function public.wipe_own_records() to authenticated;

notify pgrst, 'reload schema';
