import type {
  GymBodyRegion,
  GymExercise,
  GymFocus,
  GymMuscleGroup,
  TrainingSession,
} from './types';
import { t } from './i18n/store';

/* ------------------------------------------------------------------------- */
/* Gym classification metadata (NILGOON original)                            */
/* ------------------------------------------------------------------------- */

export interface BodyRegionMeta {
  id: GymBodyRegion;
  icon: string;
  title: string;
  desc: string;
}

/* Labels and descriptions are getters so they follow the active language at read time. */
export const BODY_REGIONS: BodyRegionMeta[] = [
  { id: 'upper_body', icon: '💪', get title() { return t('Upper Body'); }, get desc() { return t('Chest, back, shoulders, and arms.'); } },
  { id: 'lower_body', icon: '🦵', get title() { return t('Lower Body'); }, get desc() { return t('Quadriceps, hamstrings, glutes, and calves.'); } },
  { id: 'core', icon: '🎯', get title() { return t('Core'); }, get desc() { return t('Abdominal muscles, obliques, and trunk stability.'); } },
  { id: 'full_body', icon: '🏋️', get title() { return t('Full Body'); }, get desc() { return t('Training involving the entire body.'); } },
];

export type MuscleRegion = 'upper' | 'lower' | 'core';

export interface MuscleGroupMeta {
  id: GymMuscleGroup;
  label: string;
  region: MuscleRegion;
  heading: string;
}

