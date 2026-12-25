import type {
  AnatomyViewId,
  GymBodyRegion,
  GymMuscleGroup,
  MuscleRegionId,
  MuscleRole,
  MuscleSelection,
} from './types';
import { normalizeBodyRegions } from './gymCategories';
import { t } from './i18n/store';

/* ------------------------------------------------------------------------- */
/* Muscle Selection Studio catalog (NILGOON original)                        */
/*                                                                           */
/* The studio stores stable ids. Display names, anatomical names and         */
/* locations are getters so they follow the active language at read time.    */
/* ------------------------------------------------------------------------- */

export type MuscleParentId =
  | 'pectoralis_major'
  | 'anterior_deltoid'
  | 'lateral_deltoid'
  | 'biceps_brachii'
  | 'forearms'
  | 'rectus_abdominis'
  | 'external_obliques'
  | 'quadriceps'
  | 'adductors'
  | 'calves'
  | 'trapezius'
  | 'posterior_deltoid'
  | 'rhomboids'
  | 'latissimus_dorsi'
  | 'triceps_brachii'
  | 'erector_spinae'
  | 'gluteus_maximus'
  | 'hamstrings';

export interface MuscleParentMeta {
  id: MuscleParentId;
  /** English label / i18n key through a getter. */
  readonly name: string;
  view: AnatomyViewId | 'both';
}

/** The 18 unique parent groups behind the 20 front/back group entries. */
export const MUSCLE_PARENTS: MuscleParentMeta[] = [
  { id: 'pectoralis_major', view: 'front', get name() { return t('Pectoralis Major'); } },
  { id: 'anterior_deltoid', view: 'front', get name() { return t('Anterior Deltoid'); } },
  { id: 'lateral_deltoid', view: 'front', get name() { return t('Lateral Deltoid'); } },
  { id: 'biceps_brachii', view: 'front', get name() { return t('Biceps Brachii'); } },
  { id: 'forearms', view: 'both', get name() { return t('Forearms'); } },
  { id: 'rectus_abdominis', view: 'front', get name() { return t('Rectus Abdominis'); } },
  { id: 'external_obliques', view: 'front', get name() { return t('External Obliques'); } },
  { id: 'quadriceps', view: 'front', get name() { return t('Quadriceps'); } },
  { id: 'adductors', view: 'front', get name() { return t('Adductors'); } },
  { id: 'calves', view: 'both', get name() { return t('Calves'); } },
  { id: 'trapezius', view: 'back', get name() { return t('Trapezius'); } },
  { id: 'posterior_deltoid', view: 'back', get name() { return t('Posterior Deltoid'); } },
  { id: 'rhomboids', view: 'back', get name() { return t('Rhomboids'); } },
  { id: 'latissimus_dorsi', view: 'back', get name() { return t('Latissimus Dorsi'); } },
  { id: 'triceps_brachii', view: 'back', get name() { return t('Triceps Brachii'); } },
  { id: 'erector_spinae', view: 'back', get name() { return t('Erector Spinae'); } },
  { id: 'gluteus_maximus', view: 'back', get name() { return t('Gluteus Maximus'); } },
  { id: 'hamstrings', view: 'back', get name() { return t('Hamstrings'); } },
];

/** Group order requested for each anatomy view (shared groups appear in both). */
export const FRONT_MUSCLE_GROUPS: MuscleParentId[] = [
  'pectoralis_major',
  'anterior_deltoid',
  'lateral_deltoid',
  'biceps_brachii',
  'forearms',
  'rectus_abdominis',
  'external_obliques',
  'quadriceps',
  'adductors',
  'calves',
];

export const BACK_MUSCLE_GROUPS: MuscleParentId[] = [
  'trapezius',
  'posterior_deltoid',
  'rhomboids',
  'latissimus_dorsi',
  'triceps_brachii',
  'forearms',
  'erector_spinae',
  'gluteus_maximus',
  'hamstrings',
  'calves',
];

export function muscleParentMeta(id: MuscleParentId): MuscleParentMeta {
  return MUSCLE_PARENTS.find((p) => p.id === id) ?? MUSCLE_PARENTS[0];
}

