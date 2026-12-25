import { useLang } from "../lib/i18n/react";
import { t as i18t, getLang } from "../lib/i18n/store";
import { localeFor } from '../lib/i18n/core';
import { useMemo, useState } from 'react';
import type { NilgoonData, TrainingSession, ISODate } from '../lib/types';
import { dateRange, todayISO, sessionLoad, addDays, round, relativeDay, fmtShort } from '../lib/utils';
import { Card, CardHead, CollapsibleCard, Empty, Bar, Segmented, StatusPill } from '../components/ui';
import { BarChart, Chart } from '../components/charts';
import { IconPlus, IconTrash, IconEdit, IconDumbbell } from '../components/icons';
import { TrainingReportModal } from '../components/TrainingReportModal';
import { GymInsights } from '../components/GymInsights';
import { TRAINING_FILTER_OPTIONS, matchesTrainingFilter, sessionTypeParts, sessionTypeLabel } from '../lib/workoutCategories';
export function Training({
  data,
  onSave,
  onDelete
}: {
  data: NilgoonData;
  onSave: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => boolean | void | Promise<boolean | void>;
  onDelete: (id: string) => boolean | void | Promise<boolean | void>;
}) {
  useLang();
  const [reportOpen, setReportOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingSession | null>(null);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [filter, setFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const today = todayISO();
  const dates = useMemo(() => dateRange(today, range), [today, range]);
  const filtered = useMemo(() => data.sessions.filter(s => matchesTrainingFilter(s, filter)), [data.sessions, filter]);
  const daily = useMemo(() => dates.map(d => ({
    date: d,
    value: filtered.filter(s => s.date === d).reduce((a, s) => a + sessionLoad(s), 0)
  })), [filtered, dates]);
  const weekly = useMemo(() => {
    const weeks: {
      date: ISODate;
      value: number;
    }[] = [];
    for (let i = 0; i < dates.length; i += 7) {
      const chunk = dates.slice(i, i + 7);
      weeks.push({
        date: chunk[0],
        value: chunk.reduce((a, d) => a + filtered.filter(s => s.date === d).reduce((x, s) => x + sessionLoad(s), 0), 0)
      });
    }
    return weeks;
  }, [dates, filtered]);
  const totals = useMemo(() => {
    const load7 = data.sessions.filter(s => s.date >= addDays(today, -6) && s.date <= today).reduce((a, s) => a + sessionLoad(s), 0);
    const load28 = data.sessions.filter(s => s.date >= addDays(today, -27) && s.date <= today).reduce((a, s) => a + sessionLoad(s), 0);
    const distance7 = data.sessions.filter(s => s.date >= addDays(today, -6) && s.date <= today).reduce((a, s) => a + (s.distanceM ?? 0), 0);
    const minutes7 = data.sessions.filter(s => s.date >= addDays(today, -6) && s.date <= today).reduce((a, s) => a + s.durationMin, 0);
    const acute = load7 / 7;
    const chronic = load28 / 28;
    return {
      load7,
      load28,
      distance7,
      minutes7,
      ratio: chronic > 0 ? round(acute / chronic, 2) : null
    };
  }, [data.sessions, today]);
  const openNew = () => {
    setEditing(null);
    setReportOpen(true);
  };
  const openEdit = (s: TrainingSession) => {
    setEditing(s);
    setReportOpen(true);
  };
  const recent = [...filtered].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 30);
  const filterLabel = TRAINING_FILTER_OPTIONS.find(o => o.value === filter)?.label ?? i18t('All workouts');
  return <>
      <div className="page-head">
        <div>
          <h1>{i18t("Training load")}</h1>
          <p>{i18t("Session-RPE load = duration (min) × RPE. It feeds the readiness adjustment and the acute:chronic ratio.")}</p>
        </div>
      </div>

      <div className="grid grid-4" style={{
      marginBottom: 16
    }}>
        <Stat label={i18t("7-day load")} value={totals.load7} unit={i18t("AU")} hint={i18t('{h} h in water/gym', { h: Math.round(totals.minutes7 / 60) })} />
        <Stat label={i18t("28-day load")} value={totals.load28} unit={i18t("AU")} hint={i18t("Rolling internal load")} />
        <Stat label={i18t("Acute : chronic")} value={totals.ratio ?? null} unit="×" hint={totals.ratio === null ? i18t('Needs more sessions') : totals.ratio > 1.5 ? i18t('High strain — monitor closely') : totals.ratio < 0.8 ? i18t('Detraining / taper range') : i18t('Within the usual 0.8–1.3 band')} />
        <Stat label={i18t("Distance (7d)")} value={totals.distance7} unit="m" hint={i18t("Pool metres logged")} />
      </div>

      <div className="tr-filter-row">
        <label htmlFor="tr-history-filter">{i18t("Filter by workout")}</label>
        <select id="tr-history-filter" className="tr-filter-select" value={filter} onChange={e => setFilter(e.target.value)}>
          {TRAINING_FILTER_OPTIONS.map(o => <option key={o.value} value={o.value}>
              {o.label}
            </option>)}
        </select>
        <span className="tr-filter-count">
          {filtered.length} {i18t("of")} {data.sessions.length}{' '}{i18t("sessions")}</span>
      </div>

      <div className="grid grid-dash" style={{
      marginBottom: 16
    }}>
        <Card className="log-cta">
          <CardHead title={i18t("Training Report")} sub={i18t("Type → category or Gym classification → metrics → review")} />
          <p style={{
          color: 'var(--text-soft)',
          fontSize: 13.5,
          lineHeight: 1.6
        }}>{i18t("Log any session in under 30 seconds. Pick Pool, Gym or Dryland — Pool asks for one of six swimming categories, Gym asks what you trained and the session focus — then set duration and RPE with one tap and review the calculated load.")}</p>
          <div className="cta-steps">
            <span>{i18t("1 · Pool / Gym / Dryland")}</span>
            <span>{i18t("2 · Pool category or Gym body areas + focus")}</span>
            <span>{i18t("3 · Duration & RPE")}</span>
            <span>{i18t("4 · Review & save")}</span>
          </div>
          <button className="btn btn-primary" onClick={openNew} style={{
          marginTop: 14
        }}>
            <IconDumbbell size={15} />{' '}{i18t("Start Training Report")}</button>
        </Card>

        <Card>
          <CardHead title={i18t("Load trend")} right={<Segmented ariaLabel={i18t("Time range")} value={range} onChange={setRange} options={[{
          value: 7,
          label: '7d'
        }, {
          value: 30,
          label: '30d'
        }, {
          value: 90,
          label: '90d'
        }]} />} />
          <div style={{
          fontSize: 11.5,
          color: 'var(--text-muted)',
          marginBottom: 4
        }}>{i18t("Daily load (AU)")}{filter !== 'all' ? ` · ${filterLabel}` : ''}
          </div>
          <BarChart points={daily} unit={i18t(" AU")} color="var(--cyan-400)" height={150} />
          <div style={{
          fontSize: 11.5,
          color: 'var(--text-muted)',
          margin: '16px 0 4px'
        }}>{i18t("Weekly totals (AU)")}{filter !== 'all' ? ` · ${filterLabel}` : ''}
          </div>
          <Chart series={[{
          name: i18t('Weekly load'),
          color: 'var(--blue-500)',
          points: weekly
        }]} height={130} unit={i18t(" AU")} />
        </Card>
      </div>

      <section className="tg-gym-section">
        <div className="tg-gym-section-head">
          <div>
            <h2>{i18t("Gym training")}</h2>
            <p>{i18t("Body areas trained, session focus, frequency, volume and RPE trends — Gym reports only. Training Load stays duration × RPE; classification is metadata.")}</p>
          </div>
        </div>
        <GymInsights sessions={data.sessions} />
      </section>

      <CollapsibleCard title={i18t("Recent sessions")} sub={filter === 'all' ? i18t('{n} logged in total', { n: data.sessions.length }) : i18t('{shown} of {total} sessions · {label}', { shown: filtered.length, total: data.sessions.length, label: filterLabel })} count={recent.length}>
        {recent.length === 0 ? data.sessions.length > 0 ? <Empty title={i18t("No sessions match this filter")} body={i18t("Try another workout category or show all workouts.")} action={<button className="btn btn-ghost btn-sm" onClick={() => setFilter('all')}>{i18t("Show all workouts")}</button>} /> : <Empty title={i18t("No sessions yet")} body={i18t("Log your first session to build an acute:chronic load picture.")} action={<button className="btn btn-primary btn-sm" onClick={openNew}>
                  <IconPlus size={14} />{i18t("Start Training Report")}</button>} /> : <div style={{
        overflowX: 'auto'
      }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{i18t("Date")}</th>
                  <th>{i18t("Workout")}</th>
                  <th>{i18t("Duration")}</th>
                  <th>{i18t("RPE")}</th>
                  <th>{i18t("Load")}</th>
                  <th>{i18t("Distance")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recent.map(s => <tr key={s.id}>
                    <td data-label={i18t("Date")}>
                      <div style={{
                  fontWeight: 600
                }}>{relativeDay(s.date)}</div>
                      <div style={{
                  fontSize: 11,
                  color: 'var(--text-muted)'
                }}>{fmtShort(s.date)}</div>
                    </td>
                    <td data-label={i18t("Workout")}>
                      {(() => {
                  const parts = sessionTypeParts(s);
                  return <span className="tr-workout" title={sessionTypeLabel(s)}>
                            <span className="tr-workout-main">{i18t(parts.main)}</span>
                            {parts.main === 'Pool' && <>
                                <span className="tr-workout-sep"> — </span>
                                <span className={`tr-workout-cat${parts.uncategorized ? ' muted' : ''}`}>
                                  {parts.category ? i18t(parts.category) : i18t('Uncategorized')}
                                </span>
                              </>}
                            {parts.main === 'Gym' && parts.gym && <>
                                {parts.gym.body && <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat">{parts.gym.body}</span>
                                  </>}
                                {!parts.gym.unclassified && <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat">{parts.gym.focus}</span>
                                    {parts.gym.secondary && <span className="tr-workout-sec"> + {parts.gym.secondary}</span>}
                                  </>}
                                {parts.gym.unclassified && <>
                                    <span className="tr-workout-sep"> — </span>
                                    <span className="tr-workout-cat muted">{i18t("Unclassified")}</span>
                                  </>}
                              </>}
                          </span>;
                })()}
                    </td>
                    <td data-label={i18t("Duration")}>{s.durationMin} {i18t("min")}</td>
                    <td data-label={i18t("RPE")}>{s.rpe}</td>
                    <td data-label={i18t("Load")} style={{
                fontWeight: 650
              }}>{sessionLoad(s)} {i18t("AU")}</td>
                    <td data-label={i18t("Distance")}>{s.distanceM ? i18t('{d} m', { d: s.distanceM.toLocaleString(localeFor(getLang())) }) : '—'}</td>
                    <td className="cell-actions" style={{
                textAlign: 'end',
                whiteSpace: 'nowrap'
              }}>
                      <button className="icon-btn" onClick={() => openEdit(s)} aria-label={i18t("Edit")}>
                        <IconEdit size={16} />
                      </button>{' '}
                      {confirmDeleteId === s.id ? <button className="btn btn-danger btn-sm" onClick={() => {
                  setConfirmDeleteId(null);
                  void onDelete(s.id);
                }}>{i18t("Confirm delete")}</button> : <button className="icon-btn" onClick={() => setConfirmDeleteId(s.id)} aria-label={i18t("Delete")}>
                          <IconTrash size={16} />
                        </button>}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
        {recent.length === 30 && <div className="tr-scale-note" style={{
        marginTop: 10
      }}>{i18t("Showing the latest 30 matching sessions. Use the filter above to narrow by workout.")}</div>}
        <div className="explain" style={{
        marginTop: 14
      }}>
          <IconPlus size={14} />
          <span>{i18t("An acute:chronic ratio above ~1.5 is associated with elevated injury/illness risk in monitoring literature; below ~0.8 usually means a taper or reduced availability. Treat it as a flag, not a diagnosis.")}</span>
        </div>
      </CollapsibleCard>

      <TrainingReportModal open={reportOpen} existing={editing} onClose={() => {
      setReportOpen(false);
      setEditing(null);
    }} onSave={(draft, id) => onSave(draft, id)} />
    </>;
}
function Stat({
  label,
  value,
  unit,
  hint
}: {
  label: string;
  value: number | null;
  unit: string;
  hint: string;
}) {
  useLang();
  return <div className="tile">
      <div className="tile-top">
        <span className="tile-label">{label}</span>
      </div>
      <div className="tile-value" style={{
      fontSize: 24
    }}>
        {value === null ? '—' : value.toLocaleString()}
        <span className="unit">{unit}</span>
      </div>
      <Bar value={value === null ? null : Math.min(100, value / 40 * (unit === '×' ? 100 : 1))} />
      <div className="tile-foot">{hint}</div>
    </div>;
}
export { StatusPill };
