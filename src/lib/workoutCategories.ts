import type {
  GymBodyRegion,
  GymFocus,
  GymMuscleGroup,
  MainSessionType,
  SessionType,
  SwimCategory,
  TrainingSession,
} from './types';
import {
  BODY_REGIONS,
  GYM_FOCUSES,
  UNCLASSIFIED as GYM_UNCLASSIFIED,
  bodyRegionsLabel,
  gymFocusLabel,
  gymMatchesFocus,
  gymMatchesRegion,
  gymSessionLabel,
  isGymFocus,
} from './gymCategories';
import { t } from './i18n/store';

/* ------------------------------------------------------------------------- */
/* Top-level training types (Screen 1)                                       */
/* ------------------------------------------------------------------------- */

export interface MainTypeMeta {
  type: MainSessionType;
  icon: string;
  label: string;
  desc: string;
}

/* Labels and descriptions are getters so they follow the active language at read time. */
export const MAIN_TYPES: MainTypeMeta[] = [
  { type: 'Pool', icon: '🏊', get label() { return t('Pool'); }, get desc() { return t('Swimming session'); } },
  { type: 'Gym', icon: '🏋️', get label() { return t('Gym'); }, get desc() { return t('Strength work'); } },
  { type: 'Dryland', icon: '🤸', get label() { return t('Dryland'); }, get desc() { return t('Conditioning'); } },
];

/* ------------------------------------------------------------------------- */
/* Swimming workout categories (Screen 2 — Pool only)                        */
/* ------------------------------------------------------------------------- */

export interface SwimCategoryMeta {
  id: SwimCategory;
  num: string;
  icon: string;
  title: string;
  desc: string;
}

export const SWIM_CATEGORIES: SwimCategoryMeta[] = [
  {
    id: 'Aerobic / Endurance',
    num: '01',
    icon: '🌊',
    get title() { return t('Aerobic / Endurance'); },
    get desc() { return t('Aerobic conditioning and swimming endurance.'); },
  },
  {
    id: 'Threshold',
    num: '02',
    icon: '🔥',
    get title() { return t('Threshold'); },
    get desc() { return t('Threshold training and sustained high-intensity swimming.'); },
  },
  {
    id: 'Sprint / Speed',
    num: '03',
    icon: '⚡',
    get title() { return t('Sprint / Speed'); },
    get desc() { return t('Sprint speed, acceleration, and maximum swimming speed.'); },
  },
  {
    id: 'Technique / Skills',
    num: '04',
    icon: '🎯',
    get title() { return t('Technique / Skills'); },
    get desc() { return t('Stroke technique, drills, starts, turns, and swimming efficiency.'); },
  },
  {
    id: 'Race Simulation',
    num: '05',
    icon: '🏁',
    get title() { return t('Race Simulation'); },
    get desc() { return t('Race pace, race preparation, and simulated competition sessions.'); },
  },
  {
    id: 'Recovery',
    num: '06',
    icon: '🧘',
    get title() { return t('Recovery'); },
    get desc() { return t('Easy swimming, active recovery, and low-intensity sessions.'); },
  },
];

export const UNCATEGORIZED = 'Uncategorized';
/** Display label for the raw Uncategorized token (never translated in stored data). */
export function uncategorizedLabel(): string {
  return t(UNCATEGORIZED);
}

export function isSwimCategory(v: unknown): v is SwimCategory {
  return typeof v === 'string' && SWIM_CATEGORIES.some((c) => c.id === v);
}

export function swimCategoryMeta(id: string | null | undefined): SwimCategoryMeta | undefined {
  return SWIM_CATEGORIES.find((c) => c.id === id);
}

/* ------------------------------------------------------------------------- */
/* Display + legacy mapping                                                  */
/* ------------------------------------------------------------------------- */

type SessionLike = Pick<TrainingSession, 'type'> & {
  workoutCategory?: SwimCategory | null;
  bodyRegions?: GymBodyRegion[];
  muscleGroups?: GymMuscleGroup[];
  trainingFocus?: GymFocus | null;
  secondaryFocus?: GymFocus | null;
};

/** Main category for any record, including legacy Competition / Recovery rows. */
export function mainTypeOf(s: Pick<TrainingSession, 'type'>): MainSessionType {
  const t: SessionType = s.type;
  if (t === 'Gym' || t === 'Dryland') return t;
  // Pool + legacy Competition / Recovery all belong to Pool.
  return 'Pool';
}

/**
 * Swimming category, or null for non-Pool records.
 * Legacy top-level Competition / Recovery rows map to their semantic Pool
 * categories; old Pool rows without a category stay null (shown as Uncategorized).
 */
