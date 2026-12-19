import { useMemo, useState } from 'react';
import type { GymBodyRegion, GymFocus, TrainingSession } from '../lib/types';
import { addDays, todayISO } from '../lib/utils';
import { Card, CardHead, Segmented } from './ui';
import { BarChart, Chart } from './charts';
import {
  BODY_REGIONS,
  GYM_FOCUSES,
  UNCLASSIFIED,
  exerciseHistory,
  exerciseProgression,
  gymMatchesFocus,
  gymMatchesRegion,
  gymMonthlyActivity,
  gymRpeTrend,
  gymStats,
  gymWeeklyActivity,
  isGymFocus,
  isGymSession,
} from '../lib/gymCategories';

type Range = 30 | 90 | 365 | 'all';

/**
 * Gym training insights — classification, volume, distribution and RPE trends.
 * Built only from saved Gym sessions; older unclassified rows stay "Unclassified".
 */
export function GymInsights({ sessions }: { sessions: TrainingSession[] }) {
  const today = todayISO();
  const [range, setRange] = useState<Range>(90);
  const [region, setRegion] = useState<'all' | GymBodyRegion>('all');
  const [focus, setFocus] = useState<'all' | GymFocus | 'unclassified'>('all');
  const [exercise, setExercise] = useState<string>('');

  const gymAll = useMemo(() => sessions.filter(isGymSession), [sessions]);

  const inRange = useMemo(() => {
    const from = range === 'all' ? null : addDays(today, -(range - 1));
    return gymAll.filter((s) => (!from || s.date >= from) && s.date <= today);
  }, [gymAll, range, today]);

  const filtered = useMemo(
    () =>
      inRange.filter((s) => {
        if (region !== 'all' && !gymMatchesRegion(s, region)) return false;
        if (focus === 'unclassified') return !isGymFocus(s.trainingFocus);
        if (focus !== 'all' && !gymMatchesFocus(s, focus)) return false;
        return true;
      }),
    [inRange, region, focus],
  );

  const stats = useMemo(() => gymStats(filtered), [filtered]);

  const charts = useMemo(() => {
    const from = range === 'all' ? (filtered.length ? [...filtered].sort((a, b) => (a.date < b.date ? -1 : 1))[0].date : addDays(today, -89)) : addDays(today, -(range - 1));
    const weeks = gymWeeklyActivity(filtered, from, today);
    const months = gymMonthlyActivity(filtered, from, today);
    const rpe = gymRpeTrend(filtered).map((p) => ({ date: p.date, value: p.value }));
    return { weeks, months, rpe };
  }, [filtered, range, today]);

  const exercises = useMemo(() => exerciseHistory(filtered), [filtered]);
  const selectedExercise = exercise || exercises[0]?.name || '';
  const progression = useMemo(
    () => (selectedExercise ? exerciseProgression(filtered, selectedExercise) : []),
    [filtered, selectedExercise],
  );

  const filtersActive = region !== 'all' || focus !== 'all';

  return (
    <>
      <div className="tr-filter-row tg-insight-filters">
        <label htmlFor="tg-ins-region">Gym body area</label>
        <select
          id="tg-ins-region"
          className="tr-filter-select"
          value={region}
          onChange={(e) => setRegion(e.target.value as 'all' | GymBodyRegion)}
        >
          <option value="all">All body areas</option>
          {BODY_REGIONS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
        <label htmlFor="tg-ins-focus">Training focus</label>
        <select
          id="tg-ins-focus"
          className="tr-filter-select"
          value={focus}
          onChange={(e) => setFocus(e.target.value as 'all' | GymFocus | 'unclassified')}
        >
          <option value="all">All focuses</option>
          {GYM_FOCUSES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
          <option value="unclassified">{UNCLASSIFIED}</option>
        </select>
        <Segmented
          ariaLabel="Gym date range"
          value={range}
          onChange={setRange}
          options={[
            { value: 30, label: '30d' },
            { value: 90, label: '90d' },
            { value: 365, label: '1y' },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>

      {gymAll.length === 0 ? (
        <Card style={{ marginBottom: 16 }}>
          <CardHead title="Gym training" sub="Gym sessions only · classification, volume and focus" />
          <div className="hint" style={{ padding: '6px 0 4px' }}>
            No Gym sessions yet. Log a Gym workout with a Training Report and its body areas, focus, frequency and RPE
            trends will appear here.
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">Gym sessions</span>
              </div>
              <div className="tile-value" style={{ fontSize: 24 }}>
                {stats.sessions}
              </div>
              <div className="tile-foot">
                {filtersActive ? `of ${inRange.length} in range` : `${stats.classified} classified · ${stats.unclassified} unclassified`}
              </div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">Gym training time</span>
              </div>
              <div className="tile-value" style={{ fontSize: 24 }}>
                {Math.round(stats.totalMinutes / 60)}
                <span className="unit">h</span>
              </div>
              <div className="tile-foot">
                {stats.totalMinutes.toLocaleString()} min · avg {stats.avgDuration ?? '—'} min/session
              </div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">Frequency</span>
              </div>
              <div className="tile-value" style={{ fontSize: 24 }}>
                {stats.perWeek ?? '—'}
                <span className="unit">/wk</span>
              </div>
              <div className="tile-foot">
                {stats.firstDate ? `${stats.firstDate} → ${stats.lastDate}` : 'No dated sessions'}
              </div>
            </div>
            <div className="tile">
              <div className="tile-top">
                <span className="tile-label">Average RPE</span>
              </div>
              <div className="tile-value" style={{ fontSize: 24 }}>
                {stats.avgRpe ?? '—'}
                <span className="unit">/10</span>
              </div>
              <div className="tile-foot">reported session difficulty</div>
            </div>
          </div>

          {stats.sessions === 0 ? (
            <Card style={{ marginBottom: 16 }}>
              <CardHead title="No Gym sessions match" sub="Try another body area, focus or range" />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setRegion('all');
                  setFocus('all');
                }}
              >
                Reset Gym filters
              </button>
            </Card>
          ) : (
            <>
              <div className="grid grid-dash tg-dist-grid" style={{ marginBottom: 16 }}>
                <Card>
                  <CardHead
                    title="Distribution by body area"
                    sub="share of matching Gym sessions · multi-area sessions appear in each area"
                  />
                  {stats.byRegion.length === 0 ? (
                    <div className="hint">No classified sessions in this selection.</div>
                  ) : (
                    <div className="tg-dist">
                      {stats.byRegion.map((r) => (
                        <div className="tg-dist-row" key={r.key}>
                          <span className="tg-dist-label">
                            {BODY_REGIONS.find((b) => b.id === r.key)?.icon}{' '}
                            {BODY_REGIONS.find((b) => b.id === r.key)?.title ?? r.label}
                          </span>
                          <span className="tg-dist-bar">
                            <i style={{ width: `${Math.max(4, Math.round(r.share * 100))}%` }} />
                          </span>
                          <span className="tg-dist-val">
                            {r.sessions} · {Math.round(r.share * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {stats.byMuscle.length > 0 && (
                    <>
                      <div className="tg-dist-sub">Specific muscle groups logged</div>
                      <div className="tg-muscle-tags">
                        {stats.byMuscle.map((m) => (
                          <span className="tg-muscle-tag" key={m.key}>
                            {m.label} <b>{m.sessions}</b>
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </Card>
                <Card>
                  <CardHead title="Distribution by primary focus" sub="share of matching Gym sessions" />
                  {stats.byFocus.length === 0 ? (
                    <div className="hint">No sessions in this selection.</div>
                  ) : (
                    <div className="tg-dist">
                      {stats.byFocus.map((r) => (
                        <div className="tg-dist-row" key={r.key}>
                          <span className="tg-dist-label">
                            {GYM_FOCUSES.find((f) => f.id === r.key)?.icon} {r.label}
                          </span>
                          <span className="tg-dist-bar violet">
                            <i style={{ width: `${Math.max(4, Math.round(r.share * 100))}%` }} />
                          </span>
                          <span className="tg-dist-val">
                            {r.sessions} · {Math.round(r.share * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <div className="grid grid-dash" style={{ marginBottom: 16 }}>
                <Card>
                  <CardHead title="Weekly Gym activity" sub="sessions per week (Monday start)" />
                  <BarChart
                    points={charts.weeks.map((w) => ({ date: w.key, value: w.sessions || null }))}
                    height={140}
                    color="var(--cyan-400)"
                  />
                  <div className="tr-scale-note" style={{ marginTop: 8 }}>
                    Peak week: {Math.max(...charts.weeks.map((w) => w.sessions), 0)} session(s) ·{' '}
                    {charts.weeks.reduce((a, w) => a + w.minutes, 0).toLocaleString()} min in range
                  </div>
                </Card>
                <Card>
                  <CardHead title="Monthly Gym activity" sub="sessions per month" />
                  <BarChart
                    points={charts.months.map((m) => ({ date: `${m.key}-01`, value: m.sessions || null }))}
                    height={140}
                    color="var(--blue-400)"
                  />
                  <div className="tr-scale-note" style={{ marginTop: 8 }}>
                    {charts.months.length} month{charts.months.length === 1 ? '' : 's'} in range · monthly totals use only
                    logged sessions
                  </div>
                </Card>
              </div>

              <Card style={{ marginBottom: 16 }}>
                <CardHead title="RPE trend — Gym" sub="1–10 reported session difficulty, chronological" />
                {charts.rpe.length < 2 ? (
                  <div className="hint">At least two Gym sessions are needed to draw a trend.</div>
                ) : (
                  <Chart
                    series={[{ name: 'Gym RPE', color: 'var(--violet-400)', area: true, points: charts.rpe }]}
                    height={170}
                    yMin={0}
                    yMax={10}
                    yTicks={[0, 2, 4, 6, 8, 10]}
                    unit="/10"
                    decimals={0}
                    ariaLabel="Gym RPE trend"
                  />
                )}
              </Card>

              <Card>
                <CardHead
                  title="Exercise history"
                  sub={
                    exercises.length
                      ? `${exercises.length} exercise${exercises.length === 1 ? '' : 's'} with saved detail · optional`
                      : 'Add Exercise Details in a Gym report to unlock exercise history'
                  }
                />
                {exercises.length === 0 ? (
                  <div className="hint">
                    No exercise-level entries in this selection yet. During a Gym report, open “Exercise Details” and
                    add name, sets, reps and weight — each exercise then gets its own history and progression here.
                  </div>
                ) : (
                  <>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Exercise</th>
                            <th>Muscle</th>
                            <th>Sessions</th>
                            <th>Total sets</th>
                            <th>Best weight</th>
                            <th>Last used</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exercises.map((e) => (
                            <tr
                              key={e.name}
                              onClick={() => setExercise(e.name)}
                              style={{ cursor: 'pointer' }}
                              className={selectedExercise === e.name ? 'tg-ex-row-active' : ''}
                            >
                              <td data-label="Exercise">
                                <b>{e.name}</b>
                              </td>
                              <td data-label="Muscle">{e.muscle ? e.muscle.replace('_', ' ') : '—'}</td>
                              <td data-label="Sessions">{e.sessions}</td>
                              <td data-label="Total sets">{e.totalSets || '—'}</td>
                              <td data-label="Best weight">{e.bestWeightKg !== null ? `${e.bestWeightKg} kg` : '—'}</td>
                              <td data-label="Last used">{e.lastDate}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="tg-prog-head">
                      <span>
                        Weight progression — <b>{selectedExercise}</b>
                      </span>
                      <span className="tg-prog-hint">tap an exercise row to switch</span>
                    </div>
                    {progression.some((p) => p.value !== null) ? (
                      <Chart
                        series={[
                          {
                            name: selectedExercise,
                            color: 'var(--cyan-400)',
                            area: true,
                            points: progression.map((p) => ({ date: p.date, value: p.value })),
                          },
                        ]}
                        height={150}
                        unit=" kg"
                        decimals={1}
                        ariaLabel={`${selectedExercise} weight progression`}
                      />
                    ) : (
                      <div className="hint">No weight was recorded for this exercise — sets and reps are still saved.</div>
                    )}
                  </>
                )}
              </Card>
            </>
          )}
        </>
      )}
    </>
  );
}
