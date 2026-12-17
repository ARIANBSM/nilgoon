import { useEffect, useMemo, useState } from 'react';
import type { ISODate, SessionType, TrainingSession } from '../lib/types';
import { todayISO } from '../lib/utils';
import { IconClose } from './icons';

const TYPE_META: { type: SessionType; icon: string; label: string; desc: string }[] = [
  { type: 'Pool', icon: '🏊', label: 'Pool', desc: 'Water session' },
  { type: 'Gym', icon: '🏋️', label: 'Gym', desc: 'Strength work' },
  { type: 'Dryland', icon: '🤸', label: 'Dryland', desc: 'Conditioning' },
  { type: 'Competition', icon: '🏁', label: 'Race sim', desc: 'Time trial / meet' },
  { type: 'Recovery', icon: '🧘', label: 'Recovery', desc: 'Easy & mobility' },
];

interface Draft {
  date: ISODate;
  type: SessionType | null;
  durationMin: number;
  rpe: number | null;
  distanceM: number | null;
  notes: string;
}

function draftFor(existing: TrainingSession | null | undefined, defaultDate: ISODate): Draft {
  if (existing) {
    return {
      date: existing.date,
      type: existing.type,
      durationMin: existing.durationMin,
      rpe: existing.rpe,
      distanceM: existing.distanceM,
      notes: existing.notes ?? '',
    };
  }
  return { date: defaultDate, type: null, durationMin: 90, rpe: null, distanceM: null, notes: '' };
}

/** Three-step Training Report sheet — type → metrics → review. */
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
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<Draft>(() => draftFor(existing, startDate));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setForm(draftFor(existing, startDate));
    setError(null);
  }, [open, existing, startDate]);

  const load = useMemo(
    () => (form.durationMin > 0 && form.rpe ? Math.round(form.durationMin * form.rpe) : 0),
    [form.durationMin, form.rpe],
  );

  if (!open) return null;

  const canNext = step === 1 ? form.type !== null : step === 2 ? form.rpe !== null && form.durationMin >= 5 && form.durationMin <= 360 : true;

  const next = () => {
    if (step === 1) {
      if (!form.type) return setError('Pick a training type to continue.');
      setError(null);
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!Number.isFinite(form.durationMin) || form.durationMin < 5 || form.durationMin > 360)
        return setError('Duration must be between 5 and 360 minutes.');
      if (!form.rpe) return setError('Pick an RPE from 1 to 10.');
      if (form.distanceM !== null && (form.distanceM < 0 || form.distanceM > 30000))
        return setError('Distance must be between 0 and 30,000 m.');
      setError(null);
      setStep(3);
    }
  };

  const back = () => {
    setError(null);
    setStep((s) => (s === 3 ? 2 : 1));
  };

  const save = () => {
    if (!form.date) return setError('Choose a session date.');
    if (form.date > today) return setError('Future sessions cannot be logged.');
    if (!form.type || !form.rpe) return setError('Complete the workout type and RPE first.');
    setError(null);
    onSave(
      {
        date: form.date,
        type: form.type,
        durationMin: Math.round(form.durationMin),
        rpe: Math.round(form.rpe),
        distanceM: form.distanceM === null ? null : Math.round(form.distanceM),
        notes: form.notes.slice(0, 300),
      },
      existing?.id,
    );
    onClose();
  };

  const typeMeta = TYPE_META.find((t) => t.type === form.type);

  return (
    <div className="overlay tr-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal tr-modal" role="dialog" aria-modal="true" aria-labelledby="tr-title">
        <div className="tr-head">
          <div>
            <h2 id="tr-title">🏊 {existing ? 'Edit Training Report' : 'Training Report'}</h2>
            <div className="sub">Log today’s workout in three quick steps.</div>
          </div>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close">
            <IconClose size={16} />
          </button>
        </div>

        <div className="tr-progress" aria-label={`Step ${step} of 3`}>
          <div className="tr-progress-track">
            <i style={{ width: `${(step / 3) * 100}%` }} />
          </div>
          <span>Step {step} of 3</span>
        </div>

        <div className="tr-body">
          {step === 1 && (
            <>
              <div className="tr-section-title">🏊 Workout</div>
              <label className="tr-label">Training Type</label>
              <div className="tr-type-grid">
                {TYPE_META.map((t) => (
                  <button
                    key={t.type}
                    type="button"
                    className={`tr-type ${form.type === t.type ? 'active' : ''}`}
                    onClick={() => {
                      setForm({ ...form, type: t.type });
                      setError(null);
                    }}
                    aria-pressed={form.type === t.type}
                  >
                    <span className="tr-type-icon" aria-hidden="true">
                      {t.icon}
                    </span>
                    <span className="tr-type-name">{t.label}</span>
                    <span className="tr-type-desc">{t.desc}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="tr-section-title">📊 Workout Metrics</div>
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
            </>
          )}

          {step === 3 && (
            <>
              <div className="tr-section-title">✅ Review &amp; save</div>
              <div className="tr-summary">
                <div className="tr-sum-row">
                  <span>Type</span>
                  <strong>
                    {typeMeta?.icon} {typeMeta?.label ?? '—'}
                  </strong>
                </div>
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
            </>
          )}

          {error && (
            <div className="err" role="alert" style={{ marginTop: 8 }}>
              {error}
            </div>
          )}
        </div>

        <div className="tr-foot">
          {step > 1 ? (
            <button type="button" className="btn btn-ghost" onClick={back}>
              Back
            </button>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <button type="button" className="btn btn-primary" onClick={next} disabled={!canNext && step === 2 && !form.rpe}>
              Next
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
