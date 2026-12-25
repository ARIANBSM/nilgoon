-- ============================================================================
-- NILGOON — Muscle Selection Studio: fine-grained specific muscles
-- Run AFTER supabase/schema.sql, training_categories.sql and gym_classification.sql.
-- Idempotent; safe to run more than once.
--
-- Adds:
--   training_sessions.muscle_selections jsonb not null default '[]'
--     Array of { "id": "<stable region id>", "role": "primary" | "secondary" }.
--     Display names are never stored; the app resolves them in English/Persian.
--     The legacy coarse muscle_groups column stays in sync and remains populated
--     by the app for analytics, filters, CSV and coach views.
--
-- Also refreshes training_sessions_gym_only_check so non-Gym rows must keep
-- muscle_selections empty, and adds a GIN index for containment queries.
-- Training Load is untouched (still duration_min × rpe in the app).
-- ============================================================================

alter table public.training_sessions
  add column if not exists muscle_selections jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_muscle_selections_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_muscle_selections_check
      check (jsonb_typeof(muscle_selections) = 'array');
  end if;

  -- Replace the earlier Gym-only guard so it understands the new column.
  alter table public.training_sessions
    drop constraint if exists training_sessions_gym_only_check;

  alter table public.training_sessions
    add constraint training_sessions_gym_only_check
    check (
      type = 'Gym'
      or (
        body_regions = '{}'::text[]
        and muscle_groups = '{}'::text[]
        and muscle_selections = '[]'::jsonb
        and training_focus is null
        and secondary_focus is null
        and exercise_count is null
        and working_sets is null
        and exercise_details = '[]'::jsonb
      )
    );
end $$;

create index if not exists training_sessions_gym_muscles_idx
  on public.training_sessions using gin (muscle_selections)
  where type = 'Gym';

-- RLS is unchanged: athletes own their rows, coaches keep read-only SELECT on
-- connected swimmers. The public API schema cache is reloaded below.
notify pgrst, 'reload schema';