export type MuscleArea = Exclude<GymBodyRegion, 'full_body'>;

export interface MuscleRegionMeta {
  id: MuscleRegionId;
  parentId: MuscleParentId;
  bodyRegion: MuscleArea;
  /** Coarse legacy group kept for analytics, filters, CSV and coach screens. */
  coarseGroup: GymMuscleGroup;
  views: AnatomyViewId[];
  readonly commonName: string;
  readonly anatomicalName: string;
  readonly location: string;
}

/**
 * 28 selectable regions. Where a muscle has anatomically useful subdivisions,
 * each subdivision is individually selectable (chest, abs, quads, calves,
 * trapezius, triceps and hamstrings).
 */
export const MUSCLE_REGIONS: MuscleRegionMeta[] = [
  /* ------------------------------- front -------------------------------- */
  {
    id: 'pec_clavicular',
    parentId: 'pectoralis_major',
    bodyRegion: 'upper_body',
    coarseGroup: 'chest',
    views: ['front'],
    get commonName() { return t('Upper Chest'); },
    get anatomicalName() { return t('Pectoralis major, clavicular head'); },
    get location() { return t('Front of the chest, just below the collarbone.'); },
  },
  {
    id: 'pec_sternocostal',
    parentId: 'pectoralis_major',
    bodyRegion: 'upper_body',
    coarseGroup: 'chest',
    views: ['front'],
    get commonName() { return t('Mid-Lower Chest'); },
    get anatomicalName() { return t('Pectoralis major, sternocostal head'); },
    get location() { return t('Front of the chest, from the breastbone toward the upper arm.'); },
  },
  {
    id: 'deltoid_anterior',
    parentId: 'anterior_deltoid',
    bodyRegion: 'upper_body',
    coarseGroup: 'shoulders',
    views: ['front'],
    get commonName() { return t('Front Shoulder'); },
    get anatomicalName() { return t('Deltoid, anterior head'); },
    get location() { return t('Front of the shoulder, beside the upper chest.'); },
  },
  {
    id: 'deltoid_lateral',
    parentId: 'lateral_deltoid',
    bodyRegion: 'upper_body',
    coarseGroup: 'shoulders',
    views: ['front'],
    get commonName() { return t('Side Shoulder'); },
    get anatomicalName() { return t('Deltoid, lateral head'); },
    get location() { return t('Outer cap of the shoulder, between the front and rear heads.'); },
  },
  {
    id: 'biceps_brachii',
    parentId: 'biceps_brachii',
    bodyRegion: 'upper_body',
    coarseGroup: 'biceps',
    views: ['front'],
    get commonName() { return t('Biceps'); },
    get anatomicalName() { return t('Biceps brachii'); },
    get location() { return t('Front of the upper arm, between the shoulder and elbow.'); },
  },
  {
    id: 'forearms',
    parentId: 'forearms',
    bodyRegion: 'upper_body',
    coarseGroup: 'forearms',
    views: ['front', 'back'],
    get commonName() { return t('Forearm'); },
    get anatomicalName() { return t('Forearm flexors and brachioradialis'); },
    get location() { return t('Between the elbow and wrist, visible from the front and back.'); },
  },
  {
    id: 'rectus_abdominis_upper',
    parentId: 'rectus_abdominis',
    bodyRegion: 'core',
    coarseGroup: 'abs',
    views: ['front'],
    get commonName() { return t('Upper Abs'); },
    get anatomicalName() { return t('Rectus abdominis, upper segment'); },
    get location() { return t('Front of the abdomen, above the navel.'); },
  },
  {
    id: 'rectus_abdominis_lower',
    parentId: 'rectus_abdominis',
    bodyRegion: 'core',
    coarseGroup: 'abs',
    views: ['front'],
    get commonName() { return t('Lower Abs'); },
    get anatomicalName() { return t('Rectus abdominis, lower segment'); },
    get location() { return t('Front of the abdomen, from the navel toward the pelvis.'); },
  },
  {
    id: 'external_obliques',
    parentId: 'external_obliques',
    bodyRegion: 'core',
    coarseGroup: 'obliques',
    views: ['front'],
    get commonName() { return t('Side Abs'); },
    get anatomicalName() { return t('External oblique'); },
    get location() { return t('Sides of the torso, between the ribs and the pelvis.'); },
  },
  {
    id: 'quadriceps_rectus_femoris',
    parentId: 'quadriceps',
    bodyRegion: 'lower_body',
    coarseGroup: 'quadriceps',
    views: ['front'],
    get commonName() { return t('Center Quad'); },
    get anatomicalName() { return t('Quadriceps femoris, rectus femoris'); },
    get location() { return t('Front of the thigh, running straight from hip to knee.'); },
  },
  {
    id: 'quadriceps_vastus_lateralis',
    parentId: 'quadriceps',
    bodyRegion: 'lower_body',
    coarseGroup: 'quadriceps',
    views: ['front'],
    get commonName() { return t('Outer Quad'); },
    get anatomicalName() { return t('Quadriceps femoris, vastus lateralis'); },
    get location() { return t('Outer front of the thigh.'); },
  },
  {
    id: 'quadriceps_vastus_medialis',
    parentId: 'quadriceps',
    bodyRegion: 'lower_body',
    coarseGroup: 'quadriceps',
    views: ['front'],
    get commonName() { return t('Inner Quad'); },
    get anatomicalName() { return t('Quadriceps femoris, vastus medialis'); },
    get location() { return t('Inner side of the thigh, just above the knee.'); },
  },
  {
    id: 'adductors',
    parentId: 'adductors',
    bodyRegion: 'lower_body',
    coarseGroup: 'quadriceps',
    views: ['front'],
    get commonName() { return t('Inner Thigh'); },
    get anatomicalName() { return t('Hip adductor group'); },
    get location() { return t('Upper inner thigh, between the pelvis and the quadriceps.'); },
  },
  {
    id: 'calves_gastrocnemius_medial',
    parentId: 'calves',
    bodyRegion: 'lower_body',
    coarseGroup: 'calves',
    views: ['front', 'back'],
    get commonName() { return t('Inner Calf'); },
    get anatomicalName() { return t('Gastrocnemius, medial head'); },
    get location() { return t('Prominent inner bulge of the calf.'); },
  },
  {
    id: 'calves_gastrocnemius_lateral',
    parentId: 'calves',
    bodyRegion: 'lower_body',
    coarseGroup: 'calves',
    views: ['front', 'back'],
    get commonName() { return t('Outer Calf'); },
    get anatomicalName() { return t('Gastrocnemius, lateral head'); },
    get location() { return t('Outer bulge of the calf.'); },
  },
  {
    id: 'calves_soleus',
    parentId: 'calves',
    bodyRegion: 'lower_body',
    coarseGroup: 'calves',
    views: ['front', 'back'],
    get commonName() { return t('Deep Calf'); },
    get anatomicalName() { return t('Soleus'); },
    get location() { return t('Lower calf, beneath the gastrocnemius.'); },
  },

  /* -------------------------------- back -------------------------------- */
  {
    id: 'trapezius_upper',
    parentId: 'trapezius',
    bodyRegion: 'upper_body',
    coarseGroup: 'back',
    views: ['back'],
    get commonName() { return t('Upper Traps'); },
    get anatomicalName() { return t('Trapezius, upper fibers'); },
    get location() { return t('Back and sides of the neck, sloping to the shoulders.'); },
  },
  {
    id: 'trapezius_middle',
    parentId: 'trapezius',
    bodyRegion: 'upper_body',
    coarseGroup: 'back',
    views: ['back'],
    get commonName() { return t('Mid Traps'); },
    get anatomicalName() { return t('Trapezius, middle fibers'); },
    get location() { return t('Between the shoulder blades, beside the upper spine.'); },
  },
  {
    id: 'trapezius_lower',
    parentId: 'trapezius',
    bodyRegion: 'upper_body',
    coarseGroup: 'back',
    views: ['back'],
    get commonName() { return t('Lower Traps'); },
    get anatomicalName() { return t('Trapezius, lower fibers'); },
    get location() { return t('Center of the upper back, tapering down toward the mid-back.'); },
  },
  {
    id: 'deltoid_posterior',
    parentId: 'posterior_deltoid',
    bodyRegion: 'upper_body',
    coarseGroup: 'shoulders',
    views: ['back'],
    get commonName() { return t('Rear Shoulder'); },
    get anatomicalName() { return t('Deltoid, posterior head'); },
    get location() { return t('Back of the shoulder, above the triceps.'); },
  },
  {
    id: 'rhomboids',
    parentId: 'rhomboids',
    bodyRegion: 'upper_body',
    coarseGroup: 'back',
    views: ['back'],
    get commonName() { return t('Rhomboids'); },
    get anatomicalName() { return t('Rhomboid major and minor'); },
    get location() { return t('Upper back, between the spine and each shoulder blade.'); },
  },
  {
    id: 'latissimus_dorsi',
    parentId: 'latissimus_dorsi',
    bodyRegion: 'upper_body',
    coarseGroup: 'back',
    views: ['back'],
    get commonName() { return t('Lats'); },
    get anatomicalName() { return t('Latissimus dorsi'); },
    get location() { return t('Broad sides of the mid-back, below the shoulder blades.'); },
  },
  {
    id: 'triceps_brachii_long',
    parentId: 'triceps_brachii',
    bodyRegion: 'upper_body',
    coarseGroup: 'triceps',
    views: ['back'],
    get commonName() { return t('Inner Triceps'); },
    get anatomicalName() { return t('Triceps brachii, long head'); },
    get location() { return t('Back of the upper arm, nearest the torso.'); },
  },
  {
    id: 'triceps_brachii_lateral',
    parentId: 'triceps_brachii',
    bodyRegion: 'upper_body',
    coarseGroup: 'triceps',
    views: ['back'],
    get commonName() { return t('Outer Triceps'); },
    get anatomicalName() { return t('Triceps brachii, lateral head'); },
    get location() { return t('Back of the upper arm, along the outer side.'); },
  },
  {
    id: 'erector_spinae',
    parentId: 'erector_spinae',
    bodyRegion: 'core',
    coarseGroup: 'lower_back',
    views: ['back'],
    get commonName() { return t('Lower Back'); },
    get anatomicalName() { return t('Erector spinae'); },
    get location() { return t('Muscles running along both sides of the lower spine.'); },
  },
  {
    id: 'gluteus_maximus',
    parentId: 'gluteus_maximus',
    bodyRegion: 'lower_body',
    coarseGroup: 'glutes',
    views: ['back'],
    get commonName() { return t('Glutes'); },
    get anatomicalName() { return t('Gluteus maximus'); },
    get location() { return t('Back of the hips, forming the buttocks.'); },
  },
  {
    id: 'hamstrings_biceps_femoris',
    parentId: 'hamstrings',
    bodyRegion: 'lower_body',
    coarseGroup: 'hamstrings',
    views: ['back'],
    get commonName() { return t('Outer Hamstring'); },
    get anatomicalName() { return t('Biceps femoris'); },
    get location() { return t('Back of the thigh, along the outer side.'); },
  },
  {
    id: 'hamstrings_medial',
    parentId: 'hamstrings',
    bodyRegion: 'lower_body',
    coarseGroup: 'hamstrings',
    views: ['back'],
    get commonName() { return t('Inner Hamstring'); },
    get anatomicalName() { return t('Semitendinosus and semimembranosus'); },
    get location() { return t('Back of the thigh, along the inner side.'); },
  },
];

