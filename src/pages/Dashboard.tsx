import { useMemo, useState } from 'react';
import type { NilgoonData, DailyReport, ISODate } from '../lib/types';
import { readinessSeries, buildDailyReport } from '../lib/scoring';
import {
  dateRange,
  todayISO,
  relativeDay,
  fmtDuration,
  round,
  statusLabel,
  STATUS_COLOR,
  fmtShort,
  fmtClock,
} from '../lib/utils';
import { Card, CardHead, ScoreTile, Ring, Segmented, Empty, Bar, StatusPill } from '../components/ui';
import { Chart, BarChart, Sparkline } from '../components/charts';
import { IconPlus, IconArrowRight, IconMoon, IconPulse } from '../components/icons';
import type { Route } from '../lib/nav';

export function Dashboard({
  data,
  report,
  onOpenCheck,
  onNavigate,
}: {
  data: NilgoonData;
  report: DailyReport;
  onOpenCheck: (date?: ISODate) => void;
  onNavigate: (r: Route) => void;
}) {
  const [range, setRange] = useState<7 | 30 | 90>(7);
  const today = todayISO();
  const dates = useMemo(() => dateRange(today, range), [today, range]);
  const series = useMemo(() => readinessSeries(data.checks, data.sessions, data.profile, dates), [data, dates]);

  const last7 = useMemo(() => {
    const d = dateRange(today, 7);
    return readinessSeries(data.checks, data.sessions, data.profile, d);
  }, [data, today]);

  const avgReadiness = useMemo(() => {
    const vals = last7.map((p) => p.value).filter((v): v is number => v !== null);
    return vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 0) : null;
  }, [last7]);

  const avgSleep = useMemo(() => {
    const vals = last7.map((p) => p.sleepHours).filter((v): v is number => v !== null);
    return vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 1) : null;
  }, [last7]);

  const entry = report.entry;

  const prevDays = useMemo(() => {
    const out: DailyReport[] = [];
    for (const d of dateRange(today, 14).slice(0, -1).reverse()) {
      out.push(buildDailyReport(d, data.checks, data.sessions, data.profile));
    }
    return out.filter((r) => r.entry);
  }, [data, today]);

  const recent = report.entry ? [report, ...prevDays].slice(0, 6) : prevDays.slice(0, 6);
  const noData = data.checks.length === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Good {greeting()}, {data.profile.fullName ? data.profile.fullName.split(' ')[0] : 'swimmer'}
          </h1>
          <p>
            {noData
              ? 'Complete your first Morning Check to generate readiness, sleep and recovery scores.'
              : report.readiness.value === null
                ? 'No Morning Check recorded for today yet — add one to update your readiness.'
                : report.headlines[report.headlines.length - 1]}
          </p>
        </div>
        <div className="page-head-actions">
          <button className="btn btn-ghost" onClick={() => onNavigate('performance')}>
            Performance <IconArrowRight size={15} />
          </button>
          <button className="btn btn-primary" onClick={() => onOpenCheck()}>
            <IconPlus size={15} /> {report.entry ? 'Edit today' : 'Morning Check'}
          </button>
        </div>
      </div>

      <div className="hero" style={{ marginBottom: 16 }}>
        <Ring
          value={report.readiness.value}
          size={148}
          color="#fff"
          label={report.readiness.value === null ? 'no data' : 'of 100'}
        />
        <div className="hero-body">
          <div className="hero-eyebrow">Today’s readiness</div>
          <div className="hero-title">
            {report.readiness.value === null ? 'Awaiting today’s Morning Check' : verdict(report.readiness.value)}
          </div>
          <div className="hero-sub">
            {report.readiness.value === null
              ? 'Six short inputs give you a baseline-aware readiness score, updated every morning.'
              : `Composite of sleep, recovery, fatigue, stress and wellness${
                  report.loadModifier < 1 ? ', adjusted for yesterday’s training load' : ''
                }.`}
          </div>
          <div className="hero-chips">
            <span className="hero-chip">
              <span className="dot" style={{ background: STATUS_COLOR[report.status] }} />
              {statusLabel(report.readiness.value)}
            </span>
            {entry && (
              <span className="hero-chip">
                <IconMoon size={13} /> {fmtDuration(entry.sleepDurationMin)} sleep
              </span>
            )}
            {entry?.rhr && (
              <span className="hero-chip">
                <IconPulse size={13} /> {entry.rhr} bpm
              </span>
            )}
            {report.readinessDelta !== null && (
              <span className="hero-chip">
                Readiness {report.readinessDelta >= 0 ? '+' : ''}
                {report.readinessDelta} vs baseline
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-5" style={{ marginBottom: 16 }}>
        {report.scores.map((s) => (
          <ScoreTile
            key={s.key}
            label={s.label}
            value={s.value}
            hint={
              s.value === null
                ? 'Insufficient data'
                : s.key === 'fatigue'
                  ? `${entry?.fatigue ?? '—'}/10 perceived`
                  : s.key === 'stress'
                    ? `${entry?.stress ?? '—'}/10 perceived`
                    : s.key === 'recovery'
                      ? report.loadRatio && report.loadRatio > 1.3
                        ? 'Residual load'
                        : statusLabel(s.value)
                      : statusLabel(s.value)
            }
          />
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '26px 0 14px', flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 16 }}>Trends</h2>
        <div style={{ marginLeft: 'auto' }}>
          <Segmented
            ariaLabel="Time range"
            value={range}
            onChange={setRange}
            options={[
              { value: 7, label: '7 days' },
              { value: 30, label: '30 days' },
              { value: 90, label: '90 days' },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-dash" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead
            title="Readiness trend"
            sub={`${range}-day readiness`}
            right={
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 10, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                  7-day avg
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 16, lineHeight: 1.15 }}>
                  {avgReadiness ?? '—'}
                </div>
              </div>
            }
          />
          <Chart
            series={[
              {
                name: 'Readiness',
                color: 'var(--blue-500)',
                area: true,
                points: series.map((s) => ({ date: s.date, value: s.value })),
              },
            ]}
            yMin={0}
            yMax={100}
            yTicks={[0, 25, 50, 75, 100]}
            band={{ from: 65, to: 100 }}
          />
          <div className="legend" style={{ marginTop: 10 }}>
            <span>
              <span className="dot" style={{ background: 'var(--good)', opacity: 0.35 }} /> Ready zone (≥65)
            </span>
            <span>
              {countEntries(series)} of {range} days recorded
            </span>
          </div>
        </Card>

        <Card>
          <CardHead title="Today at a glance" sub="Latest morning inputs" />
          {entry ? (
            <>
              <div className="kv">
                <span className="k">Sleep window</span>
                <span className="v">
                  {fmtClock(entry.sleepTime)} → {fmtClock(entry.wakeTime)}
                </span>
              </div>
              <div className="kv">
                <span className="k">Total sleep</span>
                <span className="v">{fmtDuration(entry.sleepDurationMin)}</span>
              </div>
              <div className="kv">
                <span className="k">Resting HR</span>
                <span className="v">
                  {entry.rhr ? `${entry.rhr} bpm` : '—'}
                  {report.rhrBaseline && entry.rhr && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: 6 }}>
                      baseline {round(report.rhrBaseline.mean, 0)}
                    </span>
                  )}
                </span>
              </div>
              <div className="kv">
                <span className="k">HRV (rMSSD)</span>
                <span className="v">
                  {entry.hrv ? `${entry.hrv} ms` : 'Not provided'}
                  {report.hrvBaseline && entry.hrv && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: 6 }}>
                      baseline {round(report.hrvBaseline.mean, 0)}
                    </span>
                  )}
                </span>
              </div>
              <div className="kv">
                <span className="k">Training load today</span>
                <span className="v">{report.trainingLoadToday} AU</span>
              </div>
              <div className="kv">
                <span className="k">7-day load</span>
                <span className="v">{report.trainingLoad7d} AU</span>
              </div>
              <div className="explain" style={{ marginTop: 14 }}>
                <span>{report.headlines[0]}</span>
              </div>
            </>
          ) : (
            <Empty
              title="No check yet today"
              body="Your morning check takes under a minute and drives every score on this dashboard."
              action={
                <button className="btn btn-primary btn-sm" onClick={() => onOpenCheck()}>
                  <IconPlus size={14} /> Start Morning Check
                </button>
              }
            />
          )}
        </Card>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead
            title="Sleep duration"
            sub={avgSleep ? `7-day average ${avgSleep} h` : 'Hours per night'}
            right={<Sparkline values={series.map((s) => s.sleepHours)} />}
          />
          <BarChart
            points={series.map((s) => ({ date: s.date, value: s.sleepHours }))}
            unit=" h"
            color="var(--blue-400)"
            yMaxOverride={12}
          />
        </Card>

        <Card>
          <CardHead title="Sleep quality" sub="Self-rated 1–5" right={<Sparkline values={series.map((s) => s.sleepQuality)} />} />
          <Chart
            series={[
              {
                name: 'Quality',
                color: 'var(--blue-400)',
                area: true,
                points: series.map((s) => ({ date: s.date, value: s.sleepQuality })),
              },
            ]}
            yMin={1}
            yMax={5}
            yTicks={[1, 2, 3, 4, 5]}
          />
        </Card>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead
            title="Resting heart rate"
            sub={
              report.rhrBaseline
                ? `Personal baseline ${round(report.rhrBaseline.mean, 0)} bpm (±${round(report.rhrBaseline.sd, 1)})`
                : 'Baseline builds after 5 entries'
            }
            right={<Sparkline values={series.map((s) => s.rhr)} color="var(--attention)" />}
          />
          <Chart
            series={[
              { name: 'RHR', color: 'var(--attention)', points: series.map((s) => ({ date: s.date, value: s.rhr })) },
            ]}
            unit=" bpm"
            baseline={report.rhrBaseline?.mean ?? null}
          />
        </Card>

        <Card>
          <CardHead
            title="Fatigue & stress"
            sub="0–100, higher is better"
            right={
              <div className="legend">
                <span>
                  <span className="dot" style={{ background: 'var(--moderate)' }} /> Fatigue
                </span>
                <span>
                  <span className="dot" style={{ background: 'var(--blue-300)' }} /> Stress
                </span>
              </div>
            }
          />
          <Chart
            series={[
              { name: 'Fatigue', color: 'var(--moderate)', points: series.map((s) => ({ date: s.date, value: s.fatigue })) },
              { name: 'Stress', color: 'var(--blue-300)', points: series.map((s) => ({ date: s.date, value: s.stress })) },
            ]}
            yMin={0}
            yMax={100}
            yTicks={[0, 25, 50, 75, 100]}
          />
        </Card>
      </div>

      <div className="grid grid-dash">
        <Card>
          <CardHead
            title="Daily performance history"
            sub="Most recent entries"
            right={
              <button className="btn btn-subtle btn-sm" onClick={() => onNavigate('history')}>
                All entries
              </button>
            }
          />
          {recent.length === 0 ? (
            <Empty title="Nothing recorded yet" body="Entries appear here as you complete morning checks." />
          ) : (
            <div className="list">
              {recent.map((d) => (
                <button
                  key={d.date}
                  className="list-row"
                  style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer' }}
                  onClick={() => onOpenCheck(d.date)}
                >
                  <div className="row-date">
                    <div className="d1">{relativeDay(d.date)}</div>
                    <div className="d2">{fmtShort(d.date)}</div>
                  </div>
                  <div className="row-metrics">
                    <div className="row-metric">
                      <div className="k">Readiness</div>
                      <div className="v" style={{ color: STATUS_COLOR[d.status] }}>
                        {d.readiness.value ?? '—'}
                      </div>
                    </div>
                    <div className="row-metric">
                      <div className="k">Sleep</div>
                      <div className="v">{fmtDuration(d.entry?.sleepDurationMin ?? null)}</div>
                    </div>
                    <div className="row-metric">
                      <div className="k">RHR</div>
                      <div className="v">{d.entry?.rhr ?? '—'}</div>
                    </div>
                  </div>
                  <StatusPill score={d.readiness.value} />
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHead
            title="Recovery trend"
            sub={`${range}-day recovery score`}
            right={
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 16 }}>
                {report.scores.find((s) => s.key === 'recovery')?.value ?? '—'}
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}> today</span>
              </span>
            }
          />
          <Chart
            series={[
              {
                name: 'Recovery',
                color: 'var(--good)',
                area: true,
                points: series.map((s) => ({ date: s.date, value: s.recovery })),
              },
            ]}
            yMin={0}
            yMax={100}
            yTicks={[0, 25, 50, 75, 100]}
          />
          <div className="explain" style={{ marginTop: 14 }}>
            <span>
              Recovery blends sleep, fatigue, soreness and baseline-relative RHR/HRV. A hard previous training day reduces
              it automatically.
            </span>
          </div>
        </Card>
      </div>
    </>
  );
}

function countEntries(series: { value: number | null }[]) {
  return series.filter((s) => s.value !== null).length;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

function verdict(v: number) {
  if (v >= 80) return 'Primed — go for a full session';
  if (v >= 65) return 'Ready for planned training';
  if (v >= 45) return 'Train, but reduce intensity';
  return 'Recovery should come first today';
}

export { Bar };