export function categoryOf(s: SessionLike): SwimCategory | null {
  if (s.type === 'Pool') return isSwimCategory(s.workoutCategory) ? s.workoutCategory : null;
  if (s.type === 'Competition') return 'Race Simulation';
  if (s.type === 'Recovery') return 'Recovery';
  return null;
}

export function sessionTypeParts(s: SessionLike): {
  main: MainSessionType;
  category: SwimCategory | null;
  uncategorized: boolean;
  label: string;
  /** Present for Gym sessions: classification labels for history rows and coach tables. */
  gym?: { body: string; focus: string; secondary: string; unclassified: boolean };
} {
  const main = mainTypeOf(s);
  if (main === 'Pool') {
    const category = categoryOf(s);
    return {
      main,
      category,
      uncategorized: category === null,
      label: t('Pool — {category}', { category: category ? t(category) : t(UNCATEGORIZED) }),
    };
  }
  if (main === 'Gym') {
    const classified =
      bodyRegionsLabel(s.bodyRegions ?? []) !== '' || isGymFocus(s.trainingFocus) || (s.muscleGroups?.length ?? 0) > 0;
    return {
      main,
      category: null,
      uncategorized: !classified,
      label: gymSessionLabel(s),
      gym: {
        body: bodyRegionsLabel(s.bodyRegions ?? []),
        focus: gymFocusLabel(s.trainingFocus),
        secondary: isGymFocus(s.secondaryFocus ?? null) ? gymFocusLabel(s.secondaryFocus ?? null) : '',
        unclassified: !classified,
      },
    };
  }
  return { main, category: null, uncategorized: false, label: t(main) };
}

/** Compact label used in tables, CSV, command palette and summaries. */
export function sessionTypeLabel(s: SessionLike): string {
  return sessionTypeParts(s).label;
}

/** Value used by the training-history filter. */
export function trainingFilterValue(s: SessionLike): string {
  const parts = sessionTypeParts(s);
  if (parts.main !== 'Pool') return parts.main;
  return `Pool:${parts.category ?? UNCATEGORIZED}`;
}

export interface TrainingFilterOption {
  value: string;
  label: string;
}

export const TRAINING_FILTER_OPTIONS: TrainingFilterOption[] = [
  { value: 'all', get label() { return t('All workouts'); } },
  { value: 'Pool', get label() { return t('Pool — all swimming'); } },
  ...SWIM_CATEGORIES.map((c) => ({ value: `Pool:${c.id}`, get label() { return t('Pool — {category}', { category: t(c.id) }); } })),
  { value: `Pool:${UNCATEGORIZED}`, get label() { return t('Pool — {category}', { category: t(UNCATEGORIZED) }); } },
  { value: 'Gym', get label() { return t('Gym — all gym sessions'); } },
  ...BODY_REGIONS.map((b) => ({ value: `Gym:region:${b.id}`, get label() { return t('Gym — {value}', { value: t(b.title) }); } })),
  ...GYM_FOCUSES.map((f) => ({ value: `Gym:focus:${f.id}`, get label() { return t('Gym — {value}', { value: t(f.title) }); } })),
  { value: 'Gym:unclassified', get label() { return t('Gym — {value}', { value: t(GYM_UNCLASSIFIED) }); } },
  { value: 'Dryland', get label() { return t('Dryland'); } },
];

export function matchesTrainingFilter(s: SessionLike, filter: string): boolean {
  if (!filter || filter === 'all') return true;
  if (filter === 'Pool') return mainTypeOf(s) === 'Pool';
  if (filter === 'Gym') return mainTypeOf(s) === 'Gym';
  if (filter.startsWith('Gym:')) {
    if (mainTypeOf(s) !== 'Gym') return false;
    const [, facet, value] = filter.split(':');
    if (facet === 'region' && value) return gymMatchesRegion(s, value as GymBodyRegion);
    if (facet === 'focus' && value) return gymMatchesFocus(s, value as GymFocus);
    if (facet === 'unclassified') return !isGymFocus(s.trainingFocus);
    return false;
  }
  return trainingFilterValue(s) === filter;
}

/* ------------------------------------------------------------------------- */
/* Training Report draft helpers                                             */
/* ------------------------------------------------------------------------- */

/**
 * When editing an existing session, map it onto the new 3-type + category
 * form. Legacy Competition / Recovery rows are edited as Pool + their category.
 */
export function draftTypeForEdit(s: Pick<TrainingSession, 'type'>): MainSessionType {
  return mainTypeOf(s);
}

export function draftCategoryForEdit(s: SessionLike): SwimCategory | null {
  return mainTypeOf(s) === 'Pool' ? categoryOf(s) : null;
}
