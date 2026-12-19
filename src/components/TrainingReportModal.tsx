import { useEffect, useMemo, useState } from 'react';
import type { ISODate, MainSessionType, SwimCategory, TrainingSession } from '../lib/types';
import { todayISO } from '../lib/utils';
import { IconCheck, IconClose } from './icons';
import {
  MAIN_TYPES,
  SWIM_CATEGORIES,
  draftCategoryForEdit,
  draftTypeForEdit,
  swimCategoryMeta,
} from '../lib/workoutCategories';

type Step = 'type' | 'category' | 'metrics' | 'review';

interface Draft {
  date: ISODate;
  type: MainSessionType | null;
  category: SwimCategory | null;
  durationMin: number;
  rpe: number | null;
  distanceM: number | null;
  notes: string;
}

function draftFor(existing: TrainingSession | null | undefined, defaultDate: ISODate): Draft {
  if (existing) {
    return {
      date: existing.date,
      type: draftTypeForEdit(existing),
      category: draftCategoryForEdit(existing),
      durationMin: existing.durationMin,
      rpe: existing.rpe,
      distanceM: existing.distanceM,
      notes: existing.notes ?? '',
    };
  }
  return { date: defaultDate, type: null, category: null, durationMin: 90, rpe: null, distanceM: null, notes: '' };
}

/**
 * Training Report sheet.
 * Type (Pool · Gym · Dryland) → [Pool only: swimming category] → metrics → review & save.
 * Training load is unchanged: duration (min) × RPE.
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
  onSave: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => void;
  existing?: TrainingSession | null;
  defaultDate?: ISODate;
}) {
  const today = todayISO();
  const startDate = defaultDate ?? today;
  const [step, setStep] = useState<Step>('type');
  const [form, setForm] = useState<Draft>(() => draftFor(existing, startDate));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('type');
    setForm(draftFor(existing, startDate));
    setError(null);
  }, [open, existing, startDate]);

  const load = useMemo(
    () => (form.durationMin > 0 && form.rpe ? Math.round(form.durationMin * form.rpe) : 0),
    [form.durationMin, form.rpe],
  );
  const steps = useMemo<Step[]>(
    () => (form.type === 'Pool' ? ['type', 'category', 'metrics', 'review'] : ['type', 'metrics', 'review']),
    [form.type],
  );
  const stepIdx = Math.max(1, steps.indexOf(step) + 1);
  const totalSteps = steps.length;

  if (!open) return null;

  const isPool = form.type === 'Pool';
  const typeMeta = MAIN_TYPES.find((t) => t.type === form.type);
  const catMeta = swimCategoryMeta(form.category);
  const metricsValid =
    Number.isFinite(form.durationMin) &&
    form.durationMin >= 5 &&
    form.durationMin <= 360 &&
    form.rpe !== null &&
    (form.distanceM === null || (form.distanceM >= 0 && form.distanceM <= 30000));

  const nextDisabled =
    step === 'type'
      ? form.type === null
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

  const next = () => {
    if (step === 'type') {
      if (!form.type) return setError('Pick a training type to continue.');
      setError(null);
      setStep(form.type === 'Pool' ? 'category' : 'metrics');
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
      if (form.distanceM !== null && (form.distanceM < 0 || form.distanceM > 30000))
        return setError('Distance must be between 0 and 30,000 m.');
      setError(null);
      setStep('review');
    }
  };

  const back = () => {
    setError(null);
    if (step === 'category') setStep('type');
    else if (step === 'metrics') setStep(form.type === 'Pool' ? 'category' : 'type');
    else if (step === 'review') setStep('metrics');
  };

  const save = () => {
    if (!form.date) return setError('Choose a session date.');
    if (form.date > today) return setError('Future sessions cannot be logged.');
    if (!form.type || !form.rpe) return setError('Complete the workout type and RPE first.');
    if (form.type === 'Pool' && !form.category) return setError('Choose a swimming workout category first.');
    setError(null);
    onSave(
      {
        date: form.date,
        type: form.type,
        workoutCategory: form.type === 'Pool' ? form.category : null,
        durationMin: Math.round(form.durationMin),
        rpe: Math.round(form.rpe),
        distanceM: form.distanceM === null ? null : Math.round(form.distanceM),
        notes: form.notes.slice(0, 300),
      },
      existing?.id,
    );
    onClose();
  };

  const stepTitle =
    step === 'type'
      ? 'Training type'
      : step === 'category'
        ? 'Swimming workout'
        : step === 'metrics'
          ? 'Workout metrics'
          : 'Review & save';

  return (
    <div className="overlay tr-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal tr-modal${step === 'category' ? ' tr-modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-title"
      >
        <div className="tr-head">
          <div>
            <h2 id="tr-title">🏊 {existing ? 'Edit Training Report' : 'Training Report'}</h2>
            <div className="sub">
              {step === 'type'
                ? 'Choose what kind of session you did.'
                : step === 'category'
                  ? 'Pick the focus of today’s pool session.'
                  : 'Log today’s workout in a few quick steps.'}
            </div>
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
                {typeMeta?.icon} {isPool && catMeta ? `Pool — ${catMeta.title}` : form.type}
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
                  </button>
                ))}
              </div>
              <div className="tr-scale-note">
                Gym and Dryland keep their normal flow. Race Simulation and Recovery are inside Pool.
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
              {form.type && (
                <div className="tr-picked">
                  <span aria-hidden="true">{isPool ? (catMeta?.icon ?? '🏊') : typeMeta?.icon}</span>
                  <strong>{isPool && catMeta ? `Pool — ${catMeta.title}` : form.type}</strong>
                </div>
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
                  onChange={(e) => setForm({ ...form, distanceM: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="tr-step" key="review">
              <div className="tr-section-title">✅ Review &amp; save</div>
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
                  placeholder="Main set, feel, incidents"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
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
              {step === 'category' ? 'Continue' : 'Next'}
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
