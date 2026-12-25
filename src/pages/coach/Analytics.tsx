import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary } from '../../lib/coachInsights';
import { groupSummary, teamDailySeries, weeklyRollup } from '../../lib/coachInsights';
import { Chart, BarChart } from '../../components/charts';
import { RangePicker, defaultRange, resolveRange, type RangeSel } from '../../components/coach/bits';
import { addDays, round, todayISO } from '../../lib/utils';
import { buildCsv, downloadCsv, exportFilename } from '../../lib/coachReports';
import { IconDownload } from '../../components/icons';
import { coachHash } from '../../lib/coachNav';
import type { GymBodyRegion, GymFocus } from '../../lib/types';
import { BODY_REGIONS, GYM_FOCUSES, UNCLASSIFIED, gymFocusLabel, gymMatchesFocus, gymMatchesRegion, isGymFocus, isGymSession } from '../../lib/gymCategories';
export function Analytics({
  summaries,
  data,
  actions
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  useLang();
  const today = todayISO();
  const [range, setRange] = useState<RangeSel>(() => defaultRange(30));
  const [group, setGroup] = useState('all');
  const [gymRegion, setGymRegion] = useState<'all' | GymBodyRegion>('all');
  const [gymFocus, setGymFocus] = useState<'all' | GymFocus | 'unclassified'>('all');
  const resolved = resolveRange(range);
  const scoped = useMemo(() => summaries.filter(s => {
    if (group === 'all') return true;
    if (group === 'none') return !s.groupId;
    return s.groupId === group;
  }), [summaries, group]);
  const daily = useMemo(() => teamDailySeries(scoped.map(s => ({
    checks: s.checks,
    sessions: s.sessions,
    profile: s.profile
  })), resolved.dates), [scoped, resolved.dates]);
  const weekStarts = useMemo(() => {
    const out: string[] = [];
    let cur = resolved.from;
    let guard = 0;
    while (cur <= resolved.to && guard < 200) {
      out.push(cur);
      cur = addDays(cur, 7);
      guard++;
    }
    return out;
  }, [resolved.from, resolved.to]);
  const weeks = useMemo(() => weeklyRollup(daily, weekStarts), [daily, weekStarts]);
  const agg = useMemo(() => {
    const submitted = daily.reduce((a, d) => a + d.submitted, 0);
    const expected = daily.reduce((a, d) => a + d.total, 0);
    const rN = daily.reduce((a, d) => a + d.readinessN, 0);
    const rSum = daily.reduce((a, d) => a + (d.avgReadiness ?? 0) * d.readinessN, 0);
    const qPts = daily.filter(d => d.avgSleepQuality !== null && d.sleepQualityN > 0);
    const qN = qPts.reduce((a, d) => a + d.sleepQualityN, 0);
    const qSum = qPts.reduce((a, d) => a + (d.avgSleepQuality as number) * d.sleepQualityN, 0);
    const fPts = daily.filter(d => d.avgFatigue !== null);
    const sPts = daily.filter(d => d.avgStress !== null);
    const hPts = daily.filter(d => d.avgSleepHours !== null);
    const wMean = (rows: typeof qPts, key: 'avgSleepQuality' | 'avgFatigue' | 'avgStress' | 'avgSleepHours') => rows.length ? round(rows.reduce((a, d) => a + (d[key] as number), 0) / rows.length, 2) : null;
    return {
      submitted,
      expected,
      completion: expected ? submitted / expected : null,
      avgReadiness: rN ? round(rSum / rN, 1) : null,
      readinessN: rN,
      avgQuality: qN ? round(qSum / qN, 2) : null,
      avgFatigue: wMean(fPts, 'avgFatigue'),
      avgStress: wMean(sPts, 'avgStress'),
      avgSleepHours: wMean(hPts, 'avgSleepHours'),
      daysWithData: daily.filter(d => d.submitted > 0).length
    };
  }, [daily]);
  const groupRows = useMemo(() => {
    const rows = (data.groups ?? []).map(g => groupSummary(summaries, g.id, g.name, today));
    rows.push(groupSummary(summaries, null, 'No group', today));
    return rows.filter(r => r.swimmers > 0 || data.groups.some(g => g.id === r.groupId));
  }, [summaries, data.groups, today]);
  const gymRows = useMemo(() => {
    return scoped.map(sw => {
      const gym = sw.sessions.filter(s => isGymSession(s) && s.date >= resolved.from && s.date <= resolved.to && (gymRegion === 'all' || gymMatchesRegion(s, gymRegion)) && (gymFocus === 'unclassified' ? !isGymFocus(s.trainingFocus) : gymFocus === 'all' || gymMatchesFocus(s, gymFocus)));
      const regionCounts = new Map<string, number>();
      const focusCounts = new Map<string, number>();
      let unclassified = 0;
      for (const s of gym) {
        for (const r of s.bodyRegions ?? []) regionCounts.set(r, (regionCounts.get(r) ?? 0) + 1);
        if (isGymFocus(s.trainingFocus)) {
          focusCounts.set(s.trainingFocus, (focusCounts.get(s.trainingFocus) ?? 0) + 1);
        } else {
          unclassified += 1;
        }
      }
      // Ties resolve by first seen in date-descending order.
      const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
      const topRegion = top(regionCounts);
      const topFocus = top(focusCounts) || (unclassified === gym.length ? 'unclassified' : '');
      return {
        id: sw.id,
        name: sw.name,
        sessions: gym.length,
        minutes: gym.reduce((a, s) => a + s.durationMin, 0),
        avgRpe: gym.length ? round(gym.reduce((a, s) => a + s.rpe, 0) / gym.length, 1) : null,
        topRegion: topRegion ? i18t(BODY_REGIONS.find(b => b.id === topRegion)?.title ?? topRegion) : '',
        topFocus: topFocus === 'unclassified' ? i18t(UNCLASSIFIED) : gymFocusLabel(topFocus as GymFocus)
      };
    }).filter(r => r.sessions > 0).sort((a, b) => b.sessions - a.sessions);
  }, [scoped, resolved.from, resolved.to, gymRegion, gymFocus]);
  const groupLabel = group === 'all' ? i18t('All groups') : group === 'none' ? i18t('No group') : data.groups.find(g => g.id === group)?.name ?? i18t('Group');
  const exportCsv = () => {
    const content = buildCsv({
      title: i18t('Team analytics — daily aggregates'),
      period: resolved.label,
      coverage: i18t('{n} swimmers · {group} · {submitted} check-ins over {expected} expected swimmer-days', { n: scoped.length, group: groupLabel, submitted: agg.submitted, expected: agg.expected }),
      generatedFor: 'coach'
    }, ['date', 'submitted_checkins', 'connected_swimmers', 'completion_pct', 'avg_readiness', 'readiness_contributors', 'avg_sleep_quality', 'avg_sleep_hours', 'avg_fatigue', 'avg_stress'], daily.map(d => [d.date, d.submitted, d.total, d.completion === null ? null : round(d.completion * 100, 1), d.avgReadiness, d.readinessN, d.avgSleepQuality, d.avgSleepHours, d.avgFatigue, d.avgStress]));
    downloadCsv(exportFilename('analytics', 'team'), content);
    actions.toast(i18t('Exported daily team aggregates to CSV'));
  };
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Team analytics")}</h1>
          <p>{i18t("Aggregates only. Every average shows how many swimmers contributed; missing check-ins are excluded and never counted as zero.")}</p>
        </div>
        <div className="c-head-right">
          <select className="c-select" value={group} onChange={e => setGroup(e.target.value)} aria-label={i18t("Group filter")}>
            <option value="all">{i18t("All groups")}</option>
            {data.groups.map(g => <option key={g.id} value={g.id}>
                {g.name}
              </option>)}
            <option value="none">{i18t("No group")}</option>
          </select>
          <button className="btn btn-ghost btn-sm" type="button" onClick={exportCsv} disabled={!daily.length}>
            <IconDownload size={14} />{' '}{i18t("CSV")}</button>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head" style={{
        flexWrap: 'wrap'
      }}>
          <div>
            <h2>{groupLabel} · {resolved.label}</h2>
            <div className="sub">
              {scoped.length} {i18t("swimmer")}{scoped.length === 1 ? '' : 's'} {i18t("in scope ·")} {agg.submitted} {i18t("check-ins of")}{' '}
              {agg.expected} {i18t("expected swimmer-days ·")} {agg.daysWithData} {i18t("day")}{agg.daysWithData === 1 ? '' : 's'}{' '}{i18t("with data")}</div>
          </div>
          <div className="spacer" />
          <RangePicker value={range} onChange={setRange} />
        </div>

        <div className="cstat-grid" style={{
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))'
      }}>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Avg readiness")}</span>
            </div>
            <div className="cstat-value">{agg.avgReadiness === null ? '—' : agg.avgReadiness}</div>
            <div className="cstat-sub">{agg.readinessN} {i18t("scored check-ins")}</div>
          </div>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Check-in completion")}</span>
            </div>
            <div className="cstat-value">{agg.completion === null ? '—' : `${round(agg.completion * 100, 0)}%`}</div>
            <div className="cstat-sub">
              {agg.submitted} / {agg.expected}{' '}{i18t("swimmer-days")}</div>
          </div>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Avg sleep quality")}</span>
            </div>
            <div className="cstat-value">
              {agg.avgQuality === null ? '—' : agg.avgQuality}
              <span className="unit">/5</span>
            </div>
            <div className="cstat-sub">{i18t("from submitted values")}</div>
          </div>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Avg sleep duration")}</span>
            </div>
            <div className="cstat-value">
              {agg.avgSleepHours === null ? '—' : agg.avgSleepHours}
              <span className="unit">h</span>
            </div>
            <div className="cstat-sub">{i18t("per recorded night")}</div>
          </div>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Avg fatigue")}</span>
            </div>
            <div className="cstat-value">
              {agg.avgFatigue === null ? '—' : agg.avgFatigue}
              <span className="unit">/10</span>
            </div>
            <div className="cstat-sub">{i18t("lower is better")}</div>
          </div>
          <div className="cstat">
            <div className="cstat-top">
              <span className="cstat-label">{i18t("Avg stress")}</span>
            </div>
            <div className="cstat-value">
              {agg.avgStress === null ? '—' : agg.avgStress}
              <span className="unit">/10</span>
            </div>
            <div className="cstat-sub">{i18t("lower is better")}</div>
          </div>
        </div>
      </section>

      {agg.submitted === 0 ? <div className="c-empty">
          <h3>{i18t("No check-ins in this period")}</h3>
          <p>{i18t("Pick a wider range or another group.")}</p>
        </div> : <>
          <section className="c-panel">
            <div className="c-panel-head">
              <div>
                <h2>{i18t("Team trends")}</h2>
                <div className="sub">{i18t("Daily averages across swimmers who submitted that day")}</div>
              </div>
            </div>
            <div className="c-chart-grid">
              <div className="c-chart-card wide">
                <div className="c-chart-head">
                  <h3>{i18t("Team readiness")}</h3>
                  <span className="sub">{i18t("daily mean · contributors shown below")}</span>
                </div>
                <Chart series={[{
              name: i18t('Team average readiness'),
              color: 'var(--blue-400)',
              area: true,
              points: daily.map(d => ({
                date: d.date,
                value: d.avgReadiness
              }))
            }]} height={200} yMin={0} yMax={100} yTicks={[0, 25, 50, 75, 100]} ariaLabel={i18t("Team average readiness trend")} />
                <div className="c-chart-note">{i18t("Contributors on latest day with data:")}{' '}
                  {(() => {
                const last = [...daily].reverse().find(d => d.submitted > 0);
                return last ? i18t('{n} of {total} swimmers ({date})', { n: last.readinessN, total: last.total, date: last.date }) : '—';
              })()}{i18t(". Hover a point for the exact date and value.")}</div>
              </div>

              <div className="c-chart-card">
                <div className="c-chart-head">
                  <h3>{i18t("Daily check-in completion")}</h3>
                  <span className="sub">{i18t("% of connected swimmers")}</span>
                </div>
                <BarChart points={daily.map(d => ({
              date: d.date,
              value: d.completion === null ? null : round(d.completion * 100, 0)
            }))} height={160} unit="%" yMaxOverride={100} color="var(--blue-400)" />
              </div>

              <div className="c-chart-card">
                <div className="c-chart-head">
                  <h3>{i18t("Sleep quality & duration")}</h3>
                  <span className="sub">{i18t("quality 1–5 · hours")}</span>
                </div>
                <Chart series={[{
              name: i18t('Sleep quality (×2)'),
              color: 'var(--cyan-400)',
              area: true,
              points: daily.map(d => ({
                date: d.date,
                value: d.avgSleepQuality === null ? null : round(d.avgSleepQuality * 2, 1)
              }))
            }, {
              name: i18t('Sleep hours'),
              color: 'var(--violet-400)',
              points: daily.map(d => ({
                date: d.date,
                value: d.avgSleepHours
              }))
            }]} height={160} yMin={0} yMax={12} yTicks={[0, 3, 6, 9, 12]} ariaLabel={i18t("Team sleep quality and duration")} />
                <div className="legend">
                  <span>
                    <span className="dot" style={{
                  background: 'var(--cyan-400)'
                }} />{i18t("Sleep quality (1–5, scaled ×2 to share the axis)")}</span>
                  <span>
                    <span className="dot" style={{
                  background: 'var(--violet-400)'
                }} />{i18t("Sleep hours")}</span>
                </div>
              </div>

              <div className="c-chart-card">
                <div className="c-chart-head">
                  <h3>{i18t("Fatigue & stress")}</h3>
                  <span className="sub">{i18t("daily mean · 1–10")}</span>
                </div>
                <Chart series={[{
              name: 'Fatigue',
              color: 'var(--amber-400)',
              points: daily.map(d => ({
                date: d.date,
                value: d.avgFatigue
              }))
            }, {
              name: 'Stress',
              color: 'var(--attention)',
              points: daily.map(d => ({
                date: d.date,
                value: d.avgStress
              }))
            }]} height={160} yMin={0} yMax={10} yTicks={[0, 2, 4, 6, 8, 10]} ariaLabel={i18t("Team fatigue and stress trend")} />
                <div className="legend">
                  <span>
                    <span className="dot" style={{
                  background: 'var(--amber-400)'
                }} />{i18t("Fatigue")}</span>
                  <span>
                    <span className="dot" style={{
                  background: 'var(--attention)'
                }} />{i18t("Stress")}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="c-panel">
            <div className="c-panel-head">
              <div>
                <h2>{i18t("Weekly overview")}</h2>
                <div className="sub">{i18t("7-day buckets from")} {resolved.from} {i18t("· averages use only submitted records")}</div>
              </div>
            </div>
            <div className="c-table-wrap cardify">
              <table className="ctable responsive compact">
                <thead>
                  <tr>
                    <th>{i18t("Week starting")}</th>
                    <th>{i18t("Check-ins")}</th>
                    <th>{i18t("Completion")}</th>
                    <th>{i18t("Avg readiness")}</th>
                    <th>{i18t("Avg sleep")}</th>
                    <th>{i18t("Avg quality")}</th>
                    <th>{i18t("Avg fatigue")}</th>
                    <th>{i18t("Avg stress")}</th>
                  </tr>
                </thead>
                <tbody>
                  {weeks.map(w => <tr key={w.weekStart} className="no-hover">
                      <td data-label={i18t("Week starting")}>{w.weekStart}</td>
                      <td data-label={i18t("Check-ins")}>
                        {w.checkIns} / {w.expected}
                      </td>
                      <td data-label={i18t("Completion")}>{w.completion === null ? '—' : `${round(w.completion * 100, 0)}%`}</td>
                      <td data-label={i18t("Avg readiness")}>
                        {w.avgReadiness === null ? '—' : `${w.avgReadiness} (n=${w.readinessN})`}
                      </td>
                      <td data-label={i18t("Avg sleep")}>{w.avgSleepHours === null ? '—' : `${w.avgSleepHours} h`}</td>
                      <td data-label={i18t("Avg quality")}>{w.avgSleepQuality === null ? '—' : `${w.avgSleepQuality}/5`}</td>
                      <td data-label={i18t("Avg fatigue")}>{w.avgFatigue === null ? '—' : `${w.avgFatigue}/10`}</td>
                      <td data-label={i18t("Avg stress")}>{w.avgStress === null ? '—' : `${w.avgStress}/10`}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </>}

      <section className="c-panel">
        <div className="c-panel-head" style={{
        flexWrap: 'wrap'
      }}>
          <div>
            <h2>{i18t("Gym training — connected swimmers")}</h2>
            <div className="sub">
              {resolved.label} · {gymRows.length} {i18t("swimmer")}{gymRows.length === 1 ? '' : 's'}{' '}{i18t("with matching Gym sessions · read-only athlete submissions")}</div>
          </div>
          <div className="spacer" />
          <select className="c-select sm" value={gymRegion} onChange={e => setGymRegion(e.target.value as 'all' | GymBodyRegion)} aria-label={i18t("Filter swimmers by Gym body area")}>
            <option value="all">{i18t("All body areas")}</option>
            {BODY_REGIONS.map(b => <option key={b.id} value={b.id}>
                {i18t(b.title)}
              </option>)}
          </select>
          <select className="c-select sm" value={gymFocus} onChange={e => setGymFocus(e.target.value as 'all' | GymFocus | 'unclassified')} aria-label={i18t("Filter swimmers by Gym focus")}>
            <option value="all">{i18t("All training focuses")}</option>
            {GYM_FOCUSES.map(f => <option key={f.id} value={f.id}>
                {i18t(f.title)}
              </option>)}
            <option value="unclassified">{UNCLASSIFIED}</option>
          </select>
        </div>
        {gymRows.length === 0 ? <div className="c-empty" style={{
        padding: 22
      }}>{i18t("No connected swimmer has Gym sessions matching this selection in the chosen range.")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Swimmer")}</th>
                  <th>{i18t("Gym sessions")}</th>
                  <th>{i18t("Total duration")}</th>
                  <th>{i18t("Avg RPE")}</th>
                  <th>{i18t("Most-trained body area")}</th>
                  <th>{i18t("Most-used focus")}</th>
                </tr>
              </thead>
              <tbody>
                {gymRows.map(r => <tr key={r.id} onClick={() => actions.navigate(coachHash('athlete', r.id))} style={{
              cursor: 'pointer'
            }}>
                    <td data-label={i18t("Swimmer")}>
                      <b>{r.name}</b>
                    </td>
                    <td data-label={i18t("Gym sessions")}>{r.sessions}</td>
                    <td data-label={i18t("Total duration")}>{r.minutes.toLocaleString()} {i18t("min")}</td>
                    <td data-label={i18t("Avg RPE")}>{r.avgRpe ?? '—'}</td>
                    <td data-label={i18t("Most-trained body area")}>{r.topRegion || '—'}</td>
                    <td data-label={i18t("Most-used focus")}>{r.topFocus || '—'}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
        <div className="c-chart-note">{i18t("Filters apply to connected swimmers only. Tap a row to open that swimmer’s Gym history.")}</div>
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Group comparison")}</h2>
            <div className="sub">{i18t("Aggregate-level only · readiness today compared with each group’s 7-day average")}</div>
          </div>
        </div>
        {groupRows.length === 0 ? <div className="c-empty" style={{
        padding: 22
      }}>{i18t("Create training groups to compare them here.")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Group")}</th>
                  <th>{i18t("Swimmers")}</th>
                  <th>{i18t("Checked in today")}</th>
                  <th>{i18t("Avg readiness today")}</th>
                  <th>{i18t("Avg readiness 7d")}</th>
                  <th>{i18t("Completion 7d")}</th>
                  <th>{i18t("Sleep quality 7d")}</th>
                  <th>{i18t("Fatigue 7d")}</th>
                  <th>{i18t("Stress 7d")}</th>
                  <th>{i18t("Needs attention")}</th>
                </tr>
              </thead>
              <tbody>
                {groupRows.map(g => <tr key={g.groupId ?? 'none'} className="no-hover">
                    <td data-label={i18t("Group")}>
                      <b>{g.name}</b>
                    </td>
                    <td data-label={i18t("Swimmers")}>{g.swimmers}</td>
                    <td data-label={i18t("Checked in today")}>
                      {g.checkedInToday}/{g.swimmers}
                    </td>
                    <td data-label={i18t("Avg readiness today")}>
                      {g.avgReadiness === null ? '—' : `${g.avgReadiness} (n=${g.readinessN})`}
                    </td>
                    <td data-label={i18t("Avg readiness 7d")}>{g.avg7dReadiness === null ? '—' : g.avg7dReadiness}</td>
                    <td data-label={i18t("Completion 7d")}>
                      {g.completion7d === null ? '—' : `${round(g.completion7d * 100, 0)}%`}
                    </td>
                    <td data-label={i18t("Sleep quality 7d")}>{g.avgSleepQuality7d === null ? '—' : `${g.avgSleepQuality7d}/5`}</td>
                    <td data-label={i18t("Fatigue 7d")}>{g.avgFatigue7d === null ? '—' : `${g.avgFatigue7d}/10`}</td>
                    <td data-label={i18t("Stress 7d")}>{g.avgStress7d === null ? '—' : `${g.avgStress7d}/10`}</td>
                    <td data-label={i18t("Needs attention")}>{g.attention}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
      </section>
    </>;
}
