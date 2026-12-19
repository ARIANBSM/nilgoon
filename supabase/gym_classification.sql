-- ============================================================================
-- NILGOON — Gym training classification
-- Run AFTER supabase/schema.sql (and training_categories.sql). Idempotent.
--
-- Adds structured Gym-only classification fields to training_sessions:
--   body_regions      upper_body | lower_body | core | full_body
--   muscle_groups     chest | back | shoulders | biceps | triceps | forearms |
--                     quadriceps | hamstrings | glutes | calves |
--                     abs | obliques | lower_back
--   training_focus    explosive_power | strength | hypertrophy |
--                     muscular_endurance | circuit_conditioning | general_standard
--   secondary_focus   same enumeration as training_focus (optional)
--   exercise_count    optional total exercises
--   working_sets      optional total working sets
--   exercise_details  optional structured list of exercises (jsonb array)
--
-- Training Load is NOT touched: it remains duration_min × rpe computed in the
-- app (src/lib/utils.ts sessionLoad()). These columns are classification
-- metadata only. Older rows keep '{}' / null / '[]' and render as Unclassified.
-- ============================================================================

alter table public.training_sessions
  add column if not exists body_regions text[] not null default '{}',
  add column if not exists muscle_groups text[] not null default '{}',
  add column if not exists training_focus text,
  add column if not exists secondary_focus text,
  add column if not exists exercise_count integer,
  add column if not exists working_sets integer,
  add column if not exists exercise_details jsonb not null default '[]'::jsonb;

do $$
begin
  -- Body regions: controlled enumeration, no duplicates.
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_body_regions_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_body_regions_check
      check (
        body_regions <@ array['upper_body','lower_body','core','full_body']::text[]
      );
  end if;

  -- Muscle groups: controlled enumeration, no duplicates.
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_muscle_groups_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_muscle_groups_check
      check (
        muscle_groups <@ array[
          'chest','back','shoulders','biceps','triceps','forearms',
          'quadriceps','hamstrings','glutes','calves',
          'abs','obliques','lower_back'
        ]::text[]
      );
  end if;

  -- Training focus enumeration.
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_training_focus_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_training_focus_check
      check (
        training_focus is null
        or training_focus in (
          'explosive_power','strength','hypertrophy',
          'muscular_endurance','circuit_conditioning','general_standard'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_secondary_focus_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_secondary_focus_check
      check (
        secondary_focus is null
        or secondary_focus in (
          'explosive_power','strength','hypertrophy',
          'muscular_endurance','circuit_conditioning','general_standard'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_focus_distinct_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_focus_distinct_check
      check (secondary_focus is null or training_focus is null or secondary_focus <> training_focus);
  end if;

  -- Exercise metadata ranges.
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_exercise_count_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_exercise_count_check
      check (exercise_count is null or (exercise_count >= 0 and exercise_count <= 100));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_working_sets_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_working_sets_check
      check (working_sets is null or (working_sets >= 0 and working_sets <= 400));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_exercise_details_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_exercise_details_check
      check (jsonb_typeof(exercise_details) = 'array');
  end if;

  -- Gym classification only applies to Gym sessions. Pool / Dryland rows must
  -- leave every Gym-specific field empty so the two branches stay separate.
  if not exists (
    select 1 from pg_constraint
     where conname = 'training_sessions_gym_only_check'
       and conrelid = 'public.training_sessions'::regclass
  ) then
    alter table public.training_sessions
      add constraint training_sessions_gym_only_check
      check (
        type = 'Gym'
        or (
          body_regions = '{}'::text[]
          and muscle_groups = '{}'::text[]
          and training_focus is null
          and secondary_focus is null
          and exercise_count is null
          and working_sets is null
          and exercise_details = '[]'::jsonb
        )
      );
  end if;
end $$;

create index if not exists training_sessions_gym_focus_idx
  on public.training_sessions (user_id, training_focus)
  where type = 'Gym';

create index if not exists training_sessions_gym_regions_idx
  on public.training_sessions using gin (body_regions)
  where type = 'Gym';

-- RLS is intentionally unchanged: athletes own their rows (sessions_*_own),
-- coaches only receive SELECT on connected swimmers through the existing
-- read-only policy. No coach UPDATE policy is added — coach dashboards can
-- never modify an athlete's original submission.

notify pgrst, 'reload schema';