const REGION_BY_ID = new Map<MuscleRegionId, MuscleRegionMeta>(MUSCLE_REGIONS.map((m) => [m.id, m]));
const REGION_ID_SET = new Set<string>(MUSCLE_REGIONS.map((m) => m.id));

export function isMuscleRegionId(v: unknown): v is MuscleRegionId {
  return typeof v === 'string' && REGION_ID_SET.has(v);
}

export function isMuscleRole(v: unknown): v is MuscleRole {
  return v === 'primary' || v === 'secondary';
}

export function muscleRegionMeta(id: MuscleRegionId): MuscleRegionMeta {
  return REGION_BY_ID.get(id) ?? MUSCLE_REGIONS[0];
}

export function musclesForView(view: AnatomyViewId): MuscleRegionMeta[] {
  return MUSCLE_REGIONS.filter((m) => m.views.includes(view));
}

/* ------------------------------------------------------------------------- */
/* Normalisation and legacy compatibility                                    */
/* ------------------------------------------------------------------------- */

const COARSE_ORDER: GymMuscleGroup[] = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms',
  'quadriceps', 'hamstrings', 'glutes', 'calves',
  'abs', 'obliques', 'lower_back',
];
const COARSE_SET = new Set<string>(COARSE_ORDER);

/** One representative selectable region for every legacy coarse group. */
export const LEGACY_REGION_MAP: Record<GymMuscleGroup, MuscleRegionId> = {
  chest: 'pec_sternocostal',
  back: 'latissimus_dorsi',
  shoulders: 'deltoid_lateral',
  biceps: 'biceps_brachii',
  triceps: 'triceps_brachii_lateral',
  forearms: 'forearms',
  quadriceps: 'quadriceps_rectus_femoris',
  hamstrings: 'hamstrings_biceps_femoris',
  glutes: 'gluteus_maximus',
  calves: 'calves_gastrocnemius_medial',
  abs: 'rectus_abdominis_upper',
  obliques: 'external_obliques',
  lower_back: 'erector_spinae',
};

