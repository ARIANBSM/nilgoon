-- ============================================================================
-- NILGOON — Morning Check edit lock (10-minute window)
-- Run AFTER supabase/schema.sql + supabase/owner_control.sql. Idempotent.
--
-- A morning check-in can be updated or deleted only within 10 minutes of being
-- submitted. After that it becomes a permanent record: RLS lets the athlete
-- keep reading it, but UPDATE / DELETE silently match no rows (and an upsert
-- conflict is refused). Service-side maintenance (account deletion, owner
-- tools) uses SECURITY DEFINER functions and is unaffected.
-- ============================================================================

drop policy if exists "checks_update_own" on public.morning_checks;
create policy "checks_update_own" on public.morning_checks
  for update to authenticated
  using (auth.uid() = user_id and created_at > now() - interval '10 minutes')
  with check (auth.uid() = user_id and created_at > now() - interval '10 minutes');

drop policy if exists "checks_delete_own" on public.morning_checks;
create policy "checks_delete_own" on public.morning_checks
  for delete to authenticated
  using (auth.uid() = user_id and created_at > now() - interval '10 minutes');

notify pgrst, 'reload schema';
