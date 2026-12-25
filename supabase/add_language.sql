-- ============================================================================
-- NILGOON — interface language preference (English / Persian)
-- Run AFTER supabase/schema.sql. Idempotent — safe to run more than once.
--
-- Adds public.user_settings.language. The app keeps working without it
-- (English default, device preference cached in localStorage); running this
-- lets the choice follow the swimmer to every device they sign in from.
-- Existing rows receive 'en'; nothing else in the table is touched.
-- ============================================================================

alter table public.user_settings
  add column if not exists language text not null default 'en';

alter table public.user_settings
  drop constraint if exists user_settings_language_check;
alter table public.user_settings
  add constraint user_settings_language_check check (language in ('en', 'fa'));

-- The existing row-level security policies (settings_select_own,
-- settings_insert_own, settings_update_own) already scope every read and write
-- to auth.uid() = user_id, so the new column needs no extra policy.

notify pgrst, 'reload schema';