export function normalizeLegacyMuscleGroups(input: unknown): GymMuscleGroup[] {
  const set = new Set(
    (Array.isArray(input) ? input : []).filter((v): v is GymMuscleGroup => typeof v === 'string' && COARSE_SET.has(v)),
  );
  return COARSE_ORDER.filter((g) => set.has(g));
}

/** Convert legacy coarse muscle groups into representative fine selections. */
export function selectionsFromLegacyGroups(groups: unknown): MuscleSelection[] {
  const coarse = normalizeLegacyMuscleGroups(groups);
  return normalizeMuscleSelections(coarse.map((g) => ({ id: LEGACY_REGION_MAP[g], role: 'primary' as const })));
}

/**
 * Normalise persisted fine selections: valid ids only, de-duplicated, canonical
 * order, and a valid role (missing role falls back to primary).
 */
export function normalizeMuscleSelections(input: unknown): MuscleSelection[] {
  const list = Array.isArray(input) ? input : [];
  const byId = new Map<MuscleRegionId, MuscleRole>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const id = (raw as { id?: unknown }).id;
    if (!isMuscleRegionId(id) || byId.has(id)) continue;
    const role = (raw as { role?: unknown }).role;
    byId.set(id, isMuscleRole(role) ? role : 'primary');
  }
  return MUSCLE_REGIONS.filter((m) => byId.has(m.id)).map((m) => ({ id: m.id, role: byId.get(m.id)! }));
}

