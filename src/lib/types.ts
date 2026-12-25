export type ISODate = string; // YYYY-MM-DD
export type AppLanguage = 'en' | 'fa';
export type Stroke = 'Freestyle' | 'Backstroke' | 'Breaststroke' | 'Butterfly' | 'Individual Medley';
export type Level = 'Club' | 'Regional' | 'National' | 'International' | 'Elite';
export type SessionType = 'Pool' | 'Gym' | 'Dryland' | 'Competition' | 'Recovery';
/** Top-level categories shown on the first Training Report screen. */
export type MainSessionType = 'Pool' | 'Gym' | 'Dryland';
/** Swimming workout categories — only used for Pool sessions. */
export type SwimCategory =
  | 'Aerobic / Endurance'
  | 'Threshold'
  | 'Sprint / Speed'
  | 'Technique / Skills'
  | 'Race Simulation'
  | 'Recovery';

/** Gym body-area classification. `full_body` is mutually exclusive with the three individual areas. */
export type GymBodyRegion = 'upper_body' | 'lower_body' | 'core' | 'full_body';
/** Optional specific muscle groups for Gym sessions. */
export type GymMuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quadriceps'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'abs'
  | 'obliques'
  | 'lower_back';
/** Anatomy views used by the Muscle Selection Studio. */
export type AnatomyViewId = 'front' | 'back';
/** Stable identifiers for the selectable muscle regions (left/right share one id). */
export type MuscleRegionId =
  | 'pec_clavicular'
  | 'pec_sternocostal'
  | 'deltoid_anterior'
  | 'deltoid_lateral'
  | 'biceps_brachii'
  | 'forearms'
  | 'rectus_abdominis_upper'
  | 'rectus_abdominis_lower'
  | 'external_obliques'
  | 'quadriceps_rectus_femoris'
  | 'quadriceps_vastus_lateralis'
  | 'quadriceps_vastus_medialis'
  | 'adductors'
  | 'calves_gastrocnemius_medial'
  | 'calves_gastrocnemius_lateral'
  | 'calves_soleus'
  | 'trapezius_upper'
  | 'trapezius_middle'
  | 'trapezius_lower'
  | 'deltoid_posterior'
  | 'rhomboids'
  | 'latissimus_dorsi'
  | 'triceps_brachii_long'
  | 'triceps_brachii_lateral'
  | 'erector_spinae'
  | 'gluteus_maximus'
  | 'hamstrings_biceps_femoris'
  | 'hamstrings_medial';
/** Role of a specific muscle inside one session. */
export type MuscleRole = 'primary' | 'secondary';
/** Persisted fine-grained selection (stable id, never a display name). */
export interface MuscleSelection {
  id: MuscleRegionId;
  role: MuscleRole;
}
/** Primary/secondary training focus for Gym sessions. */
export type GymFocus =
  | 'explosive_power'
  | 'strength'
  | 'hypertrophy'
  | 'muscular_endurance'
  | 'circuit_conditioning'
  | 'general_standard';

export interface GymExercise {
  name: string;
  muscle: GymMuscleGroup | null;
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
  notes?: string;
}

export interface MorningCheck {
  id: string;
  date: ISODate;
  sleepTime: string; // HH:mm
  wakeTime: string; // HH:mm
  sleepDurationMin: number;
  sleepQuality: number; // 1-5, 5 = excellent
  sleepDisturbance: number; // 1-5, 5 = severely disturbed
  rhr: number | null; // bpm
  hrv: number | null; // ms (rMSSD)
  fatigue: number; // 1-10, 10 = exhausted
  stress: number; // 1-10, 10 = extremely stressed
  soreness: number; // 1-10, 10 = severe soreness
  mood: number; // 1-10, 10 = excellent
  motivation: number; // 1-10, 10 = fully motivated
  wellness: number; // 1-10, 10 = feeling great
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingSession {
  id: string;
  date: ISODate;
  type: SessionType;
  /** Swimming category for Pool sessions. Null/undefined for Gym/Dryland and legacy Pool rows. */
  workoutCategory?: SwimCategory | null;
  durationMin: number;
  rpe: number; // 1-10
  distanceM: number | null;
  notes?: string;
  /** Gym-only classification metadata. Never affects Training Load. */
  bodyRegions?: GymBodyRegion[];
  /** Coarse groups kept in sync from `muscleSelections` for existing analytics and filters. */
  muscleGroups?: GymMuscleGroup[];
  /** Optional fine-grained specific muscles with primary/secondary roles. */
  muscleSelections?: MuscleSelection[];
  trainingFocus?: GymFocus | null;
  secondaryFocus?: GymFocus | null;
  exerciseCount?: number | null;
  workingSets?: number | null;
  exerciseDetails?: GymExercise[];
  createdAt: string;
}

export interface Profile {
  fullName: string;
  birthYear: number | null;
  stroke: Stroke;
  level: Level;
  weeklyHours: number | null;
  sleepNeedHours: number; // personal sleep target
  club?: string;
}

export interface Settings {
  theme: 'light' | 'dark';
  unitDistance: 'm' | 'yd';
  /** Bumped when the default look changes so existing users get the new theme once. */
  uiRev?: number;
  /** Motion preference; 'reduced' disables decorative animation/transitions. */
  motion?: 'system' | 'reduced';
  /** Interface language saved on the signed-in account. Undefined = not chosen on the account yet. */
  language?: AppLanguage;
}

export interface NilgoonData {
  schema: 1;
  profile: Profile;
  checks: MorningCheck[];
  sessions: TrainingSession[];
  settings: Settings;
}

export type StatusKey = 'good' | 'normal' | 'moderate' | 'attention' | 'none';
export type Confidence = 'full' | 'partial' | 'insufficient';

export interface ScoreComponent {
  label: string;
  score: number | null;
  weight: number;
  source: string;
}

export interface MetricScore {
  key: 'sleep' | 'fatigue' | 'recovery' | 'stress' | 'wellness' | 'readiness';
  label: string;
  value: number | null;
  confidence: Confidence;
  components: ScoreComponent[];
  formula: string;
  note?: string;
}

export interface Baseline {
  mean: number;
  sd: number;
  n: number;
  from: ISODate;
  to: ISODate;
  sdFloor: number;
}

export interface DailyReport {
  date: ISODate;
  entry: MorningCheck | null;
  scores: MetricScore[];
  readiness: MetricScore;
  status: StatusKey;
  headlines: string[];
  rhrBaseline: Baseline | null;
  hrvBaseline: Baseline | null;
  readinessBaseline: Baseline | null;
  readinessDelta: number | null;
  priorDayLoad: number | null;
  loadModifier: number;
  loadRatio: number | null;
  trainingLoadToday: number;
  trainingLoad7d: number;
  trainingLoad28d: number;
  acuteChronic: number | null;
}
