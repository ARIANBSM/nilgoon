import type {
  GymBodyRegion,
  GymExercise,
  NilgoonData,
  Profile,
  Settings,
  MorningCheck,
  TrainingSession,
  Stroke,
  Level,
  SessionType,
  SwimCategory,
  ISODate,
} from './types';
import { isBodyRegion, isGymFocus, normalizeBodyRegions } from './gymCategories';
import { isMissingMuscleSelectionsColumn, resolveSessionMuscleClassification } from './muscles';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from './storage';
import { isLang } from './i18n/core';
import { t } from './i18n/store';
import { supabase } from './supabase';

/* ---------------------------------------------------------------------------
   Cloud persistence for authenticated users.

   Supabase is the source of truth when auth is enabled. Every query filters
   by the signed-in user_id AND the database enforces RLS (auth.uid() =
   user_id), so one account can never read or write another account's rows.
   Only the public anon key is used here; no service-role key exists client-side.
   --------------------------------------------------------------------------- */

function db() {
  if (!supabase) throw new Error(t('Supabase is not configured'));
  return supabase;
}

type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  birth_year: number | null;
  stroke: string | null;
  level: string | null;
  weekly_hours: number | null;
  sleep_need_hours: number | null;
  club: string | null;
  created_at?: string;
};

type CheckRow = {
  id: string;
  date: string;
  sleep_time: string;
  wake_time: string;
  sleep_duration_min: number;
  sleep_quality: number;
  sleep_disturbance: number;
  rhr: number | null;
  hrv: number | null;
  fatigue: number;
  stress: number;
  soreness: number;
  mood: number;
  motivation: number;
  wellness: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type SessionRow = {
  id: string;
  date: string;
  type: string;
  workout_category: string | null;
  duration_min: number;
  rpe: number;
  distance_m: number | null;
  notes: string | null;
  body_regions: string[] | null;
  muscle_groups: string[] | null;
  /** Added by supabase/muscle_selection_studio.sql. Absent on older databases. */
  muscle_selections?: unknown | null;
  training_focus: string | null;
  secondary_focus: string | null;
  exercise_count: number | null;
  working_sets: number | null;
  exercise_details: GymExercise[] | null;
  created_at: string;
};

/** Gym-specific columns written on every training_sessions row. */
export function gymRowFields(s: TrainingSession) {
  const isGym = s.type === 'Gym';
  const regions = isGym ? normalizeBodyRegions(s.bodyRegions ?? []) : [];
  const { muscleSelections, muscleGroups } = resolveSessionMuscleClassification(
    regions,
    isGym ? s.muscleSelections : [],
    isGym ? s.muscleGroups : [],
  );
  return {
    body_regions: regions,
    muscle_groups: muscleGroups,
    muscle_selections: muscleSelections,
    training_focus: isGym && isGymFocus(s.trainingFocus) ? s.trainingFocus : null,
    secondary_focus:
      isGym && isGymFocus(s.secondaryFocus) && s.secondaryFocus !== s.trainingFocus ? s.secondaryFocus : null,
    exercise_count: isGym ? (s.exerciseCount ?? null) : null,
    working_sets: isGym ? (s.workingSets ?? null) : null,
    exercise_details: isGym
      ? (s.exerciseDetails ?? []).filter((e) => e && typeof e.name === 'string' && e.name.trim().length > 0)
      : [],
  };
}

function muscleSelectionsMigrationError(): Error {
  return new Error(
    t('Specific muscle selections need the Supabase migration (supabase/muscle_selection_studio.sql) before they can sync.'),
  );
}

type SessionUpsertOptions = { onConflict: string; ignoreDuplicates?: boolean };

/**
 * Upsert training_sessions rows. Before the migration, saves with no specific
 * muscles retry without the unknown column. A save containing specific muscles
 * fails loudly instead of silently dropping data.
 */
async function upsertSessionRows(rows: Record<string, unknown>[], options: SessionUpsertOptions): Promise<void> {
  const client = db();
  const { error } = await client.from('training_sessions').upsert(rows, options);
  if (!error) return;
  if (!isMissingMuscleSelectionsColumn(error)) throw error;
  const hasFineSelections = rows.some(
    (row) => Array.isArray(row.muscle_selections) && row.muscle_selections.length > 0,
  );
  if (hasFineSelections) throw muscleSelectionsMigrationError();
  const legacyRows = rows.map((row) => {
    const copy = { ...row };
    delete copy.muscle_selections;
    return copy;
  });
  const retry = await client.from('training_sessions').upsert(legacyRows, options);
  if (retry.error) throw retry.error;
}

type SettingsRow = {
  theme: 'light' | 'dark';
  unit_distance: 'm' | 'yd';
  ui_rev: number;
  motion: 'system' | 'reduced';
  /** Added by supabase/add_language.sql. Absent/null = the user has not chosen a language on the account yet. */
  language?: string | null;
};

/** Load the signed-in user's complete NILGOON dataset. */
export async function loadCloudData(userId: string, email: string): Promise<NilgoonData> {
  const client = db();
  const [profileRes, checksRes, sessionsRes, settingsRes] = await Promise.all([
    client.from('profiles').select('*').eq('id', userId).maybeSingle(),
    client.from('morning_checks').select('*').eq('user_id', userId).order('date', { ascending: false }),
    client.from('training_sessions').select('*').eq('user_id', userId).order('date', { ascending: false }),
    client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (checksRes.error) throw checksRes.error;
  if (sessionsRes.error) throw sessionsRes.error;
  if (settingsRes.error) throw settingsRes.error;

  const pr = profileRes.data as ProfileRow | null;
  const profile: Profile = {
    ...DEFAULT_PROFILE,
    fullName: pr?.full_name ?? '',
    birthYear: pr?.birth_year ?? null,
    stroke: ((pr?.stroke as Stroke) ?? 'Freestyle') as Stroke,
    level: ((pr?.level as Level) ?? 'Club') as Level,
    weeklyHours: pr?.weekly_hours ?? null,
    sleepNeedHours: pr?.sleep_need_hours ?? 8,
    club: pr?.club ?? '',
  };

  const settingsRow = settingsRes.data as SettingsRow | null;
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    theme: settingsRow?.theme ?? 'dark',
    unitDistance: settingsRow?.unit_distance ?? 'm',
    uiRev: settingsRow?.ui_rev ?? 2,
    motion: settingsRow?.motion ?? 'system',
    language: isLang(settingsRow?.language) ? settingsRow.language : undefined,
  };

  const checks: MorningCheck[] = ((checksRes.data as CheckRow[] | null) ?? []).map((r) => ({
    id: r.id,
    date: r.date.slice(0, 10),
    sleepTime: r.sleep_time.slice(0, 5),
    wakeTime: r.wake_time.slice(0, 5),
    sleepDurationMin: r.sleep_duration_min,
    sleepQuality: r.sleep_quality,
    sleepDisturbance: r.sleep_disturbance,
    rhr: r.rhr,
    hrv: r.hrv,
    fatigue: r.fatigue,
    stress: r.stress,
    soreness: r.soreness,
    mood: r.mood,
    motivation: r.motivation,
    wellness: r.wellness,
    notes: r.notes ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const sessions: TrainingSession[] = ((sessionsRes.data as SessionRow[] | null) ?? []).map((r) => {
    const bodyRegions = r.type === 'Gym'
      ? (((r.body_regions ?? []) as unknown[]).filter(isBodyRegion) as GymBodyRegion[])
      : [];
    const classification = r.type === 'Gym'
      ? resolveSessionMuscleClassification(bodyRegions, r.muscle_selections, r.muscle_groups)
      : { muscleSelections: [], muscleGroups: [] };
    return {
      id: r.id,
      date: r.date.slice(0, 10),
      type: r.type as SessionType,
      workoutCategory: (r.workout_category as SwimCategory | null) ?? null,
      durationMin: r.duration_min,
      rpe: r.rpe,
      distanceM: r.distance_m,
      notes: r.notes ?? '',
      bodyRegions,
      muscleGroups: classification.muscleGroups,
      muscleSelections: classification.muscleSelections,
      trainingFocus: isGymFocus(r.training_focus) ? r.training_focus : null,
      secondaryFocus: isGymFocus(r.secondary_focus) ? r.secondary_focus : null,
      exerciseCount: r.exercise_count ?? null,
      workingSets: r.working_sets ?? null,
      exerciseDetails: Array.isArray(r.exercise_details) ? r.exercise_details : [],
      createdAt: r.created_at,
    };
  });

  // Make sure the account has a profile row with the auth email if missing.
  if (!pr) {
    await client.from('profiles').upsert({ id: userId, full_name: '', email }, { onConflict: 'id' });
  }

  return { schema: 1, profile, checks, sessions, settings };
}

export async function saveProfileRow(userId: string, profile: Profile, email: string): Promise<void> {
  const { error } = await db().from('profiles').upsert(
    {
      id: userId,
      email,
      full_name: profile.fullName,
      birth_year: profile.birthYear,
      stroke: profile.stroke,
      level: profile.level,
      weekly_hours: profile.weeklyHours,
      sleep_need_hours: profile.sleepNeedHours,
      club: profile.club ?? '',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (error) throw error;
}

export async function saveSettingsRow(userId: string, settings: Settings): Promise<void> {
  const { error } = await db().from('user_settings').upsert(
    {
      user_id: userId,
      theme: settings.theme,
      unit_distance: settings.unitDistance,
      ui_rev: settings.uiRev ?? 2,
      motion: settings.motion ?? 'system',
      // `language` is written only by saveLanguageRow so a theme change can never reset it.
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
}

/** Save ONLY the interface language on the account, leaving every other setting untouched. */
export async function saveLanguageRow(userId: string, language: 'en' | 'fa'): Promise<void> {
  const { error } = await db().from('user_settings').upsert(
    {
      user_id: userId,
      language,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
}

export async function saveCheckRow(userId: string, check: MorningCheck): Promise<void> {
  const { error } = await db().from('morning_checks').upsert(
    {
      id: check.id,
      user_id: userId,
      date: check.date,
      sleep_time: check.sleepTime,
      wake_time: check.wakeTime,
      sleep_duration_min: check.sleepDurationMin,
      sleep_quality: check.sleepQuality,
      sleep_disturbance: check.sleepDisturbance,
      rhr: check.rhr,
      hrv: check.hrv,
      fatigue: check.fatigue,
      stress: check.stress,
      soreness: check.soreness,
      mood: check.mood,
      motivation: check.motivation,
      wellness: check.wellness,
      notes: check.notes ?? '',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,date' },
  );
  if (error) throw error;
}

export async function deleteCheckRow(userId: string, id: string): Promise<void> {
  const { data, error } = await db()
    .from('morning_checks')
    .delete()
    .eq('user_id', userId)
    .eq('id', id)
    .select('id');
  if (error) throw error;
  // A locked check-in matches zero rows without an error — treat that as a failed delete.
  if (!data || data.length === 0) throw new Error(t('The check-in was not deleted (it may be locked)'));
}

export async function saveSessionRow(userId: string, session: TrainingSession): Promise<void> {
  await upsertSessionRows(
    [
      {
        id: session.id,
        user_id: userId,
        date: session.date,
        type: session.type,
        workout_category: session.type === 'Pool' ? (session.workoutCategory ?? null) : null,
        duration_min: session.durationMin,
        rpe: session.rpe,
        distance_m: session.distanceM,
        notes: session.notes ?? '',
        ...gymRowFields(session),
      },
    ],
    { onConflict: 'id' },
  );
}

export async function deleteSessionRow(userId: string, id: string): Promise<void> {
  const { data, error } = await db()
    .from('training_sessions')
    .delete()
    .eq('user_id', userId)
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error(t('The session was not deleted'));
}

/** Explicit, user-approved import of legacy localStorage records. */
export async function importLocalData(userId: string, email: string, data: NilgoonData): Promise<void> {
  const client = db();
  await saveProfileRow(userId, data.profile, email);
  await saveSettingsRow(userId, data.settings);
  if (data.checks.length) {
    const rows = data.checks.map((c) => ({
      id: c.id,
      user_id: userId,
      date: c.date as ISODate,
      sleep_time: c.sleepTime,
      wake_time: c.wakeTime,
      sleep_duration_min: c.sleepDurationMin,
      sleep_quality: c.sleepQuality,
      sleep_disturbance: c.sleepDisturbance,
      rhr: c.rhr,
      hrv: c.hrv,
      fatigue: c.fatigue,
      stress: c.stress,
      soreness: c.soreness,
      mood: c.mood,
      motivation: c.motivation,
      wellness: c.wellness,
      notes: c.notes ?? '',
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    }));
    const { error } = await client.from('morning_checks').upsert(rows, { onConflict: 'user_id,date' });
    if (error) throw error;
  }
  if (data.sessions.length) {
    const rows = data.sessions.map((s) => ({
      id: s.id,
      user_id: userId,
      date: s.date,
      type: s.type,
      workout_category: s.type === 'Pool' ? (s.workoutCategory ?? null) : null,
      duration_min: s.durationMin,
      rpe: s.rpe,
      distance_m: s.distanceM,
      notes: s.notes ?? '',
      ...gymRowFields(s),
      created_at: s.createdAt,
    }));
    await upsertSessionRows(rows, { onConflict: 'id' });
  }
}

export async function deleteOwnAccount(): Promise<void> {
  const { error } = await db().rpc('delete_own_account');
  if (error) throw error;
}

/** Backup restore: insert only rows missing from the account, never overwrite existing records. */
export async function restoreMissingRows(userId: string, checks: MorningCheck[], sessions: TrainingSession[]): Promise<void> {
  const client = db();
  if (checks.length) {
    const rows = checks.map((c) => ({
      id: c.id,
      user_id: userId,
      date: c.date as ISODate,
      sleep_time: c.sleepTime,
      wake_time: c.wakeTime,
      sleep_duration_min: c.sleepDurationMin,
      sleep_quality: c.sleepQuality,
      sleep_disturbance: c.sleepDisturbance,
      rhr: c.rhr,
      hrv: c.hrv,
      fatigue: c.fatigue,
      stress: c.stress,
      soreness: c.soreness,
      mood: c.mood,
      motivation: c.motivation,
      wellness: c.wellness,
      notes: c.notes ?? '',
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    }));
    // on conflict: UPDATE is refused for check-ins older than 10 minutes by RLS.
    const { error } = await client.from('morning_checks').upsert(rows, { onConflict: 'user_id,date', ignoreDuplicates: true });
    if (error) throw error;
  }
  if (sessions.length) {
    const rows = sessions.map((s) => ({
      id: s.id,
      user_id: userId,
      date: s.date,
      type: s.type,
      workout_category: s.type === 'Pool' ? (s.workoutCategory ?? null) : null,
      duration_min: s.durationMin,
      rpe: s.rpe,
      distance_m: s.distanceM,
      notes: s.notes ?? '',
      ...gymRowFields(s),
      created_at: s.createdAt,
    }));
    await upsertSessionRows(rows, { onConflict: 'id', ignoreDuplicates: true });
  }
}

/** Remove every check-in and session row that belongs to this user. */
export async function wipeUserRecords(_userId: string): Promise<void> {
  // A single SECURITY DEFINER function clears the user's own rows, including
  // Morning Checks locked by the 10-minute RLS rule. It scopes on auth.uid(),
  // so it can never touch another account.
  const { error } = await db().rpc('wipe_own_records');
  if (error) throw error;
}