/**
 * Resolve the fine selection of a saved row. Legacy rows without fine data
 * are upgraded from their coarse muscle groups so nothing is lost.
 */
export function resolveMuscleSelections(input: unknown, legacyGroups?: unknown): MuscleSelection[] {
  const fine = normalizeMuscleSelections(input);
  if (fine.length > 0) return fine;
  return selectionsFromLegacyGroups(legacyGroups);
}

const AREA_ORDER: MuscleArea[] = ['upper_body', 'lower_body', 'core'];
const AREA_SET = new Set<string>(AREA_ORDER);

/** Keep only selections whose required body area is covered by the body areas. */
export function normalizeMuscleSelectionsForRegions(
  regions: GymBodyRegion[] | null | undefined,
  input: unknown,
): MuscleSelection[] {
  const normRegions = normalizeBodyRegions(regions ?? []);
  const allowed = new Set<MuscleArea>(
    normRegions.includes('full_body')
      ? AREA_ORDER
      : normRegions.filter((r): r is MuscleArea => AREA_SET.has(r)),
  );
  return normalizeMuscleSelections(input).filter((s) => allowed.has(muscleRegionMeta(s.id).bodyRegion));
}

/* ------------------------------------------------------------------------- */
/* Selection editing helpers                                                 */
/* ------------------------------------------------------------------------- */

