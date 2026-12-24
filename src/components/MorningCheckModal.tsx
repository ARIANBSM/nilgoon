import { useEffect, useMemo, useState } from 'react';
import type { MorningCheck, Profile } from '../lib/types';
import type { CheckDraft } from '../lib/storage';
import { fmtDuration, fmtClock, relativeDay, sleepDurationMinutes, todayISO, addDays } from '../lib/utils';
import { sleepScore } from '../lib/scoring';
import { Bar, StatusPill } from './ui';
import { IconClose, IconCheck } from './icons';

interface Props {
  open: boolean;
  onClose: () => void;
  onSave: (draft: CheckDraft) => boolean | Promise<boolean>;
  onDelete?: (id: string) => boolean | void | Promise<boolean | void>;
  profile: Profile;
  initialDate: string;
  existing?: MorningCheck | null;
  /** Submitted more than 10 minutes ago — read-only (view only). */
  locked?: boolean;
}

type Errors = Record<string, string>;

const DEFAULTS: CheckDraft = {
  date: todayISO(),
  sleepTime: '22:30',
  wakeTime: '06:30',
  sleepQuality: 4,
  sleepDisturbance: 2,
  rhr: null,
  hrv: null,
  fatigue: 3,
  stress: 3,
  soreness: 3,
  mood: 8,
  motivation: 8,
  wellness: 8,
  notes: '',
};

const SLIDERS: {
  key: keyof CheckDraft;
  label: string;
  desc: string;
  min: number;
  max: number;
  low: string;
  high: string;
}[] = [
  { key: 'sleepQuality', label: 'Sleep quality', desc: 'How well did you sleep?', min: 1, max: 5, low: 'Very poor', high: 'Excellent' },
  { key: 'sleepDisturbance', label: 'Sleep disturbance', desc: 'Waking, restlessness, noise', min: 1, max: 5, low: 'None', high: 'Severe' },
  { key: 'fatigue', label: 'Fatigue', desc: 'Perceived tiredness right now', min: 1, max: 10, low: 'Fresh', high: 'Exhausted' },
  { key: 'stress', label: 'Stress', desc: 'Overall life + training stress', min: 1, max: 10, low: 'Calm', high: 'Very high' },
  { key: 'soreness', label: 'Muscle soreness', desc: 'DOMS / heaviness in the muscles', min: 1, max: 10, low: 'None', high: 'Severe' },
  { key: 'mood', label: 'Mood', desc: 'Emotional state this morning', min: 1, max: 10, low: 'Low', high: 'Great' },
  { key: 'motivation', label: 'Motivation to train', desc: 'Drive for today’s session', min: 1, max: 10, low: 'None', high: 'Fired up' },
  { key: 'wellness', label: 'General wellness', desc: 'Whole-body feeling today', min: 1, max: 10, low: 'Unwell', high: 'Excellent' },
];

