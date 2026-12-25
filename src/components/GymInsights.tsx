import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { GymBodyRegion, GymFocus, TrainingSession } from '../lib/types';
import { addDays, todayISO } from '../lib/utils';
import { Card, CardHead, Segmented } from './ui';
import { BarChart, Chart } from './charts';
import { BODY_REGIONS, GYM_FOCUSES, UNCLASSIFIED, exerciseHistory, exerciseProgression, gymMatchesFocus, gymMatchesRegion, gymMonthlyActivity, gymRpeTrend, gymStats, gymWeeklyActivity, isGymFocus, isGymSession } from '../lib/gymCategories';
type Range = 30 | 90 | 365 | 'all';

/**
 * Gym training insights — classification, volume, distribution and RPE trends.
 * Built only from saved Gym sessions; older unclassified rows stay "Unclassified".
 */
export function GymInsights({
  sessions
}: {
  sessions: TrainingSession[];
}) {
  useLang();
  const today = todayISO();
  const [range, setRange] = useState<Range>(90);
  const [region, setRegion] = useState<'all' | GymBodyRegion>('all');
  const [focus, setFocus] = useState<'all' | GymFocus | 'unclassified'>('all');
  const [exercise, setExercise] = useState<string>('');
  const gymAll = useMemo(() => sessions.filter(isGymSession), [sessions]);
  const inRange = useMemo(() => {
    const from = range === 'all' ? null : addDays(today, -(range - 1));
    return gymAll.filter(s => (!from || s.date >= from) && s.date <= today);
  }, [gymAll, range, today]);
  const filtered = useMemo(() => inRange.filter(s => {
    if (region !== 'all' && !gymMatchesRegion(s, region)) return false;
    if (focus === 'unclassified') return !isGymFocus(s.trainingFocus);
    if (focus !== 'all' && !gymMatchesFocus(s, focus)) return false;
    return true;
  }), [inRange, region, focus]);
  const stats = useMemo(() => gymStats(filtered), [filtered]);
  const charts = useMemo(() => {
    const from = range === 'all' ? filtered.length ? [...filtered].sort((a, b) => a.date < b.date ? -1 : 1)[0].date : addDays(today, -89) : addDays(today, -(range - 1));
    const weeks = gymWeeklyActivity(filtered, from, today);
    const months = gymMonthlyActivity(filtered, from, today);
    const rpe = gymRpeTrend(filtered).map(p => ({
      date: p.date,
      value: p.value
    }));
    return {
      weeks,
      months,
      rpe
    };
  }, [filtered, range, today]);
  const exercises = useMemo(() => exerciseHistory(filtered), [filtered]);
  const selectedExercise = exercise || exercises[0]?.name || '';
  const progression = useMemo(() => selectedExercise ? exerciseProgression(filtered, selectedExercise) : [], [filtered, selectedExercise]);
  const filtersActive = region !== 'all' || focus !== 'all';
  return <>
      <div className="tr-filter-row tg-insight-filters">
        <label htmlFor="tg-ins-region">{i18t("Gym body area")}</label>
        <select id="tg-ins-region" className="tr-filter-select" value={region} onChange={e => setRegion(e.target.value as 'all' | GymBodyRegion)}>
          <option value="all">{i18t("All body areas")}</option>
          {BODY_REGIONS.map(b => <option key={b.id} value={b.id}>
              {i18t(b.title)}
            </option>)}
        </select>
        <label htmlFor="tg-ins-focus">{i18t("Training focus")}</label>
        <select id="tg-ins-focus" className="tr-filter-select" value={focus} onChange={e => setFocus(e.target.value as 'all' | GymFocus | 'unclassified')}>
          <option value="all">{i18t("All focuses")}</option>
          {GYM_FOCUSES.map(f => <option key={f.id} value={f.id}>
              {i18t(f.title)}
            </option>)}
          <option value="unclassified">{i18t(UNCLASSIFIED)}</option>
        </select>
        <Segmented ariaLabel={i18t("Gym date range")} value={range} onChange={setRange} options={[{
        value: 30,
        label: '30d'
      }, {
        value: 90,
        label: '90d'
      }, {
        value: 365,
        label: '1y'
      }, {
        value: 'all',
        get label() { return i18t('All'); }
      }]} />
      </div>

      {gymAll.length === 0 ? <Card style={{
      marginBottom: 16
    }}>
          <CardHead title={i18t("Gym training")} sub={i18t("Gym sessions only · classification, volume and focus")} />
          <div className="hint" style={{
        padding: '6px 0 4px'
      }}>{i18t("No Gym sessions yet. Log a Gym workout with a Training Report and its body areas, focus, frequency and RPE trends will appear here.")}</div>
        </Card> : <>
          <div className="grid grid-4" style={{
        marginBottom: 16
      }}>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">{i18t("Gym sessions")}</span>
              </div>
              <div className="tile-value" style={{
            fontSize: 24
          }}>
                {stats.sessions}
              </div>
              <div className="tile-foot">
                {filtersActive ? i18t('of {n} in range', { n: inRange.length }) : i18t('{c} classified · {u} unclassified', { c: stats.classified, u: stats.unclassified })}
              </div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">{i18t("Gym training time")}</span>
              </div>
              <div className="tile-value" style={{
            fontSize: 24
          }}>
                {Math.round(stats.totalMinutes / 60)}
                <span className="unit">h</span>
              </div>
              <div className="tile-foot">
                {stats.totalMinutes.toLocaleString()} {i18t("min · avg")} {stats.avgDuration ?? '—'}{i18t("min/session")}</div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">{i18t("Frequency")}</span>
              </div>
              <div className="tile-value" style={{
            fontSize: 24
          }}>
                {stats.perWeek ?? '—'}
                <span className="unit">{i18t("/wk")}</span>
              </div>
              <div className="tile-foot">
                {stats.firstDate ? `${stats.firstDate} → ${stats.lastDate}` : i18t('No dated sessions')}
              </div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">{i18t("Average RPE")}</span>
              </div>
              <div className="tile-value" style={{
            fontSize: 24
          }}>
                {stats.avgRpe ?? '—'}
                <span className="unit">/10</span>
              </div>
              <div className="tile-foot">{i18t("reported session difficulty")}</div>
            </div>
          </div>

          {stats.sessions === 0 ? <Card style={{
        marginBottom: 16
      }}>
              <CardHead title={i18t("No Gym sessions match")} sub={i18t("Try another body area, focus or range")} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
          setRegion('all');
          setFocus('all');
        }}>{i18t("Reset Gym filters")}</button>
            </Card> : <>
              <div className="grid grid-dash tg-dist-grid" style={{
          marginBottom: 16
        }}>
                <Card>
                  <CardHead title={i18t("Distribution by body area")} sub={i18t("share of matching Gym sessions · multi-area sessions appear in each area")} />
                  {stats.byRegion.length === 0 ? <div className="hint">{i18t("No classified sessions in this selection.")}</div> : <div className="tg-dist">
                      {stats.byRegion.map(r => <div className="tg-dist-row" key={r.key}>
                          <span className="tg-dist-label">
                            {BODY_REGIONS.find(b => b.id === r.key)?.icon}{' '}
                            {i18t(BODY_REGIONS.find(b => b.id === r.key)?.title ?? r.label)}
                          </span>
                          <span className="tg-dist-bar">
                            <i style={{
                    width: `${Math.max(4, Math.round(r.share * 100))}%`
                  }} />
                          </span>
                          <span className="tg-dist-val">
                            {r.sessions} · {Math.round(r.share * 100)}%
                          </span>
                        </div>)}
                    </div>}
                  {stats.byMuscle.length > 0 && <>
                      <div className="tg-dist-sub">{i18t("Specific muscle groups logged")}</div>
                      <div className="tg-muscle-tags">
                        {stats.byMuscle.map(m => <span className="tg-muscle-tag" key={m.key}>
                            {i18t(m.label)} <b>{m.sessions}</b>
                          </span>)}
                      </div>
                    </>}
                </Card>
                <Card>
                  <CardHead title={i18t("Distribution by primary focus")} sub={i18t("share of matching Gym sessions")} />
                  {stats.byFocus.length === 0 ? <div className="hint">{i18t("No sessions in this selection.")}</div> : <div className="tg-dist">
                      {stats.byFocus.map(r => <div className="tg-dist-row" key={r.key}>
                          <span className="tg-dist-label">
                            {GYM_FOCUSES.find(f => f.id === r.key)?.icon} {i18t(r.label)}
                          </span>
                          <span className="tg-dist-bar violet">
                            <i style={{
                    width: `${Math.max(4, Math.round(r.share * 100))}%`
                  }} />
                          </span>
                          <span className="tg-dist-val">
                            {r.sessions} · {Math.round(r.share * 100)}%
                          </span>
                        </div>)}
                    </div>}
                </Card>
              </div>

              <div className="grid grid-dash" style={{
          marginBottom: 16
        }}>
                <Card>
                  <CardHead title={i18t("Weekly Gym activity")} sub={i18t("sessions per week (Monday start)")} />
                  <BarChart points={charts.weeks.map(w => ({
              date: w.key,
              value: w.sessions || null
            }))} height={140} color="var(--cyan-400)" />
                  <div className="tr-scale-note" style={{
              marginTop: 8
            }}>{i18t("Peak week:")}{Math.max(...charts.weeks.map(w => w.sessions), 0)} {i18t("session(s) ·")}{' '}
                    {charts.weeks.reduce((a, w) => a + w.minutes, 0).toLocaleString()}{i18t("min in range")}</div>
                </Card>
                <Card>
                  <CardHead title={i18t("Monthly Gym activity")} sub={i18t("sessions per month")} />
                  <BarChart points={charts.months.map(m => ({
              date: `${m.key}-01`,
              value: m.sessions || null
            }))} height={140} color="var(--blue-400)" />
                  <div className="tr-scale-note" style={{
              marginTop: 8
            }}>
                    {charts.months.length} {i18t("month")}{charts.months.length === 1 ? '' : 's'}{i18t("in range · monthly totals use only logged sessions")}</div>
                </Card>
              </div>

              <Card style={{
          marginBottom: 16
        }}>
                <CardHead title={i18t("RPE trend — Gym")} sub={i18t("1–10 reported session difficulty, chronological")} />
                {charts.rpe.length < 2 ? <div className="hint">{i18t("At least two Gym sessions are needed to draw a trend.")}</div> : <Chart series={[{
            name: i18t('Gym RPE'),
            color: 'var(--violet-400)',
            area: true,
            points: charts.rpe
          }]} height={170} yMin={0} yMax={10} yTicks={[0, 2, 4, 6, 8, 10]} unit="/10" decimals={0} ariaLabel={i18t("Gym RPE trend")} />}
              </Card>

              <Card>
                <CardHead title={i18t("Exercise history")} sub={exercises.length ? (exercises.length === 1 ? i18t('1 exercise with saved detail · optional') : i18t('{n} exercises with saved detail · optional', { n: exercises.length })) : i18t('Add Exercise Details in a Gym report to unlock exercise history')} />
                {exercises.length === 0 ? <div className="hint">{i18t("No exercise-level entries in this selection yet. During a Gym report, open “Exercise Details” and add name, sets, reps and weight — each exercise then gets its own history and progression here.")}</div> : <>
                    <div style={{
              overflowX: 'auto'
            }}>
                      <table className="table">
                        <thead>
                          <tr>
                            <th>{i18t("Exercise")}</th>
                            <th>{i18t("Muscle")}</th>
                            <th>{i18t("Sessions")}</th>
                            <th>{i18t("Total sets")}</th>
                            <th>{i18t("Best weight")}</th>
                            <th>{i18t("Last used")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exercises.map(e => <tr key={e.name} onClick={() => setExercise(e.name)} style={{
                    cursor: 'pointer'
                  }} className={selectedExercise === e.name ? 'tg-ex-row-active' : ''}>
                              <td data-label={i18t("Exercise")}>
                                <b>{e.name}</b>
                              </td>
                              <td data-label={i18t("Muscle")}>{e.muscle ? e.muscle.replace('_', ' ') : '—'}</td>
                              <td data-label={i18t("Sessions")}>{e.sessions}</td>
                              <td data-label={i18t("Total sets")}>{e.totalSets || '—'}</td>
                              <td data-label={i18t("Best weight")}>{e.bestWeightKg !== null ? `${e.bestWeightKg} kg` : '—'}</td>
                              <td data-label={i18t("Last used")}>{e.lastDate}</td>
                            </tr>)}
                        </tbody>
                      </table>
                    </div>
                    <div className="tg-prog-head">
                      <span>{i18t("Weight progression —")}<b>{selectedExercise}</b>
                      </span>
                      <span className="tg-prog-hint">{i18t("tap an exercise row to switch")}</span>
                    </div>
                    {progression.some(p => p.value !== null) ? <Chart series={[{
              name: selectedExercise,
              color: 'var(--cyan-400)',
              area: true,
              points: progression.map(p => ({
                date: p.date,
                value: p.value
              }))
            }]} height={150} unit={i18t(" kg")} decimals={1} ariaLabel={i18t('{name} weight progression', { name: selectedExercise })} /> : <div className="hint">{i18t("No weight was recorded for this exercise — sets and reps are still saved.")}</div>}
                  </>}
              </Card>
            </>}
        </>}
    </>;
}