export function hasPrimaryMuscle(selections: MuscleSelection[]): boolean {
  return selections.some((s) => s.role === 'primary');
}

/** Toggle one region. A new region is primary when no primary exists yet, otherwise secondary. */
export function toggleMuscleSelection(current: MuscleSelection[], id: MuscleRegionId): MuscleSelection[] {
  const normalized = normalizeMuscleSelections(current);
  if (normalized.some((s) => s.id === id)) return normalized.filter((s) => s.id !== id);
  const role: MuscleRole = normalized.some((s) => s.role === 'primary') ? 'secondary' : 'primary';
  return normalizeMuscleSelections([...normalized, { id, role }]);
}

/** Set a role immediately; if the region was not selected yet, select it with that role. */
export function setMuscleSelectionRole(
  current: MuscleSelection[],
  id: MuscleRegionId,
  role: MuscleRole,
): MuscleSelection[] {
  const normalized = normalizeMuscleSelections(current);
  if (normalized.some((s) => s.id === id)) {
    return normalized.map((s) => (s.id === id ? { ...s, role } : s));
  }
  return normalizeMuscleSelections([...normalized, { id, role }]);
}

export function removeMuscleSelection(current: MuscleSelection[], id: MuscleRegionId): MuscleSelection[] {
  return normalizeMuscleSelections(current).filter((s) => s.id !== id);
}

export function selectionsForRole(selections: MuscleSelection[], role: MuscleRole): MuscleSelection[] {
  return normalizeMuscleSelections(selections).filter((s) => s.role === role);
}

/** Derive the legacy coarse groups from the fine selections in canonical order. */
export function deriveCoarseMuscleGroups(selections: MuscleSelection[]): GymMuscleGroup[] {
  const set = new Set(normalizeMuscleSelections(selections).map((s) => muscleRegionMeta(s.id).coarseGroup));
  return COARSE_ORDER.filter((g) => set.has(g));
}

/** Body areas implied by the selected regions, in canonical order. */
export function requiredBodyRegionsForSelections(selections: MuscleSelection[]): MuscleArea[] {
  const set = new Set<MuscleArea>(normalizeMuscleSelections(selections).map((s) => muscleRegionMeta(s.id).bodyRegion));
  return AREA_ORDER.filter((a) => set.has(a));
}

/**
 * Merge the body areas required by selected muscles into the existing areas.
 * Existing areas are kept; all three areas still normalise to Full Body.
 */
export function mergeRequiredBodyRegions(
  current: GymBodyRegion[] | null | undefined,
  selections: MuscleSelection[],
): GymBodyRegion[] {
  const base = normalizeBodyRegions(current ?? []);
  return normalizeBodyRegions([...base, ...requiredBodyRegionsForSelections(selections)]);
}

/**
 * Resolve the muscle classification of a saved session: keep valid fine data,
 * upgrade legacy coarse-only rows, restrict to covered body areas, and derive
 * the coarse groups from the fine selections.
 */
export function resolveSessionMuscleClassification(
  regions: GymBodyRegion[] | null | undefined,
  fineInput: unknown,
  legacyGroups?: unknown,
): { muscleSelections: MuscleSelection[]; muscleGroups: GymMuscleGroup[] } {
  const normRegions = normalizeBodyRegions(regions ?? []);
  const resolved = resolveMuscleSelections(fineInput, legacyGroups);
  const muscleSelections = normalizeMuscleSelectionsForRegions(normRegions, resolved);
  return { muscleSelections, muscleGroups: deriveCoarseMuscleGroups(muscleSelections) };
}

/**
 * True when a cloud write/read failed only because the `muscle_selections`
 * column has not been added to training_sessions yet (client ahead of SQL).
 */
export function isMissingMuscleSelectionsColumn(error: unknown): boolean {
  const message =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  return /muscle_selections/i.test(message) && /(does not exist|schema cache|could not find|unknown column)/i.test(message);
}

/** Stable, language-independent CSV representation: `id:role|id:role`. */
export function muscleSelectionsCsv(selections: MuscleSelection[] | null | undefined): string {
  return normalizeMuscleSelections(selections ?? [])
    .map((s) => `${s.id}:${s.role}`)
    .join('|');
}
