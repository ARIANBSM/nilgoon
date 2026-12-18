import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary } from '../../lib/coachInsights';
import {
  HEALTH_META,
  fmtScore,
  fmtDelta,
  fmtDateTime,
  teamStats,
  teamDailySeries,
} from '../../lib/coachInsights';
import { Chart } from '../../components/charts';
import { Avatar, HealthPill, StatCard } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import { addDays, fmtShort, relativeDay, statusFor, todayISO } from '../../lib/utils';
import { IconRefresh, IconArrowRight } from '../../components/icons';

export function Overview({
  summaries,
  data,
  actions,
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  const today = todayISO();
  const stats = useMemo(() => teamStats(summaries), [summaries]);
  const [sort, setSort] = useState<'attention' | 'name' | 'score'>('attention');

  const healthyOrder: Record<string, number> = { attention: 0, watch: 1, none: 2, good: 3 };
  const sorted = useMemo(() => {
    const list = [...summaries];
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'score') list.sort((a, b) => (b.readiness ?? -1) - (a.readiness ?? -1));
    else
      list.sort(
        (a, b) =>
          healthyOrder[a.health] - healthyOrder[b.health] ||
          (a.deltaFromBaseline ?? 0) - (b.deltaFromBaseline ?? 0) ||
          a.name.localeCompare(b.name),
      );
    return list;
  }, [summaries, sort]);

  const trend = useMemo(() => {
    const dates: string[] = [];
    for (let i = 13; i >= 0; i--) dates.push(addDays(today, -i));
    const rows = teamDailySeries(
      summaries.map((s) => ({ checks: s.checks, sessions: s.sessions, profile: s.profile })),
      dates,
    );
    return {
      dates,
      readiness: rows.map((r) => r.avgReadiness),
      contributors: rows,
    };
  }, [summaries, today]);

  const alertCount = summaries.reduce((n, s) => n + s.alerts.length, 0);

  return (
    <>
      <div className="c-head">
        <div>
          <h1>How is the team doing today?</h1>
          <p>
            Live view of {stats.total} connected swimmer{stats.total === 1 ? '' : 's'} · {stats.checkedInToday} checked
            in today · data refreshed {fmtDateTime(data.loadedAt)}
          </p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.refresh()}>
            <IconRefresh size={14} /> Refresh
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => actions.navigate('/coach/invitations')}>
            Invite swimmer
          </button>
        </div>
      </div>

      {stats.total === 0 ? (
        <div className="c-empty">
          <h3>No swimmers connected yet</h3>
          <p>
            Generate a single-use invitation code and share it with your swimmer. They approve the connection inside
            NILGOON, and from that moment their real Morning Check-ins appear here — nothing is imported or invented.
          </p>
          <button className="btn btn-primary" type="button" onClick={() => actions.navigate('/coach/invitations')}>
            Create an invitation <IconArrowRight size={14} />
          </button>
        </div>
      ) : (
        <>
          <div className="cstat-grid">
            <StatCard label="Connected swimmers" value={stats.total} sub="Active connections" />
            <StatCard
              label="Active today"
              value={stats.checkedInToday}
              sub={stats.total ? `${Math.round((stats.checkedInToday / stats.total) * 100)}% of team checked in` : '—'}
              accent="var(--blue-500)"
            />
            <StatCard label="Today's check-ins" value={stats.checkedInToday} sub={`Morning Check · ${fmtShort(today)}`} />
            <StatCard
              label="Missing check-ins"
              value={stats.missingToday}
              sub={stats.missingToday ? 'Not counted as zero in averages' : 'Everyone submitted today'}
              accent={stats.missingToday ? 'var(--moderate)' : undefined}
              onClick={() => actions.navigate('/coach/swimmers')}
            />
            <StatCard
              label="Avg readiness today"
              value={
                stats.avgReadinessToday === null ? (
                  '—'
                ) : (
                  <>
                    {fmtScore(stats.avgReadinessToday)}
                    <span className="unit">/100</span>
                  </>
                )
              }
              sub={
                stats.readinessContributors
                  ? `${stats.readinessContributors} swimmer${stats.readinessContributors === 1 ? '' : 's'} contributing`
                  : 'No scored check-ins yet today'
              }
              accent={
                stats.avgReadinessToday === null
                  ? undefined
                  : statusFor(stats.avgReadinessToday) === 'good'
                    ? 'var(--good)'
                    : statusFor(stats.avgReadinessToday) === 'attention'
                      ? 'var(--attention)'
                      : statusFor(stats.avgReadinessToday) === 'moderate'
                        ? 'var(--moderate)'
                        : 'var(--normal)'
              }
            />
            <StatCard
              label="Needs attention"
              value={stats.attention}
              sub={`${stats.watch} worth monitoring · ${alertCount} open alert${alertCount === 1 ? '' : 's'}`}
              accent={stats.attention ? 'var(--attention)' : undefined}
              icon={<IconArrowRight size={14} />}
              onClick={() => actions.navigate('/coach/attention')}
            />
          </div>

          <section className="c-panel">
            <div className="c-panel-head">
              <div>
                <h2>Team readiness overview</h2>
                <div className="sub">Latest NILGOON Readiness Score and status for every connected swimmer</div>
              </div>
              <div className="spacer" />
              <div className="segmented" role="tablist" aria-label="Sort swimmers">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'attention'}
                  className={sort === 'attention' ? 'active' : ''}
                  onClick={() => setSort('attention')}
                >
                  Priority
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'name'}
                  className={sort === 'name' ? 'active' : ''}
                  onClick={() => setSort('name')}
                >
                  Name
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sort === 'score'}
                  className={sort === 'score' ? 'active' : ''}
                  onClick={() => setSort('score')}
                >
                  Score
                </button>
              </div>
            </div>

            <div className="team-grid">
              {sorted.map((s) => {
                const meta = HEALTH_META[s.health];
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="swimmer-card"
                    style={{ ['--sc' as string]: meta.color }}
                    onClick={() => actions.navigate(coachHash('athlete', s.id))}
                  >
                    <div className="swimmer-card-top">
                      <Avatar name={s.name} initials={s.initials} size={38} />
                      <div className="swimmer-card-id">
                        <div className="swimmer-card-name">{s.name}</div>
                        <div className="swimmer-card-meta">
                          {s.groupName}
                          {s.profile.club ? ` · ${s.profile.club}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="swimmer-card-score">
                      {s.latestDate ? (
                        <>
                          <span className="num">{fmtScore(s.readiness)}</span>
                          <span className="of">/100</span>
                          {s.deltaFromBaseline !== null && (
                            <span style={{ marginLeft: 'auto' }}>
                              <span className={`c-delta ${s.deltaFromBaseline > 0.5 ? 'up' : s.deltaFromBaseline < -0.5 ? 'down' : 'flat'}`}>
                                {fmtDelta(s.deltaFromBaseline)} vs baseline
                              </span>
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="of">No check-ins yet</span>
                      )}
                    </div>
                    <div className="swimmer-card-foot">
                      <HealthPill health={s.health} small />
                      <span>
                        {s.latestDate ? relativeDay(s.latestDate) : 'Never'}
                        {s.latestCheck ? ` · ${fmtDateTime(s.latestCheck.createdAt).split(' ').slice(-1)}` : ''}
                      </span>
                      <span className="open">
                        Open <IconArrowRight size={12} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="legend-row" aria-label="Status colours">
              <span>
                <span className="dot" style={{ background: 'var(--good)' }} /> Green — normal range
              </span>
              <span>
                <span className="dot" style={{ background: 'var(--moderate)' }} /> Yellow — worth monitoring
              </span>
              <span>
                <span className="dot" style={{ background: 'var(--attention)' }} /> Red — needs coach attention
              </span>
              <span>
                <span className="dot" style={{ background: 'var(--muted)' }} /> Gray — no check-in today
              </span>
              <span style={{ marginLeft: 'auto' }}>
                Colours are monitoring indicators, not medical diagnoses or a guarantee of training safety.
              </span>
            </div>
          </section>

          <section className="c-panel">
            <div className="c-panel-head">
              <div>
                <h2>Team readiness — last 14 days</h2>
                <div className="sub">
                  Daily mean of submitted Readiness Scores (green band = 65+). Days without submissions stay as gaps;
                  missing swimmers are never counted as zero.
                </div>
              </div>
            </div>
            <Chart
              series={[
                {
                  name: 'Team average readiness',
                  color: 'var(--blue-400)',
                  area: true,
                  points: trend.dates.map((d, i) => ({ date: d, value: trend.readiness[i] })),
                },
              ]}
              height={190}
              yMin={0}
              yMax={100}
              yTicks={[0, 25, 50, 75, 100]}
              band={{ from: 65, to: 100, color: 'var(--good)', label: 'Normal+' }}
              ariaLabel="Team average readiness over the last 14 days"
            />
            <div className="c-chart-note">
              Contributors today:{' '}
              {stats.readinessContributors
                ? `${stats.readinessContributors} of ${stats.total} swimmers have a scored check-in today`
                : 'none yet today'}
              .
            </div>
          </section>
        </>
      )}
    </>
  );
}