export function MorningCheckModal({ open, onClose, onSave, onDelete, profile, initialDate, existing, locked = false }: Props) {
  const readOnly = Boolean(existing) && locked;
  const [form, setForm] = useState<CheckDraft>({ ...DEFAULTS, date: initialDate });
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSaved(false);
    setSaving(false);
    if (existing) {
      const { id: _id, createdAt: _c, updatedAt: _u, sleepDurationMin: _s, ...rest } = existing;
      setForm({ ...rest, date: existing.date });
    } else {
      setForm({ ...DEFAULTS, date: initialDate });
    }
  }, [open, existing, initialDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const duration = useMemo(() => sleepDurationMinutes(form.sleepTime, form.wakeTime), [form.sleepTime, form.wakeTime]);

  if (!open) return null;

  const set = <K extends keyof CheckDraft>(key: K, value: CheckDraft[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (!form.date) e.date = 'Pick a date.';
    if (form.date > todayISO()) e.date = 'Future dates cannot be recorded.';
    if (!/^\d{2}:\d{2}$/.test(form.sleepTime)) e.sleepTime = 'Enter a valid sleep time.';
    if (!/^\d{2}:\d{2}$/.test(form.wakeTime)) e.wakeTime = 'Enter a valid wake-up time.';
    if (!e.sleepTime && !e.wakeTime) {
      if (duration < 120) e.wakeTime = 'Sleep duration is under 2 hours — check your times.';
      if (duration > 16 * 60) e.wakeTime = 'Sleep duration is over 16 hours — check your times.';
    }
    if (form.rhr !== null && (form.rhr < 25 || form.rhr > 130)) e.rhr = 'Resting HR must be between 25 and 130 bpm.';
    if (form.hrv !== null && (form.hrv < 5 || form.hrv > 300)) e.hrv = 'HRV must be between 5 and 300 ms.';
    if (form.notes && form.notes.length > 400) e.notes = 'Keep notes under 400 characters.';
    return e;
  };

  const submit = async () => {
    if (readOnly || saving) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      // Only show the "saved" summary after the account confirmed the write.
      const ok = await onSave(form);
      if (ok !== false) setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const rhrText = form.rhr === null ? '' : String(form.rhr);
  const hrvText = form.hrv === null ? '' : String(form.hrv);

  const dateOptions = Array.from({ length: 8 }, (_, i) => addDays(todayISO(), -i));

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mc-title">
        <div className="modal-head">
          <div>
            <h2 id="mc-title">{existing ? (readOnly ? 'Morning Check' : 'Edit Morning Check') : 'Morning Check'}</h2>
            <div className="sub">
              {readOnly
                ? 'Submitted more than 10 minutes ago — view only.'
                : 'Takes about 45 seconds. Your check-in syncs privately to your account.'}
            </div>
          </div>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close">
            <IconClose size={16} />
          </button>
        </div>

        <div className="modal-body">
          {readOnly && !saved && (
            <div className="mc-lock-note" role="status">
              🔒 This Morning Check was submitted more than 10 minutes ago and can no longer be changed.
            </div>
          )}
          {saved ? (
            <SavedSummary form={form} duration={duration} profile={profile} onClose={onClose} />
          ) : (
            <fieldset className="mc-fieldset" disabled={readOnly}>
              <div className="field">
                <label htmlFor="mc-date">Date</label>
                <select id="mc-date" value={form.date} onChange={(e) => set('date', e.target.value)} className={errors.date ? 'invalid' : ''}>
                  {dateOptions.map((d) => (
                    <option key={d} value={d}>
                      {relativeDay(d)}
                    </option>
                  ))}
                </select>
                {errors.date && <div className="err">{errors.date}</div>}
              </div>

              <h4 style={{ margin: '20px 0 10px' }}>Sleep</h4>
              <div className="field-row">
                <div>
                  <label htmlFor="mc-sleep">Sleep time</label>
                  <input
                    id="mc-sleep"
                    type="time"
                    value={form.sleepTime}
                    onChange={(e) => set('sleepTime', e.target.value)}
                    className={errors.sleepTime ? 'invalid' : ''}
                  />
                  {errors.sleepTime && <div className="err">{errors.sleepTime}</div>}
                </div>
                <div>
                  <label htmlFor="mc-wake">Wake-up time</label>
                  <input
                    id="mc-wake"
                    type="time"
                    value={form.wakeTime}
                    onChange={(e) => set('wakeTime', e.target.value)}
                    className={errors.wakeTime ? 'invalid' : ''}
                  />
                  {errors.wakeTime && <div className="err">{errors.wakeTime}</div>}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  background: 'var(--surface-2)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  marginBottom: 6,
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL SLEEP</span>
                <strong style={{ fontSize: 17, fontFamily: 'var(--font-display)', letterSpacing: '-0.02em' }}>
                  {fmtDuration(duration)}
                </strong>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                  {fmtClock(form.sleepTime)} → {fmtClock(form.wakeTime)}
                </span>
              </div>
              <p className="hint" style={{ marginBottom: 8 }}>
                Personal sleep need: {profile.sleepNeedHours} h (change it in Profile)
              </p>

              <h4 style={{ margin: '20px 0 6px' }}>Subjective ratings</h4>
              {SLIDERS.map((s) => (
                <SliderRow
                  key={String(s.key)}
                  label={s.label}
                  desc={s.desc}
                  min={s.min}
                  max={s.max}
                  low={s.low}
                  high={s.high}
                  value={form[s.key] as number}
                  onChange={(v) => set(s.key, v as never)}
                />
              ))}

              <h4 style={{ margin: '22px 0 10px' }}>Physiological (optional)</h4>
              <div className="field-row">
                <div>
                  <label htmlFor="mc-rhr">Resting heart rate (bpm)</label>
                  <input
                    id="mc-rhr"
                    type="number"
                    inputMode="numeric"
                    min={25}
                    max={130}
                    placeholder="e.g. 58"
                    value={rhrText}
                    onChange={(e) => set('rhr', e.target.value === '' ? null : Number(e.target.value))}
                    className={errors.rhr ? 'invalid' : ''}
                  />
                  {errors.rhr ? (
                    <div className="err">{errors.rhr}</div>
                  ) : (
                    <div className="hint">Measured after waking, before getting out of bed.</div>
                  )}
                </div>
                <div>
                  <label htmlFor="mc-hrv">HRV — rMSSD (ms)</label>
                  <input
                    id="mc-hrv"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={300}
                    placeholder="Optional"
                    value={hrvText}
                    onChange={(e) => set('hrv', e.target.value === '' ? null : Number(e.target.value))}
                    className={errors.hrv ? 'invalid' : ''}
                  />
                  {errors.hrv ? (
                    <div className="err">{errors.hrv}</div>
                  ) : (
                    <div className="hint">Only if your wearable provides rMSSD.</div>
                  )}
                </div>
              </div>

              <div className="field" style={{ marginTop: 4 }}>
                <label htmlFor="mc-notes">Notes (optional)</label>
                <textarea
                  id="mc-notes"
                  rows={2}
                  maxLength={400}
                  placeholder="Travel, illness, exam week, hard set yesterday…"
                  value={form.notes ?? ''}
                  onChange={(e) => set('notes', e.target.value)}
                  className={errors.notes ? 'invalid' : ''}
                />
                {errors.notes && <div className="err">{errors.notes}</div>}
              </div>
            </fieldset>
          )}
        </div>

        {!saved && (
          <div className="modal-foot">
            {!readOnly && existing && onDelete && (
              <button
                className="btn btn-danger btn-sm"
                type="button"
                onClick={async () => {
                  const ok = await onDelete?.(existing.id);
                  if (ok !== false) onClose();
                }}
              >
                Delete
              </button>
            )}
            <div className="spacer" />
            {readOnly ? (
              <button className="btn btn-primary" type="button" onClick={onClose}>
                Close
              </button>
            ) : (
              <>
                <button className="btn btn-ghost" type="button" onClick={onClose}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="button" onClick={submit} disabled={saving}>
                  <IconCheck size={16} /> {saving ? 'Saving…' : existing ? 'Update entry' : 'Save check'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  desc,
  min,
  max,
  low,
  high,
  value,
  onChange,
}: {
  label: string;
  desc: string;
  min: number;
  max: number;
  low: string;
  high: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider-row">
      <div style={{ minWidth: 0 }}>
        <div className="slider-label">{label}</div>
        <div className="slider-desc">{desc}</div>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ ['--fill' as string]: `${pct}%`, marginTop: 9 }}
        />
        <div className="scale-hint">
          <span>
            {min} · {low}
          </span>
          <span>
            {high} · {max}
          </span>
        </div>
      </div>
      <div className="slider-value">{value}</div>
    </div>
  );
}

function SavedSummary({
  form,
  duration,
  profile,
  onClose,
}: {
  form: CheckDraft;
  duration: number;
  profile: Profile;
  onClose: () => void;
}) {
  const draft = { ...form, sleepDurationMin: duration, id: 'x', createdAt: '', updatedAt: '' } as MorningCheck;
  const sleep = sleepScore(draft, profile);
  const scores = [
    { label: 'Sleep', value: sleep.value },
    { label: 'Fatigue', value: Math.round(((10 - form.fatigue) / 9) * 100) },
    { label: 'Stress', value: Math.round(((10 - form.stress) / 9) * 100) },
    {
      label: 'Wellness',
      value: Math.round(
        0.3 * ((form.wellness - 1) / 9) * 100 +
          0.2 * ((form.mood - 1) / 9) * 100 +
          0.2 * ((form.motivation - 1) / 9) * 100 +
          0.2 * ((10 - form.soreness) / 9) * 100 +
          0.1 * ((10 - form.fatigue) / 9) * 100,
      ),
    },
  ];

  return (
    <div style={{ paddingBottom: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            background: 'color-mix(in srgb, var(--good) 16%, transparent)',
            color: 'var(--good)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <IconCheck size={18} />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)' }}>Check saved</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {relativeDay(form.date)} · {fmtDuration(duration)} sleep
          </div>
        </div>
      </div>

      <div className="grid grid-2" style={{ gap: 10 }}>
        {scores.map((s) => (
          <div key={s.label} className="tile" style={{ padding: '12px 14px', gap: 7 }}>
            <div className="tile-top">
              <span className="tile-label">{s.label}</span>
              <span style={{ marginLeft: 'auto' }}>
                <StatusPill score={s.value} />
              </span>
            </div>
            <div className="tile-value" style={{ fontSize: 21 }}>
              {s.value}
              <span className="unit">/100</span>
            </div>
            <Bar value={s.value} />
          </div>
        ))}
      </div>

      <div className="explain" style={{ marginTop: 16 }}>
        <span>
          Overall readiness blends sleep, recovery, fatigue, stress and wellness — open <strong>Performance</strong> for the
          full breakdown and explanation.
        </span>
      </div>

      <button className="btn btn-primary" style={{ width: '100%', marginTop: 16 }} onClick={onClose}>
        View today’s readiness
      </button>
    </div>
  );
}
