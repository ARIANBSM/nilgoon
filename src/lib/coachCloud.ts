import type {
  GymBodyRegion,
  GymExercise,
  ISODate,
  MorningCheck,
  SessionType,
  SwimCategory,
  Stroke,
  Level,
  TrainingSession,
} from './types';
import { isBodyRegion, isGymFocus } from './gymCategories';
import { isMissingMuscleSelectionsColumn, resolveSessionMuscleClassification } from './muscles';
import type { AlertConfig } from './coachInsights';
import { t } from './i18n/store';
import { supabase } from './supabase';

/* ---------------------------------------------------------------------------
   Coach-side data access. Everything here goes through the public anon key
   and Supabase RLS: the database (not this file) decides who can read what.
   Writes that change relationships use the SECURITY DEFINER RPCs created in
   supabase/coach_dashboard.sql.
   --------------------------------------------------------------------------- */

function client() {
  if (!supabase) throw new Error(t('Supabase is not configured'));
  return supabase;
}

type Err = { message: string } | null;

async function fetchPaged<T>(
  run: (from: number, to: number) => PromiseLike<{ data: unknown; error: Err }>,
): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let from = 0; from < 100000; from += page) {
    const { data, error } = await run(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

/* ---------------------------------------------------------------- types */

export interface ConnectionRow {
  id: string;
  coach_id: string;
  athlete_id: string;
  group_id: string | null;
  status: 'active' | 'revoked';
  connected_at: string;
  revoked_at?: string | null;
}

export interface RosterProfileRow {
  id: string;
  full_name: string | null;
  birth_year: number | null;
  stroke: string | null;
  level: string | null;
  weekly_hours: number | null;
  sleep_need_hours: number | null;
  club: string | null;
}

export interface GroupRow {
  id: string;
  coach_id: string;
  name: string;
  created_at: string;
}

export interface InvitationRow {
  id: string;
  coach_id: string;
  code: string;
  label: string;
  expires_at: string;
  created_at: string;
  used_at: string | null;
  used_by: string | null;
  used_by_name: string | null;
  declined_at: string | null;
  revoked_at: string | null;
}

export interface NoteRow {
  id: string;
  coach_id: string;
  athlete_id: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface AlertReviewRow {
  id: string;
  coach_id: string;
  athlete_id: string;
  alert_key: string;
  rule: string;
  summary: string;
  detected_at: string;
  reviewed_at: string;
}

export interface InvitationLookup {
  coach_name: string;
  club: string;
  expires_at: string;
  status: 'valid' | 'expired' | 'used' | 'revoked' | 'own';
}

type CheckRow = {
  id: string;
  user_id: string;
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
  user_id: string;
  date: string;
  type: string;
  workout_category: string | null;
  duration_min: number;
  rpe: number;
  distance_m: number | null;
  notes: string | null;
  body_regions: string[] | null;
  muscle_groups: string[] | null;
  /** Added by supabase/muscle_selection_studio.sql; absent on older databases. */
  muscle_selections?: unknown | null;
  training_focus: string | null;
  secondary_focus: string | null;
  exercise_count: number | null;
  working_sets: number | null;
  exercise_details: GymExercise[] | null;
  created_at: string;
};

export function mapCheckRow(r: CheckRow): MorningCheck {
  return {
    id: r.id,
    date: r.date.slice(0, 10) as ISODate,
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
  };
}

export function mapSessionRow(r: SessionRow): TrainingSession {
  const bodyRegions = r.type === 'Gym'
    ? (((r.body_regions ?? []) as unknown[]).filter(isBodyRegion) as GymBodyRegion[])
    : [];
  const classification = r.type === 'Gym'
    ? resolveSessionMuscleClassification(bodyRegions, r.muscle_selections, r.muscle_groups)
    : { muscleSelections: [], muscleGroups: [] };
  return {
    id: r.id,
    date: r.date.slice(0, 10) as ISODate,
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
}

/* ----------------------------------------------------------- coach reads */

export async function loadConnections(coachId: string): Promise<ConnectionRow[]> {
  return fetchPaged<ConnectionRow>((from, to) =>
    client()
      .from('coach_athletes')
      .select('id, coach_id, athlete_id, group_id, status, connected_at, revoked_at')
      .eq('coach_id', coachId)
      .order('connected_at', { ascending: false })
      .range(from, to),
  );
}

export async function loadRosterProfiles(ids: string[]): Promise<RosterProfileRow[]> {
  if (!ids.length) return [];
  const out: RosterProfileRow[] = [];
  for (let i = 0; i < ids.length; i += 25) {
    const chunk = ids.slice(i, i + 25);
    const { data, error } = await client()
      .from('coach_roster_profiles')
      .select('id, full_name, birth_year, stroke, level, weekly_hours, sleep_need_hours, club')
      .in('id', chunk);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as RosterProfileRow[]));
  }
  return out;
}

export async function loadAthleteChecks(ids: string[], since?: ISODate): Promise<Record<string, MorningCheck[]>> {
  const out: Record<string, MorningCheck[]> = {};
  if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 25) {
    const chunk = ids.slice(i, i + 25);
    const rows = await fetchPaged<CheckRow>((from, to) => {
      let q = client()
        .from('morning_checks')
        .select(
          'id, user_id, date, sleep_time, wake_time, sleep_duration_min, sleep_quality, sleep_disturbance, rhr, hrv, fatigue, stress, soreness, mood, motivation, wellness, notes, created_at, updated_at',
        )
        .in('user_id', chunk);
      if (since) q = q.gte('date', since);
      return q.order('date', { ascending: true }).order('id', { ascending: true }).range(from, to);
    });
    for (const r of rows) {
      (out[r.user_id] ??= []).push(mapCheckRow(r));
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

export async function loadAthleteSessions(ids: string[], since?: ISODate): Promise<Record<string, TrainingSession[]>> {
  const out: Record<string, TrainingSession[]> = {};
  if (!ids.length) return out;
  const baseColumns =
    'id, user_id, date, type, workout_category, duration_min, rpe, distance_m, notes, body_regions, muscle_groups, training_focus, secondary_focus, exercise_count, working_sets, exercise_details, created_at';
  for (let i = 0; i < ids.length; i += 25) {
    const chunk = ids.slice(i, i + 25);
    const loadChunk = (columns: string) =>
      fetchPaged<SessionRow>((from, to) => {
        let q = client()
          .from('training_sessions')
          .select(columns)
          .in('user_id', chunk);
        if (since) q = q.gte('date', since);
        return q.order('date', { ascending: true }).range(from, to);
      });
    let rows: SessionRow[];
    try {
      rows = await loadChunk(`${baseColumns}, muscle_selections`);
    } catch (err) {
      if (!isMissingMuscleSelectionsColumn(err)) throw err;
      // Before supabase/muscle_selection_studio.sql: keep the coach view working.
      rows = await loadChunk(baseColumns);
    }
    for (const r of rows) {
      (out[r.user_id] ??= []).push(mapSessionRow(r));
    }
  }
  return out;
}

export async function loadGroups(coachId: string): Promise<GroupRow[]> {
  const { data, error } = await client()
    .from('coach_groups')
    .select('id, coach_id, name, created_at')
    .eq('coach_id', coachId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupRow[];
}

export async function createGroup(coachId: string, name: string): Promise<GroupRow> {
  const { data, error } = await client()
    .from('coach_groups')
    .insert({ coach_id: coachId, name: name.trim() })
    .select('id, coach_id, name, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data as GroupRow;
}

export async function renameGroup(id: string, name: string): Promise<void> {
  const { error } = await client().from('coach_groups').update({ name: name.trim() }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteGroup(id: string): Promise<void> {
  const { error } = await client().from('coach_groups').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function loadInvitations(coachId: string): Promise<InvitationRow[]> {
  const { data, error } = await client()
    .from('coach_invitations')
    .select('id, coach_id, code, label, expires_at, created_at, used_at, used_by, used_by_name, declined_at, revoked_at')
    .eq('coach_id', coachId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as InvitationRow[];
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

export async function createInvitation(
  coachId: string,
  label: string,
  expiresAt: string,
): Promise<InvitationRow> {
  const c = client();
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateInviteCode();
    const { data, error } = await c
      .from('coach_invitations')
      .insert({ coach_id: coachId, code, label: label.trim(), expires_at: expiresAt })
      .select('id, coach_id, code, label, expires_at, created_at, used_at, used_by, used_by_name, declined_at, revoked_at')
      .single();
    if (!error) return data as InvitationRow;
    if (!/duplicate|unique/i.test(error.message)) throw new Error(error.message);
  }
  throw new Error(t('Could not generate a unique invitation code'));
}

export async function revokeInvitation(id: string): Promise<void> {
  const { error } = await client().from('coach_invitations').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function loadNotes(coachId: string): Promise<NoteRow[]> {
  const { data, error } = await client()
    .from('coach_notes')
    .select('id, coach_id, athlete_id, title, body, created_at, updated_at')
    .eq('coach_id', coachId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as NoteRow[];
}

export async function createNote(
  coachId: string,
  athleteId: string,
  title: string,
  body: string,
): Promise<NoteRow> {
  const { data, error } = await client()
    .from('coach_notes')
    .insert({ coach_id: coachId, athlete_id: athleteId, title: title.trim(), body })
    .select('id, coach_id, athlete_id, title, body, created_at, updated_at')
    .single();
  if (error) throw new Error(error.message);
  return data as NoteRow;
}

export async function updateNote(id: string, title: string, body: string): Promise<NoteRow> {
  const { data, error } = await client()
    .from('coach_notes')
    .update({ title: title.trim(), body, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, coach_id, athlete_id, title, body, created_at, updated_at')
    .single();
  if (error) throw new Error(error.message);
  return data as NoteRow;
}

export async function deleteNote(id: string): Promise<void> {
  const { error } = await client().from('coach_notes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function loadAlertReviews(coachId: string): Promise<AlertReviewRow[]> {
  const { data, error } = await client()
    .from('alert_reviews')
    .select('id, coach_id, athlete_id, alert_key, rule, summary, detected_at, reviewed_at')
    .eq('coach_id', coachId)
    .order('reviewed_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  return (data ?? []) as AlertReviewRow[];
}

export async function markAlertReviewed(
  coachId: string,
  athleteId: string,
  key: string,
  rule: string,
  summary: string,
  detectedAt: string,
): Promise<AlertReviewRow> {
  const { data, error } = await client()
    .from('alert_reviews')
    .upsert(
      {
        coach_id: coachId,
        athlete_id: athleteId,
        alert_key: key,
        rule,
        summary,
        detected_at: detectedAt,
        reviewed_at: new Date().toISOString(),
        reviewed_by: coachId,
      },
      { onConflict: 'coach_id,alert_key', ignoreDuplicates: true },
    )
    .select('id, coach_id, athlete_id, alert_key, rule, summary, detected_at, reviewed_at')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return data as AlertReviewRow;
  // already reviewed earlier — return the stored row
  const { data: existing, error: err2 } = await client()
    .from('alert_reviews')
    .select('id, coach_id, athlete_id, alert_key, rule, summary, detected_at, reviewed_at')
    .eq('coach_id', coachId)
    .eq('alert_key', key)
    .maybeSingle();
  if (err2) throw new Error(err2.message);
  if (!existing) throw new Error(t('Could not save review'));
  return existing as AlertReviewRow;
}

export async function loadCoachAlertConfig(coachId: string): Promise<Partial<AlertConfig>> {
  const { data, error } = await client()
    .from('coach_settings')
    .select('alert_config')
    .eq('coach_id', coachId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return ((data?.alert_config as Partial<AlertConfig>) ?? {}) as Partial<AlertConfig>;
}

export async function saveCoachAlertConfig(coachId: string, config: AlertConfig): Promise<void> {
  const { error } = await client()
    .from('coach_settings')
    .upsert(
      { coach_id: coachId, alert_config: config, updated_at: new Date().toISOString() },
      { onConflict: 'coach_id' },
    );
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------- relationship actions */

export async function revokeConnection(connectionId: string): Promise<void> {
  const { error } = await client().rpc('revoke_connection', { p_connection: connectionId });
  if (error) throw new Error(error.message);
}

export async function setAthleteGroup(connectionId: string, groupId: string | null): Promise<void> {
  const { error } = await client().rpc('set_athlete_group', { p_connection: connectionId, p_group: groupId });
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------- swimmer / shared */

export interface MyCoachConnection {
  id: string;
  coach_id: string;
  coach_name: string;
  coach_club: string;
  connected_at: string;
}

export async function loadMyCoaches(): Promise<MyCoachConnection[]> {
  const c = client();
  const { data, error } = await c
    .from('coach_athletes')
    .select('id, coach_id, connected_at')
    .eq('athlete_id', (await c.auth.getUser()).data.user?.id ?? '')
    .eq('status', 'active')
    .order('connected_at', { ascending: false });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { id: string; coach_id: string; connected_at: string }[];
  if (!rows.length) return [];
  const profiles = await loadRosterProfiles(rows.map((r) => r.coach_id));
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return rows.map((r) => {
    const p = byId.get(r.coach_id);
    return {
      id: r.id,
      coach_id: r.coach_id,
      coach_name: (p?.full_name ?? '').trim() || 'Coach',
      coach_club: p?.club ?? '',
      connected_at: r.connected_at,
    };
  });
}

export async function lookupInvitation(code: string): Promise<InvitationLookup | null> {
  const { data, error } = await client().rpc('lookup_invitation', { p_code: code });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as InvitationLookup[];
  return rows[0] ?? null;
}

export async function acceptInvitation(code: string): Promise<string> {
  const { data, error } = await client().rpc('accept_invitation', { p_code: code });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function declineInvitation(code: string): Promise<void> {
  const { error } = await client().rpc('decline_invitation', { p_code: code });
  if (error) throw new Error(error.message);
}

export const STROKES: Stroke[] = ['Freestyle', 'Backstroke', 'Breaststroke', 'Butterfly', 'Individual Medley'];
export const LEVELS: Level[] = ['Club', 'Regional', 'National', 'International', 'Elite'];