export const MUSCLE_GROUPS: MuscleGroupMeta[] = [
  { id: 'chest', get label() { return t('Chest'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'back', get label() { return t('Back'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'shoulders', get label() { return t('Shoulders'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'biceps', get label() { return t('Biceps'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'triceps', get label() { return t('Triceps'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'forearms', get label() { return t('Forearms'); }, region: 'upper', get heading() { return t('Upper Body'); } },
  { id: 'quadriceps', get label() { return t('Quadriceps'); }, region: 'lower', get heading() { return t('Lower Body'); } },
  { id: 'hamstrings', get label() { return t('Hamstrings'); }, region: 'lower', get heading() { return t('Lower Body'); } },
  { id: 'glutes', get label() { return t('Glutes'); }, region: 'lower', get heading() { return t('Lower Body'); } },
  { id: 'calves', get label() { return t('Calves'); }, region: 'lower', get heading() { return t('Lower Body'); } },
  { id: 'abs', get label() { return t('Abs'); }, region: 'core', get heading() { return t('Core'); } },
  { id: 'obliques', get label() { return t('Obliques'); }, region: 'core', get heading() { return t('Core'); } },
  { id: 'lower_back', get label() { return t('Lower Back'); }, region: 'core', get heading() { return t('Core'); } },
];

export interface GymFocusMeta {
  id: GymFocus;
  icon: string;
  title: string;
  desc: string;
}

export const GYM_FOCUSES: GymFocusMeta[] = [
  {
    id: 'explosive_power',
    icon: '⚡️',
    get title() { return t('Explosive / Power'); },
    get desc() { return t('Explosive strength and power-oriented training.'); },
  },
  {
    id: 'strength',
    icon: '🏋️',
    get title() { return t('Strength'); },
    get desc() { return t('Focused on developing muscular strength.'); },
  },
  {
    id: 'hypertrophy',
    icon: '💪',
    get title() { return t('Hypertrophy'); },
    get desc() { return t('Resistance training focused on muscle growth.'); },
  },
  {
    id: 'muscular_endurance',
    icon: '🔁',
    get title() { return t('Muscular Endurance'); },
    get desc() { return t('Training focused on muscular endurance.'); },
  },
  {
    id: 'circuit_conditioning',
    icon: '🔥',
    get title() { return t('Circuit / Conditioning'); },
    get desc() { return t('Circuit-based or general physical conditioning.'); },
  },
  {
    id: 'general_standard',
    icon: '🎯',
    get title() { return t('General / Standard'); },
    get desc() { return t('Regular gym training without one specific primary focus.'); },
  },
];

export const UNCLASSIFIED = 'Unclassified';

const REGION_IDS = new Set<string>(BODY_REGIONS.map((b) => b.id));
const MUSCLE_IDS = new Set<string>(MUSCLE_GROUPS.map((m) => m.id));
const FOCUS_IDS = new Set<string>(GYM_FOCUSES.map((f) => f.id));

export function isBodyRegion(v: unknown): v is GymBodyRegion {
  return typeof v === 'string' && REGION_IDS.has(v);
}
export function isMuscleGroup(v: unknown): v is GymMuscleGroup {
  return typeof v === 'string' && MUSCLE_IDS.has(v);
}
export function isGymFocus(v: unknown): v is GymFocus {
  return typeof v === 'string' && FOCUS_IDS.has(v);
}

export function bodyRegionMeta(id: GymBodyRegion): BodyRegionMeta {
  return BODY_REGIONS.find((b) => b.id === id) ?? BODY_REGIONS[0];
}
export function muscleMeta(id: GymMuscleGroup): MuscleGroupMeta {
  return MUSCLE_GROUPS.find((m) => m.id === id) ?? MUSCLE_GROUPS[0];
}
export function gymFocusMeta(id: GymFocus): GymFocusMeta {
  return GYM_FOCUSES.find((f) => f.id === id) ?? GYM_FOCUSES[GYM_FOCUSES.length - 1];
}

/* ------------------------------------------------------------------------- */
/* Selection rules                                                            */
/* ------------------------------------------------------------------------- */

/**
 * Normalise a body-area selection:
 * - keeps only valid values, de-duplicated, in canonical order
 * - Full Body is mutually exclusive with the three individual areas
 * - selecting Upper + Lower + Core automatically becomes Full Body
 */
export function normalizeBodyRegions(input: unknown): GymBodyRegion[] {
  const list = Array.isArray(input) ? input.filter(isBodyRegion) : [];
  const set = new Set(list);
  if (set.has('full_body')) return ['full_body'];
  const hasUpper = set.has('upper_body');
  const hasLower = set.has('lower_body');
  const hasCore = set.has('core');
  if (hasUpper && hasLower && hasCore) return ['full_body'];
  return BODY_REGIONS.filter((b) => b.id !== 'full_body' && set.has(b.id)).map((b) => b.id);
}

/** Toggle one body area while enforcing the Full Body / all-three rules. */
export function toggleBodyRegion(current: GymBodyRegion[], id: GymBodyRegion): GymBodyRegion[] {
  if (id === 'full_body') {
    return current.includes('full_body') ? [] : ['full_body'];
  }
  let base = [...current];
  if (base.includes('full_body')) {
    // Expanding Full Body back into its three individual areas, then toggling.
    base = ['upper_body', 'lower_body', 'core'];
  }
  const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
  return normalizeBodyRegions(next);
}

/** Muscle groups relevant to the selected body areas (all for Full Body). */
export function musclesForRegions(regions: GymBodyRegion[]): MuscleGroupMeta[] {
  const norm = normalizeBodyRegions(regions);
  if (norm.includes('full_body')) return MUSCLE_GROUPS;
  const wanted = new Set<MuscleRegion>();
  if (norm.includes('upper_body')) wanted.add('upper');
  if (norm.includes('lower_body')) wanted.add('lower');
  if (norm.includes('core')) wanted.add('core');
  return MUSCLE_GROUPS.filter((m) => wanted.has(m.region));
}

/** Normalise specific muscles against the body areas they must belong to. */
export function normalizeMuscles(regions: GymBodyRegion[], input: unknown): GymMuscleGroup[] {
  const allowed = new Set(musclesForRegions(regions).map((m) => m.id));
  const list = Array.isArray(input) ? input.filter(isMuscleGroup) : [];
  return MUSCLE_GROUPS.filter((m) => allowed.has(m.id) && list.includes(m.id)).map((m) => m.id);
}

export function toggleMuscle(
  current: GymMuscleGroup[],
  id: GymMuscleGroup,
  regions: GymBodyRegion[],
): GymMuscleGroup[] {
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  return normalizeMuscles(regions, next);
}

/* ------------------------------------------------------------------------- */
/* Display labels                                                             */
/* ------------------------------------------------------------------------- */

export function bodyRegionsLabel(regions: GymBodyRegion[] | null | undefined): string {
  const norm = normalizeBodyRegions(regions ?? []);
  return norm.map((r) => t(bodyRegionMeta(r).title)).join(' + ');
}

export function muscleGroupsLabel(muscles: GymMuscleGroup[] | null | undefined): string {
  return (muscles ?? []).filter(isMuscleGroup).map((m) => t(muscleMeta(m).label)).join(', ');
}

export function gymFocusLabel(focus: GymFocus | null | undefined): string {
  return isGymFocus(focus) ? t(gymFocusMeta(focus).title) : t(UNCLASSIFIED);
}

type GymLike = Pick<TrainingSession, 'type'> & {
  bodyRegions?: GymBodyRegion[];
  muscleGroups?: GymMuscleGroup[];
  trainingFocus?: GymFocus | null;
};

export function isGymClassified(s: GymLike): boolean {
  return (
    normalizeBodyRegions(s.bodyRegions ?? []).length > 0 ||
    isGymFocus(s.trainingFocus) ||
    (s.muscleGroups?.length ?? 0) > 0
  );
}

/**
 * Compact Gym label used in history rows, tables and the command palette.
 * Examples: "Gym — Upper Body — Strength", "Gym — Full Body — General / Standard".
 * Older records with no classification show "Gym — Unclassified".
 */
export function gymSessionLabel(s: GymLike): string {
  if (s.type !== 'Gym') return s.type;
  const regions = bodyRegionsLabel(s.bodyRegions ?? []);
  const focus = isGymFocus(s.trainingFocus) ? t(gymFocusMeta(s.trainingFocus).title) : t(UNCLASSIFIED);
  if (!isGymClassified(s)) return t('Gym — {value}', { value: t(UNCLASSIFIED) });
  return regions ? t('Gym — {regions} — {focus}', { regions, focus }) : t('Gym — {focus}', { focus });
}

/* ------------------------------------------------------------------------- */
/* History filters                                                            */
/* ------------------------------------------------------------------------- */

export function gymMatchesRegion(s: GymLike, region: GymBodyRegion, includeFullBody = true): boolean {
  const norm = normalizeBodyRegions(s.bodyRegions ?? []);
  if (region === 'full_body') return norm.includes('full_body');
  // Filters for Upper / Lower / Core also surface Full Body sessions, because a
  // full-body session includes that area. Exact distribution uses includeFullBody=false.
  return norm.includes(region) || (includeFullBody && norm.includes('full_body'));
}

export function gymMatchesFocus(s: GymLike, focus: GymFocus | 'unclassified'): boolean {
  if (focus === 'unclassified') return !isGymFocus(s.trainingFocus);
  return s.trainingFocus === focus;
}

/* ------------------------------------------------------------------------- */
/* Analytics (pure, derived only from saved sessions — no invented data)      */
/* ------------------------------------------------------------------------- */

export function isGymSession(s: Pick<TrainingSession, 'type'>): boolean {
  return s.type === 'Gym';
}

function dayUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}
function isoFromUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
export function isoWeekStart(iso: string): string {
  const ms = dayUTC(iso);
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  const shift = (dow + 6) % 7; // Monday start
  return isoFromUTC(ms - shift * 86400000);
}
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export interface GymDistributionRow {
  key: string;
  label: string;
  sessions: number;
  share: number; // 0..1 of classified Gym sessions
  minutes: number;
}

export interface GymStats {
  sessions: number;
  totalMinutes: number;
  avgDuration: number | null;
  avgRpe: number | null;
  perWeek: number | null;
  firstDate: string | null;
  lastDate: string | null;
  byRegion: GymDistributionRow[];
  byFocus: GymDistributionRow[];
  byMuscle: GymDistributionRow[];
  unclassified: number;
  classified: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function gymStats(sessions: TrainingSession[]): GymStats {
  const gym = sessions.filter(isGymSession);
  const count = gym.length;
  const totalMinutes = gym.reduce((a, s) => a + (s.durationMin || 0), 0);
  const avgDuration = count ? Math.round(totalMinutes / count) : null;
  const avgRpe = count ? round1(gym.reduce((a, s) => a + (s.rpe || 0), 0) / count) : null;

  const dates = gym.map((s) => s.date).sort();
  const firstDate = dates[0] ?? null;
  const lastDate = dates[dates.length - 1] ?? null;
  let perWeek: number | null = null;
  if (firstDate && lastDate) {
    const spanDays = Math.max(1, Math.round((dayUTC(lastDate) - dayUTC(firstDate)) / 86400000) + 1);
    perWeek = round1(count / (spanDays / 7));
  }

  const classifiedSessions = gym.filter(isGymClassified);
  const classified = classifiedSessions.length;
  const unclassified = count - classified;

  const regionRows: GymDistributionRow[] = BODY_REGIONS.map((b) => {
    const hit = classifiedSessions.filter((s) => gymMatchesRegion(s, b.id, false));
    const minutes = hit.reduce((a, s) => a + (s.durationMin || 0), 0);
    return {
      key: b.id,
      label: t(b.title),
      sessions: hit.length,
      share: count ? hit.length / count : 0,
      minutes,
    };
  }).filter((r) => r.sessions > 0);

  const focusRows: GymDistributionRow[] = [
    ...GYM_FOCUSES.map((f) => {
      const hit = classifiedSessions.filter((s) => gymMatchesFocus(s, f.id));
      const minutes = hit.reduce((a, s) => a + (s.durationMin || 0), 0);
      return {
        key: f.id,
        label: t(f.title),
        sessions: hit.length,
        share: count ? hit.length / count : 0,
        minutes,
      };
    }),
    {
      key: 'unclassified',
      label: t(UNCLASSIFIED),
      sessions: unclassified,
      share: count ? unclassified / count : 0,
      minutes: gym.filter((s) => !isGymClassified(s)).reduce((a, s) => a + (s.durationMin || 0), 0),
    },
  ].filter((r) => r.sessions > 0);

  const muscleRows: GymDistributionRow[] = MUSCLE_GROUPS.map((m) => {
    const hit = classifiedSessions.filter((s) => (s.muscleGroups ?? []).includes(m.id));
    return {
      key: m.id,
      label: t(m.label),
      sessions: hit.length,
      share: count ? hit.length / count : 0,
      minutes: hit.reduce((a, s) => a + (s.durationMin || 0), 0),
    };
  }).filter((r) => r.sessions > 0);

  return {
    sessions: count,
    totalMinutes,
    avgDuration,
    avgRpe,
    perWeek,
    firstDate,
    lastDate,
    byRegion: regionRows,
    byFocus: focusRows,
    byMuscle: muscleRows,
    unclassified,
    classified,
  };
}

export interface GymActivityRow {
  key: string;
  label: string;
  sessions: number;
  minutes: number;
  load: number;
}

/** Weekly Gym activity between two inclusive ISO dates (Monday-start buckets). */
export function gymWeeklyActivity(sessions: TrainingSession[], from: string, to: string): GymActivityRow[] {
  const gym = sessions.filter(isGymSession);
  const rows: GymActivityRow[] = [];
  let cur = isoWeekStart(from);
  let guard = 0;
  while (cur <= to && guard < 400) {
    const next = isoFromUTC(dayUTC(cur) + 7 * 86400000);
    const inWeek = gym.filter((s) => s.date >= cur && s.date < next);
    rows.push({
      key: cur,
      label: cur,
      sessions: inWeek.length,
      minutes: inWeek.reduce((a, s) => a + (s.durationMin || 0), 0),
      load: inWeek.reduce((a, s) => a + s.durationMin * s.rpe, 0),
    });
    cur = next;
    guard++;
  }
  return rows;
}

/** Monthly Gym activity between two inclusive ISO dates. */
export function gymMonthlyActivity(sessions: TrainingSession[], from: string, to: string): GymActivityRow[] {
  const gym = sessions.filter(isGymSession);
  const rows: GymActivityRow[] = [];
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  let y = fy;
  let m = fm;
  let guard = 0;
  while ((y < ty || (y === ty && m <= tm)) && guard < 240) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const inMonth = gym.filter((s) => monthKey(s.date) === key);
    rows.push({
      key,
      label: key,
      sessions: inMonth.length,
      minutes: inMonth.reduce((a, s) => a + (s.durationMin || 0), 0),
      load: inMonth.reduce((a, s) => a + s.durationMin * s.rpe, 0),
    });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    guard++;
  }
  return rows;
}

export interface GymRpePoint {
  date: string;
  value: number;
}

export function gymRpeTrend(sessions: TrainingSession[]): GymRpePoint[] {
  return sessions
    .filter(isGymSession)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((s) => ({ date: s.date, value: s.rpe }));
}

export interface ExerciseHistoryRow {
  name: string;
  muscle: GymMuscleGroup | null;
  sessions: number;
  totalSets: number;
  bestWeightKg: number | null;
  lastDate: string;
  lastWeightKg: number | null;
}

export function validExercises(s: Pick<TrainingSession, 'exerciseDetails'>): GymExercise[] {
  return (s.exerciseDetails ?? []).filter(
    (e) => e && typeof e.name === 'string' && e.name.trim().length > 0,
  );
}

/** Aggregate saved exercise-level entries by exercise name (case-insensitive). */
export function exerciseHistory(sessions: TrainingSession[]): ExerciseHistoryRow[] {
  const map = new Map<string, ExerciseHistoryRow>();
  for (const s of sessions.filter(isGymSession)) {
    for (const e of validExercises(s)) {
      const key = e.name.trim().toLowerCase();
      const row =
        map.get(key) ??
        ({
          name: e.name.trim(),
          muscle: e.muscle,
          sessions: 0,
          totalSets: 0,
          bestWeightKg: null,
          lastDate: s.date,
          lastWeightKg: null,
        } as ExerciseHistoryRow);
      row.sessions += 1;
      row.totalSets += e.sets ?? 0;
      if (e.weightKg !== null && e.weightKg !== undefined) {
        row.bestWeightKg = row.bestWeightKg === null ? e.weightKg : Math.max(row.bestWeightKg, e.weightKg);
        if (s.date >= row.lastDate) row.lastWeightKg = e.weightKg;
      }
      if (s.date >= row.lastDate) {
        row.lastDate = s.date;
        if (e.muscle) row.muscle = e.muscle;
        if (e.weightKg !== null && e.weightKg !== undefined) row.lastWeightKg = e.weightKg;
      }
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1));
}

/** Weight progression for one exercise name across saved sessions. */
export function exerciseProgression(
  sessions: TrainingSession[],
  exerciseName: string,
): { date: string; value: number | null }[] {
  const needle = exerciseName.trim().toLowerCase();
  return sessions
    .filter(isGymSession)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .flatMap((s) => {
      const matches = validExercises(s).filter((e) => e.name.trim().toLowerCase() === needle);
      if (!matches.length) return [];
      const weights = matches.map((e) => e.weightKg).filter((w): w is number => typeof w === 'number');
      const best = weights.length ? Math.max(...weights) : null;
      return [{ date: s.date, value: best }];
    });
}

/** Total working sets for a session, derived from details when no explicit total was entered. */
export function derivedWorkingSets(s: Pick<TrainingSession, 'workingSets' | 'exerciseDetails'>): number | null {
  if (typeof s.workingSets === 'number' && Number.isFinite(s.workingSets)) return s.workingSets;
  const ex = validExercises(s);
  if (!ex.length) return null;
  const total = ex.reduce((a, e) => a + (typeof e.sets === 'number' ? e.sets : 0), 0);
  return total > 0 ? total : null;
}

/** Total exercises for a session, derived from details when no explicit total was entered. */
export function derivedExerciseCount(s: Pick<TrainingSession, 'exerciseCount' | 'exerciseDetails'>): number | null {
  if (typeof s.exerciseCount === 'number' && Number.isFinite(s.exerciseCount)) return s.exerciseCount;
  const ex = validExercises(s);
  return ex.length ? ex.length : null;
}
