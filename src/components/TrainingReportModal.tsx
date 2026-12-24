import { useEffect, useMemo, useState } from 'react';
import type {
  GymBodyRegion,
  GymExercise,
  GymFocus,
  GymMuscleGroup,
  ISODate,
  MainSessionType,
  SwimCategory,
  TrainingSession,
} from '../lib/types';
import { todayISO } from '../lib/utils';
import { IconCheck, IconClose, IconPlus, IconTrash } from './icons';
import {
  MAIN_TYPES,
  SWIM_CATEGORIES,
  draftCategoryForEdit,
  draftTypeForEdit,
  swimCategoryMeta,
} from '../lib/workoutCategories';
import {
  BODY_REGIONS,
  GYM_FOCUSES,
  MUSCLE_GROUPS,
  bodyRegionsLabel,
  gymFocusLabel,
  isGymFocus,
  isMuscleGroup,
  musclesForRegions,
  normalizeBodyRegions,
  normalizeMuscles,
  toggleBodyRegion,
  toggleMuscle,
  validExercises,
} from '../lib/gymCategories';

type Step = 'type' | 'gym' | 'category' | 'metrics' | 'review';

interface Draft {
  date: ISODate;
  type: MainSessionType | null;
  category: SwimCategory | null;
  bodyRegions: GymBodyRegion[];
  muscleGroups: GymMuscleGroup[];
  focus: GymFocus | null;
  secondaryFocus: GymFocus | null;
  durationMin: number;
  rpe: number | null;
  distanceM: number | null;
  exerciseCount: number | null;
  workingSets: number | null;
  exercises: GymExercise[];
  notes: string;
}

const emptyExercise = (): GymExercise => ({ name: '', muscle: null, sets: 3, reps: 8, weightKg: null, notes: '' });

function clampInt(v: number | null, min: number, max: number): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function cleanExercises(list: GymExercise[]): GymExercise[] {
  return list
    .filter((e) => e.name.trim().length > 0)
    .slice(0, 40)
    .map((e) => ({
      name: e.name.trim().slice(0, 60),
      muscle: e.muscle && isMuscleGroup(e.muscle) ? e.muscle : null,
      sets: clampInt(e.sets, 0, 50),
      reps: clampInt(e.reps, 0, 1000),
      weightKg: e.weightKg === null || !Number.isFinite(e.weightKg) ? null : Math.max(0, Math.min(2000, e.weightKg)),
      notes: (e.notes ?? '').slice(0, 120),
    }));
}

function draftFor(existing: TrainingSession | null | undefined, defaultDate: ISODate): Draft {
  if (existing) {
    return {
      date: existing.date,
      type: draftTypeForEdit(existing),
      category: draftCategoryForEdit(existing),
      bodyRegions: normalizeBodyRegions(existing.bodyRegions ?? []),
      muscleGroups: normalizeMuscles(existing.bodyRegions ?? [], existing.muscleGroups ?? []),
      focus: isGymFocus(existing.trainingFocus) ? existing.trainingFocus : null,
      secondaryFocus: isGymFocus(existing.secondaryFocus) ? existing.secondaryFocus : null,
      durationMin: existing.durationMin,
      rpe: existing.rpe,
      distanceM: existing.distanceM,
      exerciseCount: existing.exerciseCount ?? null,
      workingSets: existing.workingSets ?? null,
      exercises: validExercises(existing).map((e) => ({ ...e })),
      notes: existing.notes ?? '',
    };
  }
  return {
    date: defaultDate,
    type: null,
    category: null,
    bodyRegions: [],
    muscleGroups: [],
    focus: null,
    secondaryFocus: null,
    durationMin: 90,
    rpe: null,
    distanceM: null,
    exerciseCount: null,
    workingSets: null,
    exercises: [],
    notes: '',
  };
}

/**
 * Training Report sheet.
 * Type (Pool · Gym · Dryland) → Pool: swimming category | Gym: gym classification →
 * metrics → review & save. Training load is unchanged: duration (min) × RPE.
 */
