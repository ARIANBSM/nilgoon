-- ============================================================================
-- NILGOON — Training Report workout category (Pool sessions)
-- Run AFTER supabase/schema.sql. Idempotent.
--
-- Adds an additional classification column to training_sessions.
-- It does NOT change training load: session load remains duration_min × rpe,
-- computed in the app exactly as before (src/lib/utils.ts sessionLoad()).
-- Gym / Dryland rows and legacy Pool rows keep workout_category = null
-- (shown as "Uncategorized" for old Pool sessions).
-- ============================================================================

alter table public.training_sessions
  add column if not exists workout_category text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_workout_category_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_workout_category_check
      check (
        workout_category is null
        or workout_category in (
          'Aerobic / Endurance',
          'Threshold',
          'Sprint / Speed',
          'Technique / Skills',
          'Race Simulation',
          'Recovery'
        )
      );
  end if;
end $$;

-- Only Pool sessions may carry a swimming category.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_category_pool_only'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_category_pool_only
      check (
        workout_category is null
        or type in ('Pool', 'Competition', 'Recovery')
      );
  end if;
end $$;

notify pgrst, 'reload schema';
