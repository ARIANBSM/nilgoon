import { useMemo, useState } from 'react';
import type { NilgoonData, TrainingSession, SessionType, ISODate } from '../lib/types';
import { dateRange, todayISO, sessionLoad, addDays, round, relativeDay, fmtShort } from '../lib/utils';
import { Card, CardHead, Empty, Bar, Segmented, StatusPill } from '../components/ui';
import { BarChart, Chart } from '../components/charts';
import { IconPlus, IconTrash, IconEdit, IconDumbbell } from '../components/icons';

const TYPES: SessionType[] = ['Pool', 'Gym', 'Dryland', 'Competition', 'Recovery'];

interface Draft {
  date: ISODate;
  type: SessionType;
  durationMin: number;
  rpe: number;
  distanceM: number | null;
  notes: string;
}

const NEW: Draft = { date: todayISO(), type: 'Pool', durationMin: 90, rpe: 6, distanceM: 4000, notes: '' };

export function Training({
  data,
  onSave,
  onDelete,
}: {
  data: NilgoonData;
  onSave: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => void;
  onDelete: (id: string) => void;
}) {
  const [form, setForm] = useState<Draft>(NEW);
  const [editId, setEditId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<7 | 30 | 90>(30);

  const today = todayISO();
  const dates = useMemo(() => dateRange(today, range), [today, range]);

  const daily = useMemo(
    () =>
      dates.map((d) => ({
        date: d,
        value: data.sessions.filter((s) => s.date === d).reduce((a, s) => a + sessionLoad(s), 0),
      })),
    [data.sessions, dates],
  );

  const weekly = useMemo(() => {
    const weeks: { date: ISODate; value: number }[] = [];
    for (let i = 0; i < dates.length; i += 7) {
      const chunk = dates.slice(i, i + 7);
      weeks.push({
        date: chunk[0],
        value: chunk.reduce(
          (a, d) => a + data.sessions.filter((s) => s.date === d).reduce((x, s) => x + sessionLoad(s), 0),
          0,
        ),
      });
    }
    return weeks;
  }, [dates, data.sessions]);

  const totals = useMemo(() => {
    const load7 = data.sessions
      .filter((s) => s.date >= addDays(today, -6) && s.date <= today)
      .reduce((a, s) => a + sessionLoad(s), 0);
    const load28 = data.sessions
      .filter((s) => s.date >= addDays(today, -27) && s.date <= today)
      .reduce((a, s) => a + sessionLoad(s), 0);
    const distance7 = data.sessions
      .filter((s) => s.date >= addDays(today, -6) && s.date <= today)
      .reduce((a, s) => a + (s.distanceM ?? 0), 0);
    const minutes7 = data.sessions
      .filter((s) => s.date >= addDays(today, -6) && s.date <= today)
      .reduce((a, s) => a + s.durationMin, 0);
    const acute = load7 / 7;
    const chronic = load28 / 28;
    return { load7, load28, distance7, minutes7, ratio: chronic > 0 ? round(acute / chronic, 2) : null };
  }, [data.sessions, today]);

  const submit = () => {
    if (!form.date) return setError('Choose a session date.');
    if (form.date > today) return setError('Future sessions cannot be logged.');
    if (!Number.isFinite(form.durationMin) || form.durationMin < 5 || form.durationMin > 360)
      return setError('Duration must be between 5 and 360 minutes.');
    if (form.rpe < 1 || form.rpe > 10) return setError('RPE must be between 1 and 10.');
    if (form.distanceM !== null && (form.distanceM < 0 || form.distanceM > 30000))
      return setError('Distance must be between 0 and 30,000 m.');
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
      editId ?? undefined,
    );
    setForm({ ...NEW, date: today });
    setEditId(null);
  };

  const startEdit = (s: TrainingSession) => {
    setEditId(s.id);
    setForm({
      date: s.date,
      type: s.type,
      durationMin: s.durationMin,
      rpe: s.rpe,
      distanceM: s.distanceM,
      notes: s.notes ?? '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const recent = [...data.sessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Training load</h1>
          <p>
            Session-RPE load = duration (min) × RPE. This is the standard internal-load metric used in athlete monitoring;
            it feeds the readiness adjustment and the acute:chronic ratio.
          </p>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Stat label="7-day load" value={totals.load7} unit="AU" hint={`${Math.round(totals.minutes7 / 60)} h in water/gym`} />
        <Stat label="28-day load" value={totals.load28} unit="AU" hint="Rolling internal load" />
        <Stat
          label="Acute : chronic"
          value={totals.ratio ?? null}
          unit="×"
          hint={
            totals.ratio === null
              ? 'Needs more sessions'
              : totals.ratio > 1.5
                ? 'High strain — monitor closely'
                : totals.ratio < 0.8
                  ? 'Detraining / taper range'
                  : 'Within the usual 0.8–1.3 band'
          }
        />
        <Stat label="Distance (7d)" value={totals.distance7} unit="m" hint="Pool metres logged" />
      </div>

      <div className="grid grid-dash" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead
            title={editId ? 'Edit session' : 'Log a session'}
            sub="Duration × RPE gives the internal load for this session"
          />
          <div className="field-row">
            <div className="field">
              <label htmlFor="t-date">Date</label>
              <input id="t-date" type="date" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="t-type">Session type</label>
              <select id="t-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as SessionType })}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="t-dur">Duration (minutes)</label>
              <input
                id="t-dur"
                type="number"
                min={5}
                max={360}
                value={form.durationMin}
                onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="t-dist">Distance (m, optional)</label>
              <input
                id="t-dist"
                type="number"
                min={0}
                max={30000}
                placeholder="e.g. 4000"
                value={form.distanceM ?? ''}
                onChange={(e) => setForm({ ...form, distanceM: e.target.value === '' ? null : Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="t-rpe">Session RPE — how hard was it?</label>
            <input
              id="t-rpe"
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={form.rpe}
              onChange={(e) => setForm({ ...form, rpe: Number(e.target.value) })}
              style={{ ['--fill' as string]: `${((form.rpe - 1) / 9) * 100}%` }}
            />
            <div className="scale-hint">
              <span>1 · very easy</span>
              <span>5 · moderate</span>
              <span>10 · maximal</span>
            </div>
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="slider-value" style={{ minWidth: 56 }}>
                {form.rpe}
              </span>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Session load <strong style={{ color: 'var(--text)' }}>{Math.round(form.durationMin * form.rpe)} AU</strong>
              </span>
            </div>
          </div>

          <div className="field">
            <label htmlFor="t-notes">Notes (optional)</label>
            <input
              id="t-notes"
              maxLength={300}
              placeholder="Main set, feel, incidents"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          {error && <div className="err" style={{ marginBottom: 10 }}>{error}</div>}

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" onClick={submit}>
              <IconDumbbell size={15} /> {editId ? 'Update session' : 'Log session'}
            </button>
            {editId && (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setEditId(null);
                  setForm({ ...NEW, date: today });
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </Card>

        <Card>
          <CardHead
            title="Load trend"
            right={
              <Segmented
                ariaLabel="Time range"
                value={range}
                onChange={setRange}
                options={[
                  { value: 7, label: '7d' },
                  { value: 30, label: '30d' },
                  { value: 90, label: '90d' },
                ]}
              />
            }
          />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Daily load (AU)</div>
          <BarChart points={daily} unit=" AU" color="var(--blue-400)" height={150} />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '16px 0 4px' }}>Weekly totals (AU)</div>
          <Chart
            series={[{ name: 'Weekly load', color: 'var(--blue-600)', points: weekly }]}
            height={130}
            unit=" AU"
          />
        </Card>
      </div>

      <Card>
        <CardHead title="Recent sessions" sub={`${data.sessions.length} logged in total`} />
        {recent.length === 0 ? (
          <Empty title="No sessions yet" body="Log your first session to build an acute:chronic load picture." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Duration</th>
                  <th>RPE</th>
                  <th>Load</th>
                  <th>Distance</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recent.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{relativeDay(s.date)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtShort(s.date)}</div>
                    </td>
                    <td>{s.type}</td>
                    <td>{s.durationMin} min</td>
                    <td>{s.rpe}</td>
                    <td style={{ fontWeight: 650 }}>{sessionLoad(s)} AU</td>
                    <td>{s.distanceM ? `${s.distanceM.toLocaleString()} m` : '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => startEdit(s)} aria-label="Edit">
                        <IconEdit size={14} />
                      </button>{' '}
                      <button
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => onDelete(s.id)}
                        aria-label="Delete"
                      >
                        <IconTrash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="explain" style={{ marginTop: 14 }}>
          <IconPlus size={14} />
          <span>
            An acute:chronic ratio above ~1.5 is associated with elevated injury/illness risk in monitoring literature; below
            ~0.8 usually means a taper or reduced availability. Treat it as a flag, not a diagnosis.
          </span>
        </div>
      </Card>
    </>
  );
}

function Stat({ label, value, unit, hint }: { label: string; value: number | null; unit: string; hint: string }) {
  return (
    <div className="tile">
      <div className="tile-top">
        <span className="tile-label">{label}</span>
      </div>
      <div className="tile-value" style={{ fontSize: 24 }}>
        {value === null ? '—' : value.toLocaleString()}
        <span className="unit">{unit}</span>
      </div>
      <Bar value={value === null ? null : Math.min(100, (value / 40) * (unit === '×' ? 100 : 1))} />
      <div className="tile-foot">{hint}</div>
    </div>
  );
}

export { StatusPill };