export function TrainingReportModal({
  open,
  onClose,
  onSave,
  existing = null,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => boolean | void | Promise<boolean | void>;
  existing?: TrainingSession | null;
  defaultDate?: ISODate;
}) {
  const today = todayISO();
  const startDate = defaultDate ?? today;
  const [step, setStep] = useState<Step>('type');
  const [form, setForm] = useState<Draft>(() => draftFor(existing, startDate));
  const [error, setError] = useState<string | null>(null);
  const [musclesOpen, setMusclesOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep('type');
    setForm(draftFor(existing, startDate));
    setError(null);
    setMusclesOpen(false);
    setDetailsOpen(false);
  }, [open, existing, startDate]);

  const load = useMemo(
    () => (form.durationMin > 0 && form.rpe ? Math.round(form.durationMin * form.rpe) : 0),
    [form.durationMin, form.rpe],
  );
  const steps = useMemo<Step[]>(() => {
    if (form.type === 'Pool') return ['type', 'category', 'metrics', 'review'];
    if (form.type === 'Gym') return ['type', 'gym', 'metrics', 'review'];
    return ['type', 'metrics', 'review'];
  }, [form.type]);
  const stepIdx = Math.max(1, steps.indexOf(step) + 1);
  const totalSteps = steps.length;

  if (!open) return null;

  const isPool = form.type === 'Pool';
  const isGym = form.type === 'Gym';
  const typeMeta = MAIN_TYPES.find((t) => t.type === form.type);
  const catMeta = swimCategoryMeta(form.category);
  const regionTitle = bodyRegionsLabel(form.bodyRegions);
  const relevantMuscles = musclesForRegions(form.bodyRegions);
  const gymValid = form.bodyRegions.length > 0 && form.focus !== null;
  const metricsValid =
    Number.isFinite(form.durationMin) &&
    form.durationMin >= 5 &&
    form.durationMin <= 360 &&
    form.rpe !== null &&
    (isGym ||
      form.distanceM === null ||
      (form.distanceM >= 0 && form.distanceM <= 30000));

  const nextDisabled =
    step === 'type'
      ? form.type === null
      : step === 'gym'
        ? !gymValid
        : step === 'category'
          ? form.category === null
          : step === 'metrics'
            ? !metricsValid
            : false;

  const pickType = (t: MainSessionType) => {
    setError(null);
    setForm((f) => ({ ...f, type: t }));
    if (t === 'Pool') {
      // Pool opens the dedicated swimming-category screen instead of the metrics screen.
      setStep('category');
    }
  };

  const toggleRegion = (id: GymBodyRegion) => {
    setError(null);
    setForm((f) => {
      const nextRegions = toggleBodyRegion(f.bodyRegions, id);
      return {
        ...f,
        bodyRegions: nextRegions,
        muscleGroups: normalizeMuscles(nextRegions, f.muscleGroups),
      };
    });
  };

  const toggleMuscleChip = (id: GymMuscleGroup) => {
    setForm((f) => ({ ...f, muscleGroups: toggleMuscle(f.muscleGroups, id, f.bodyRegions) }));
  };

  const pickFocus = (id: GymFocus) => {
    setError(null);
    setForm((f) => ({
      ...f,
      focus: id,
      secondaryFocus: f.secondaryFocus === id ? null : f.secondaryFocus,
    }));
  };

  const next = () => {
    if (step === 'type') {
      if (!form.type) return setError('Pick a training type to continue.');
      setError(null);
      setStep(form.type === 'Pool' ? 'category' : form.type === 'Gym' ? 'gym' : 'metrics');
      return;
    }
    if (step === 'gym') {
      if (!form.bodyRegions.length) return setError('Select at least one body area to continue.');
      if (!form.focus) return setError('Choose a primary training focus to continue.');
      setError(null);
      setStep('metrics');
      return;
    }
    if (step === 'category') {
      if (!form.category) return setError('Choose a swimming workout category to continue.');
      setError(null);
      setStep('metrics');
      return;
    }
    if (step === 'metrics') {
      if (!Number.isFinite(form.durationMin) || form.durationMin < 5 || form.durationMin > 360)
        return setError('Duration must be between 5 and 360 minutes.');
      if (!form.rpe) return setError('Pick an RPE from 1 to 10.');
      if (!isGym && form.distanceM !== null && (form.distanceM < 0 || form.distanceM > 30000))
        return setError('Distance must be between 0 and 30,000 m.');
      setError(null);
      setStep('review');
    }
  };

  const back = () => {
    setError(null);
    if (step === 'category') setStep('type');
    else if (step === 'gym') setStep('type');
    else if (step === 'metrics') setStep(isPool ? 'category' : isGym ? 'gym' : 'type');
    else if (step === 'review') setStep('metrics');
  };

  const save = () => {
    if (!form.date) return setError('Choose a session date.');
    if (form.date > today) return setError('Future sessions cannot be logged.');
    if (!form.type || !form.rpe) return setError('Complete the workout type and RPE first.');
    if (form.type === 'Pool' && !form.category) return setError('Choose a swimming workout category first.');
    if (form.type === 'Gym') {
      if (!form.bodyRegions.length) return setError('Select at least one body area first.');
      if (!form.focus) return setError('Choose a primary training focus first.');
    }
    setError(null);
    const exercises = isGym ? cleanExercises(form.exercises) : [];
    const gymDraft = isGym
      ? {
          bodyRegions: normalizeBodyRegions(form.bodyRegions),
          muscleGroups: normalizeMuscles(form.bodyRegions, form.muscleGroups),
          trainingFocus: form.focus,
          secondaryFocus: form.secondaryFocus && form.secondaryFocus !== form.focus ? form.secondaryFocus : null,
          exerciseCount: form.exerciseCount ?? (exercises.length ? exercises.length : null),
          workingSets:
            form.workingSets ??
            (() => {
              const total = exercises.reduce((a, e) => a + (e.sets ?? 0), 0);
              return total > 0 ? total : null;
            })(),
          exerciseDetails: exercises,
        }
      : {
          bodyRegions: [] as GymBodyRegion[],
          muscleGroups: [] as GymMuscleGroup[],
          trainingFocus: null,
          secondaryFocus: null,
          exerciseCount: null,
          workingSets: null,
          exerciseDetails: [] as GymExercise[],
        };
    onSave(
      {
        date: form.date,
        type: form.type,
        workoutCategory: form.type === 'Pool' ? form.category : null,
        durationMin: Math.round(form.durationMin),
        rpe: Math.round(form.rpe),
        distanceM: isGym ? null : form.distanceM === null ? null : Math.round(form.distanceM),
        notes: form.notes.slice(0, 300),
        ...gymDraft,
      },
      existing?.id,
    );
    onClose();
  };

  const stepTitle =
    step === 'type'
      ? 'Training type'
      : step === 'gym'
        ? 'Gym workout'
        : step === 'category'
          ? 'Swimming workout'
          : step === 'metrics'
            ? 'Workout metrics'
            : 'Review & save';

  const headTitle =
    step === 'gym' ? 'Gym Workout' : `${isGym ? '🏋️' : '🏊'} ${existing ? 'Edit Training Report' : 'Training Report'}`;
  const headSub =
    step === 'type'
      ? 'Choose what kind of session you did.'
      : step === 'gym'
        ? 'Tell us what you trained today.'
        : step === 'category'
          ? 'Pick the focus of today’s pool session.'
          : 'Log today’s workout in a few quick steps.';

  const setEx = (idx: number, patch: Partial<GymExercise>) => {
    setForm((f) => ({
      ...f,
      exercises: f.exercises.map((e, i) => (i === idx ? { ...e, ...patch } : e)),
    }));
  };

  const selectedExerciseCount = cleanExercises(form.exercises).length;
  const derivedSetTotal = form.exercises.reduce((a, e) => a + (e.sets ?? 0), 0);

  return (
    <div className="overlay tr-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal tr-modal${step === 'category' || step === 'gym' ? ' tr-modal-wide' : ''}${
          isGym ? ' tr-modal-gym' : ''
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-title"
      >
        <div className="tr-head">
          <div>
            <h2 id="tr-title">{headTitle}</h2>
            <div className="sub">{headSub}</div>
          </div>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close">
            <IconClose size={16} />
          </button>
        </div>

        <div className="tr-progress" aria-label={`Step ${stepIdx} of ${totalSteps}`}>
          <div className="tr-progress-track">
            <i style={{ width: `${(stepIdx / totalSteps) * 100}%` }} />
          </div>
          <div className="tr-progress-row">
            <span>
              Step {stepIdx} of {totalSteps} · {stepTitle}
            </span>
            {form.type && step !== 'type' && (
              <button
                type="button"
                className="tr-crumb"
                onClick={() => {
                  setError(null);
                  setStep('type');
                }}
              >
                {typeMeta?.icon}{' '}
                {isPool && catMeta
                  ? `Pool — ${catMeta.title}`
                  : isGym && regionTitle
                    ? `Gym — ${regionTitle}`
                    : form.type}
              </button>
            )}
          </div>
        </div>

        <div className="tr-body">
          {step === 'type' && (
            <div className="tr-step" key="type">
              <div className="tr-section-title">🏊 Workout</div>
              <label className="tr-label">Training Type</label>
              <div className="tr-type-grid tr-type-grid-3">
                {MAIN_TYPES.map((t) => (
                  <button
                    key={t.type}
                    type="button"
                    className={`tr-type ${form.type === t.type ? 'active' : ''}`}
                    onClick={() => pickType(t.type)}
                    aria-pressed={form.type === t.type}
                  >
                    <span className="tr-type-icon" aria-hidden="true">
                      {t.icon}
                    </span>
                    <span className="tr-type-name">{t.label}</span>
                    <span className="tr-type-desc">{t.desc}</span>
                    {t.type === 'Pool' && <span className="tr-type-hint">6 swimming categories</span>}
                    {t.type === 'Gym' && <span className="tr-type-hint">Body areas + training focus</span>}
                  </button>
                ))}
              </div>
              <div className="tr-scale-note">
                Pool asks for a swimming category. Gym asks what you trained and why. Dryland keeps its normal flow.
              </div>
            </div>
          )}

          {step === 'gym' && (
            <div className="tr-step tr-gym" key="gym">
              <div className="tr-section-title">💪 Body Area / Muscle Group</div>
              <div className="tg-region-grid" role="group" aria-label="Body areas trained">
                {BODY_REGIONS.map((b) => {
                  const active = form.bodyRegions.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`tg-region${active ? ' active' : ''}`}
                      onClick={() => toggleRegion(b.id)}
                      aria-pressed={active}
                    >
                      <span className="tg-region-top">
                        <span className="tg-region-icon" aria-hidden="true">
                          {b.icon}
                        </span>
                        <span className="tg-check">{active ? <IconCheck size={13} /> : null}</span>
                      </span>
                      <span className="tg-region-name">{b.title}</span>
                      <span className="tg-region-desc">{b.desc}</span>
                    </button>
                  );
                })}
              </div>
              <div className="tg-selection-line">
                {form.bodyRegions.length
                  ? `Selected: ${regionTitle}`
                  : 'Select one or more areas — selecting all three becomes Full Body.'}
              </div>

              <button
                type="button"
                className="tg-accordion-toggle"
                onClick={() => setMusclesOpen((v) => !v)}
                aria-expanded={musclesOpen}
              >
                <span>Select Specific Muscles (Optional)</span>
                <span className="tg-acc-meta">
                  {form.muscleGroups.length ? `${form.muscleGroups.length} selected` : 'Not required'}
                  <span className={`tg-chev${musclesOpen ? ' open' : ''}`} aria-hidden="true">
                    ▾
                  </span>
                </span>
              </button>
              {musclesOpen &&
                (form.bodyRegions.length === 0 ? (
                  <div className="tg-empty-note">Pick a body area above to see its muscle groups.</div>
                ) : (
                  <div className="tg-muscle-wrap">
                    {['Upper Body', 'Lower Body', 'Core'].map((heading) => {
                      const groups = relevantMuscles.filter((m) => m.heading === heading);
                      if (!groups.length) return null;
                      return (
                        <div className="tg-muscle-group" key={heading}>
                          <div className="tg-muscle-heading">{heading}</div>
                          <div className="tg-muscle-chips">
                            {groups.map((m) => {
                              const active = form.muscleGroups.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  className={`tg-muscle-chip${active ? ' active' : ''}`}
                                  onClick={() => toggleMuscleChip(m.id)}
                                  aria-pressed={active}
                                >
                                  {active && <IconCheck size={12} />}
                                  {m.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}

              <div className="tr-section-title tg-focus-title">⚡ Training Focus</div>
              <div className="tg-focus-sub">What was the primary purpose of today&apos;s gym session?</div>
              <div className="tg-focus-grid" role="group" aria-label="Primary training focus">
                {GYM_FOCUSES.map((f) => {
                  const active = form.focus === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`tg-focus${active ? ' active' : ''}`}
                      onClick={() => pickFocus(f.id)}
                      aria-pressed={active}
                    >
                      <span className="tg-focus-icon" aria-hidden="true">
                        {f.icon}
                      </span>
                      <span className="tg-focus-text">
                        <span className="tg-focus-name">{f.title}</span>
                        <span className="tg-focus-desc">{f.desc}</span>
                      </span>
                      <span className={`tg-radio${active ? ' active' : ''}`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>

              <div className="tg-secondary">
                <label htmlFor="tr-secondary-focus">Secondary focus (optional)</label>
                <select
                  id="tr-secondary-focus"
                  value={form.secondaryFocus ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      secondaryFocus: isGymFocus(e.target.value) ? (e.target.value as GymFocus) : null,
                    })
                  }
                >
                  <option value="">None — primary focus only</option>
                  {GYM_FOCUSES.filter((f) => f.id !== form.focus).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
                {!form.focus && <div className="tr-scale-note">Pick a primary focus first.</div>}
              </div>
            </div>
          )}

          {step === 'category' && (
            <div className="tr-step" key="category">
              <div className="tr-section-title">🌊 Swimming workout category</div>
              <div className="tr-cat-grid" role="group" aria-label="Swimming workout categories">
                {SWIM_CATEGORIES.map((c) => {
                  const active = form.category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`tr-cat ${active ? 'active' : ''}`}
                      onClick={() => {
                        setForm((f) => ({ ...f, category: c.id }));
                        setError(null);
                      }}
                      aria-pressed={active}
                    >
                      <span className="tr-cat-top">
                        <span className="tr-cat-icon" aria-hidden="true">
                          {c.icon}
                        </span>
                        <span className="tr-cat-num">{active ? <IconCheck size={14} /> : c.num}</span>
                      </span>
                      <span className="tr-cat-name">{c.title}</span>
                      <span className="tr-cat-desc">{c.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 'metrics' && (
            <div className="tr-step" key="metrics">
              <div className="tr-section-title">📊 Workout Metrics</div>
              {isGym ? (
                <div className="tg-metrics-hero">
                  <div className="tg-mh-top">
                    <span className="tg-mh-kind">🏋️ GYM</span>
                    <button type="button" className="tg-edit-link" onClick={() => setStep('gym')}>
                      Edit
                    </button>
                  </div>
                  <div className="tg-mh-body">{regionTitle || '—'}</div>
                  <div className="tg-mh-chips">
                    <span className="tg-chip">{gymFocusLabel(form.focus)}</span>
                    {form.secondaryFocus && form.secondaryFocus !== form.focus && (
                      <span className="tg-chip ghost">+ {gymFocusLabel(form.secondaryFocus)}</span>
                    )}
                  </div>
                </div>
              ) : (
                form.type && (
                  <div className="tr-picked">
                    <span aria-hidden="true">{isPool ? (catMeta?.icon ?? '🏊') : typeMeta?.icon}</span>
                    <strong>{isPool && catMeta ? `Pool — ${catMeta.title}` : form.type}</strong>
                  </div>
                )
              )}

              <div className="field">
                <label htmlFor="tr-duration">Duration (minutes)</label>
                <input
                  id="tr-duration"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={360}
                  value={form.durationMin}
                  onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}
                />
              </div>

              <div className="field">
                <label>RPE — how hard was it?</label>
                <div className="rpe-grid" role="group" aria-label="RPE 1 to 10">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`rpe-pill ${form.rpe === n ? 'active' : ''}`}
                      onClick={() => {
                        setForm({ ...form, rpe: n });
                        setError(null);
                      }}
                      aria-pressed={form.rpe === n}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="tr-selected">
                  Selected: {form.rpe ?? '–'} / 10 {form.durationMin >= 5 && form.rpe ? `· ${load} AU load` : ''}
                </div>
                <div className="tr-scale-note">1 = very easy · 5 = moderate · 10 = maximal</div>
              </div>

              {!isGym && (
                <div className="field">
                  <label htmlFor="tr-distance">Distance in metres (optional)</label>
                  <input
                    id="tr-distance"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={30000}
                    placeholder="e.g. 4000"
                    value={form.distanceM ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, distanceM: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </div>
              )}

              {isGym && (
                <>
                  <div className="field-row tg-optional-row">
                    <div className="field">
                      <label htmlFor="tr-excount">Total exercises (optional)</label>
                      <input
                        id="tr-excount"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={100}
                        placeholder="e.g. 6"
                        value={form.exerciseCount ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, exerciseCount: e.target.value === '' ? null : Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="tr-sets">Total working sets (optional)</label>
                      <input
                        id="tr-sets"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={400}
                        placeholder="e.g. 18"
                        value={form.workingSets ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, workingSets: e.target.value === '' ? null : Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="tg-accordion-toggle"
                    onClick={() => setDetailsOpen((v) => !v)}
                    aria-expanded={detailsOpen}
                  >
                    <span>Exercise Details</span>
                    <span className="tg-acc-meta">
                      {form.exercises.length ? `${form.exercises.length} added` : 'Optional'}
                      <span className={`tg-chev${detailsOpen ? ' open' : ''}`} aria-hidden="true">
                        ▾
                      </span>
                    </span>
                  </button>

                  {detailsOpen && (
                    <div className="tg-exercise-wrap">
                      {form.exercises.length === 0 && (
                        <div className="tg-empty-note">
                          Add exercises if you want exercise-level tracking. A simple session can skip this.
                        </div>
                      )}
                      {form.exercises.map((ex, idx) => (
                        <div className="tg-exercise" key={idx}>
                          <div className="tg-exercise-head">
                            <span>Exercise {idx + 1}</span>
                            <button
                              type="button"
                              className="tg-remove"
                              onClick={() =>
                                setForm((f) => ({ ...f, exercises: f.exercises.filter((_, i) => i !== idx) }))
                              }
                              aria-label={`Remove exercise ${idx + 1}`}
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                          <div className="tg-ex-grid">
                            <div className="field tg-ex-name">
                              <label htmlFor={`tr-ex-name-${idx}`}>Exercise name</label>
                              <input
                                id={`tr-ex-name-${idx}`}
                                placeholder="e.g. Back Squat"
                                maxLength={60}
                                value={ex.name}
                                onChange={(e) => setEx(idx, { name: e.target.value })}
                              />
                            </div>
                            <div className="field">
                              <label htmlFor={`tr-ex-muscle-${idx}`}>Target muscle</label>
                              <select
                                id={`tr-ex-muscle-${idx}`}
                                value={ex.muscle ?? ''}
                                onChange={(e) =>
                                  setEx(idx, { muscle: isMuscleGroup(e.target.value) ? (e.target.value as GymMuscleGroup) : null })
                                }
                              >
                                <option value="">—</option>
                                {(relevantMuscles.length ? relevantMuscles : MUSCLE_GROUPS).map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="field">
                              <label htmlFor={`tr-ex-sets-${idx}`}>Sets</label>
                              <input
                                id={`tr-ex-sets-${idx}`}
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={50}
                                value={ex.sets ?? ''}
                                onChange={(e) =>
                                  setEx(idx, { sets: e.target.value === '' ? null : Number(e.target.value) })
                                }
                              />
                            </div>
                            <div className="field">
                              <label htmlFor={`tr-ex-reps-${idx}`}>Reps</label>
                              <input
                                id={`tr-ex-reps-${idx}`}
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={1000}
                                value={ex.reps ?? ''}
                                onChange={(e) =>
                                  setEx(idx, { reps: e.target.value === '' ? null : Number(e.target.value) })
                                }
                              />
                            </div>
                            <div className="field">
                              <label htmlFor={`tr-ex-weight-${idx}`}>Weight (kg)</label>
                              <input
                                id={`tr-ex-weight-${idx}`}
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={2000}
                                placeholder="BW / 60"
                                value={ex.weightKg ?? ''}
                                onChange={(e) =>
                                  setEx(idx, { weightKg: e.target.value === '' ? null : Number(e.target.value) })
                                }
                              />
                            </div>
                            <div className="field tg-ex-notes">
                              <label htmlFor={`tr-ex-notes-${idx}`}>Notes (optional)</label>
                              <input
                                id={`tr-ex-notes-${idx}`}
                                placeholder="Tempo, rest, feel"
                                maxLength={120}
                                value={ex.notes ?? ''}
                                onChange={(e) => setEx(idx, { notes: e.target.value })}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm tg-add-ex"
                        onClick={() => setForm((f) => ({ ...f, exercises: [...f.exercises, emptyExercise()] }))}
                        disabled={form.exercises.length >= 40}
                      >
                        <IconPlus size={14} /> Add exercise
                      </button>
                      {form.exercises.length > 0 && (
                        <div className="tr-scale-note">
                          {selectedExerciseCount} named exercise{selectedExerciseCount === 1 ? '' : 's'}
                          {derivedSetTotal > 0 ? ` · ${derivedSetTotal} sets from details` : ''}
                          {form.exerciseCount === null || form.workingSets === null
                            ? ' · blank totals are filled from these entries when you save.'
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {step === 'review' && (
            <div className="tr-step" key="review">
              <div className="tr-section-title">✅ Review &amp; save</div>
              {isGym ? (
                <div className="tg-summary">
                  <div className="tg-summary-head">
                    <span className="tg-summary-kind">GYM WORKOUT</span>
                    <span className="tg-summary-edit">
                      <button type="button" className="tg-edit-link" onClick={() => setStep('gym')}>
                        Edit classification
                      </button>
                      <button type="button" className="tg-edit-link" onClick={() => setStep('metrics')}>
                        Edit metrics
                      </button>
                    </span>
                  </div>
                  <div className="tg-sum-grid">
                    <div className="tg-sum-cell">
                      <span>Body Areas</span>
                      <strong>{regionTitle || '—'}</strong>
                    </div>
                    <div className="tg-sum-cell">
                      <span>Primary Focus</span>
                      <strong>{gymFocusLabel(form.focus)}</strong>
                    </div>
                    {form.muscleGroups.length > 0 && (
                      <div className="tg-sum-cell wide">
                        <span>Muscle Groups</span>
                        <strong>
                          {form.muscleGroups
                            .map((m) => MUSCLE_GROUPS.find((g) => g.id === m)?.label ?? m)
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                    {form.secondaryFocus && form.secondaryFocus !== form.focus && (
                      <div className="tg-sum-cell">
                        <span>Secondary Focus</span>
                        <strong>{gymFocusLabel(form.secondaryFocus)}</strong>
                      </div>
                    )}
                    <div className="tg-sum-cell">
                      <span>Duration</span>
                      <strong>{form.durationMin} minutes</strong>
                    </div>
                    <div className="tg-sum-cell">
                      <span>RPE</span>
                      <strong>
                        {form.rpe ?? '—'} / 10
                      </strong>
                    </div>
                    <div className="tg-sum-cell">
                      <span>Exercises</span>
                      <strong>
                        {form.exerciseCount ?? (selectedExerciseCount || '—')}
                        {form.workingSets ?? derivedSetTotal
                          ? ` · ${form.workingSets ?? derivedSetTotal} sets`
                          : ''}
                      </strong>
                    </div>
                    <div className="tg-sum-cell">
                      <span>Session load</span>
                      <strong className="tg-load">{load} AU</strong>
                    </div>
                  </div>
                  {selectedExerciseCount > 0 && (
                    <div className="tg-sum-exercises">
                      <div className="tg-sum-ex-title">Exercise details</div>
                      {cleanExercises(form.exercises).map((e, i) => (
                        <div className="tg-sum-ex-row" key={i}>
                          <span className="tg-sum-ex-name">{e.name}</span>
                          <span className="tg-sum-ex-meta">
                            {e.muscle ? `${MUSCLE_GROUPS.find((m) => m.id === e.muscle)?.label} · ` : ''}
                            {e.sets ?? '—'} × {e.reps ?? '—'}
                            {e.weightKg !== null ? ` · ${e.weightKg} kg` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="tr-summary">
                  <div className="tr-sum-row">
                    <span>Training type</span>
                    <strong>
                      {typeMeta?.icon} {form.type ?? '—'}
                    </strong>
                  </div>
                  {isPool && (
                    <div className="tr-sum-row">
                      <span>Swimming category</span>
                      <strong>
                        {catMeta?.icon} {catMeta?.title ?? '—'}
                      </strong>
                    </div>
                  )}
                  <div className="tr-sum-row">
                    <span>Duration</span>
                    <strong>{form.durationMin} min</strong>
                  </div>
                  <div className="tr-sum-row">
                    <span>RPE</span>
                    <strong>{form.rpe ?? '—'} / 10</strong>
                  </div>
                  <div className="tr-sum-row">
                    <span>Distance</span>
                    <strong>{form.distanceM ? `${form.distanceM.toLocaleString()} m` : '—'}</strong>
                  </div>
                  <div className="tr-sum-row total">
                    <span>Session load</span>
                    <strong>{load} AU</strong>
                  </div>
                </div>
              )}

              <div className="field">
                <label htmlFor="tr-date">Date</label>
                <input
                  id="tr-date"
                  type="date"
                  max={today}
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="tr-notes">Notes (optional)</label>
                <textarea
                  id="tr-notes"
                  rows={2}
                  maxLength={300}
                  placeholder={isGym ? 'How the session felt, cues, anything notable' : 'Main set, feel, incidents'}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
              {isGym && (
                <div className="tr-scale-note">
                  Training Load is duration × RPE. Gym classification is stored as metadata and does not change load.
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="err" role="alert" style={{ marginTop: 8 }}>
              {error}
            </div>
          )}
        </div>

        <div className="tr-foot">
          {step !== 'type' ? (
            <button type="button" className="btn btn-ghost" onClick={back}>
              Back
            </button>
          ) : (
            <span />
          )}
          {step !== 'review' ? (
            <button type="button" className="btn btn-primary" onClick={next} disabled={nextDisabled}>
              {step === 'category' || step === 'gym' ? 'Continue' : 'Next'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={save}>
              Save report
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
