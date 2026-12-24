import { useMemo, useState } from 'react';
import type { NilgoonData, TrainingSession, ISODate } from '../lib/types';
import { dateRange, todayISO, sessionLoad, addDays, round, relativeDay, fmtShort } from '../lib/utils';
import { Card, CardHead, CollapsibleCard, Empty, Bar, Segmented, StatusPill } from '../components/ui';
import { BarChart, Chart } from '../components/charts';
import { IconPlus, IconTrash, IconEdit, IconDumbbell } from '../components/icons';
import { TrainingReportModal } from '../components/TrainingReportModal';
import { GymInsights } from '../components/GymInsights';
import {
  TRAINING_FILTER_OPTIONS,
  matchesTrainingFilter,
  sessionTypeParts,
  sessionTypeLabel,
} from '../lib/workoutCategories';

export function Training({
  data,
  onSave,
  onDelete,
}: {
  data: NilgoonData;
  onSave: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => boolean | void | Promise<boolean | void>;
  onDelete: (id: string) => boolean | void | Promise<boolean | void>;
}) {
  const [reportOpen, setReportOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingSession | null>(null);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [filter, setFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = todayISO();
  const dates = useMemo(() => dateRange(today, range), [today, range]);

  const filtered = useMemo(() => data.sessions.filter((s) => matchesTrainingFilter(s, filter)), [data.sessions, filter]);

  const daily = useMemo(
    () =>
      dates.map((d) => ({
        date: d,
        value: filtered.filter((s) => s.date === d).reduce((a, s) => a + sessionLoad(s), 0),
      })),
    [filtered, dates],
  );

  const weekly = useMemo(() => {
    const weeks: { date: ISODate; value: number }[] = [];
    for (let i = 0; i < dates.length; i += 7) {
      const chunk = dates.slice(i, i + 7);
      weeks.push({
        date: chunk[0],
        value: chunk.reduce(
          (a, d) => a + filtered.filter((s) => s.date === d).reduce((x, s) => x + sessionLoad(s), 0),
          0,
        ),
      });
    }
    return weeks;
  }, [dates, filtered]);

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

  const openNew = () => {
    setEditing(null);
    setReportOpen(true);
  };

  const openEdit = (s: TrainingSession) => {
    setEditing(s);
    setReportOpen(true);
  };

  const recent = [...filtered].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30);
  const filterLabel = TRAINING_FILTER_OPTIONS.find((o) => o.value === filter)?.label ?? 'All workouts';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Training load</h1>
          <p>Session-RPE load = duration (min) × RPE. It feeds the readiness adjustment and the acute:chronic ratio.</p>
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

      <div className="tr-filter-row">
        <label htmlFor="tr-history-filter">Filter by workout</label>
        <select
          id="tr-history-filter"
          className="tr-filter-select"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {TRAINING_FILTER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="tr-filter-count">
          {filtered.length} of {data.sessions.length} sessions
        </span>
      </div>

      <div className="grid grid-dash" style={{ marginBottom: 16 }}>
        <Card className="log-cta">
          <CardHead title="Training Report" sub="Type → category or Gym classification → metrics → review" />
          <p style={{ color: 'var(--text-soft)', fontSize: 13.5, lineHeight: 1.6 }}>
            Log any session in under 30 seconds. Pick Pool, Gym or Dryland — Pool asks for one of six swimming
            categories, Gym asks what you trained and the session focus — then set duration and RPE with one tap and
            review the calculated load.
          </p>
          <div className="cta-steps">
            <span>1 · Pool / Gym / Dryland</span>
            <span>2 · Pool category or Gym body areas + focus</span>
            <span>3 · Duration &amp; RPE</span>
            <span>4 · Review &amp; save</span>
          </div>
          <button className="btn btn-primary" onClick={openNew} style={{ marginTop: 14 }}>
            <IconDumbbell size={15} /> Start Training Report
          </button>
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
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>
            Daily load (AU){filter !== 'all' ? ` · ${filterLabel}` : ''}
          </div>
          <BarChart points={daily} unit=" AU" color="var(--cyan-400)" height={150} />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '16px 0 4px' }}>
            Weekly totals (AU){filter !== 'all' ? ` · ${filterLabel}` : ''}
          </div>
          <Chart
            series={[{ name: 'Weekly load', color: 'var(--blue-500)', points: weekly }]}
            height={130}
            unit=" AU"
          />
        </Card>
      </div>

      <section className="tg-gym-section">
        <div className="tg-gym-section-head">
          <div>
            <h2>Gym training</h2>
            <p>
              Body areas trained, session focus, frequency, volume and RPE trends — Gym reports only. Training Load
              stays duration × RPE; classification is metadata.
            </p>
          </div>
        </div>
        <GymInsights sessions={data.sessions} />
      </section>

      <CollapsibleCard
        title="Recent sessions"
        sub={
          filter === 'all'
            ? `${data.sessions.length} logged in total`
            : `${filtered.length} of ${data.sessions.length} sessions · ${filterLabel}`
        }
        count={recent.length}
      >
        {recent.length === 0 ? (
          data.sessions.length > 0 ? (
            <Empty
              title="No sessions match this filter"
              body="Try another workout category or show all workouts."
              action={
                <button className="btn btn-ghost btn-sm" onClick={() => setFilter('all')}>
                  Show all workouts
                </button>
              }
            />
          ) : (
            <Empty
              title="No sessions yet"
              body="Log your first session to build an acute:chronic load picture."
              action={
                <button className="btn btn-primary btn-sm" onClick={openNew}>
                  <IconPlus size={14} /> Start Training Report
                </button>
              }
            />
          )
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Workout</th>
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
                    <td data-label="Date">
                      <div style={{ fontWeight: 600 }}>{relativeDay(s.date)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtShort(s.date)}</div>
                    </td>
                    <td data-label="Workout">
                      {(() => {
                        const parts = sessionTypeParts(s);
                        return (
                          <span className="tr-workout" title={sessionTypeLabel(s)}>
                            <span className="tr-workout-main">{parts.main}</span>
                            {parts.main === 'Pool' && (
                              <>
                                <span className="tr-workout-sep"> — </span>
                                <span className={`tr-workout-cat${parts.uncategorized ? ' muted' : ''}`}>
                                  {parts.category ?? 'Uncategorized'}
                                </span>
                              </>
                            )}
                            {parts.main === 'Gym' && parts.gym && (
                              <>
                                {parts.gym.body && (
                                  <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat">{parts.gym.body}</span>
                                  </>
                                )}
                                {!parts.gym.unclassified && (
                                  <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat">{parts.gym.focus}</span>
                                    {parts.gym.secondary && (
                                      <span className="tr-workout-sec"> + {parts.gym.secondary}</span>
                                    )}
                                  </>
                                )}
                                {parts.gym.unclassified && (
                                  <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat muted">Unclassified</span>
                                  </>
                                )}
                              </>
                            )}
                          </span>
                        );
                      })()}
                    </td>
                    <td data-label="Duration">{s.durationMin} min</td>
                    <td data-label="RPE">{s.rpe}</td>
                    <td data-label="Load" style={{ fontWeight: 650 }}>{sessionLoad(s)} AU</td>
                    <td data-label="Distance">{s.distanceM ? `${s.distanceM.toLocaleString()} m` : '—'}</td>
                    <td className="cell-actions" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="icon-btn" onClick={() => openEdit(s)} aria-label="Edit">
                        <IconEdit size={16} />
                      </button>{' '}
                      {confirmDeleteId === s.id ? (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDelete(s.id);
                          }}
                        >
                          Confirm delete
                        </button>
                      ) : (
                        <button className="icon-btn" onClick={() => setConfirmDeleteId(s.id)} aria-label="Delete">
                          <IconTrash size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {recent.length === 30 && (
          <div className="tr-scale-note" style={{ marginTop: 10 }}>
            Showing the latest 30 matching sessions. Use the filter above to narrow by workout.
          </div>
        )}
        <div className="explain" style={{ marginTop: 14 }}>
          <IconPlus size={14} />
          <span>
            An acute:chronic ratio above ~1.5 is associated with elevated injury/illness risk in monitoring literature; below
            ~0.8 usually means a taper or reduced availability. Treat it as a flag, not a diagnosis.
          </span>
        </div>
      </CollapsibleCard>

      <TrainingReportModal
        open={reportOpen}
        existing={editing}
        onClose={() => {
          setReportOpen(false);
          setEditing(null);
        }}
        onSave={(draft, id) => onSave(draft, id)}
      />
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
