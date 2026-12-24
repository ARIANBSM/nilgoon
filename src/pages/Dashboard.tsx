import { useMemo, useState } from 'react';
import type { NilgoonData, DailyReport, ISODate, TrainingSession } from '../lib/types';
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
  isCheckLocked,
} from '../lib/utils';
import { Card, CardHead, CollapsibleCard, Ring, Segmented, Empty, StatusPill } from '../components/ui';
import { Chart } from '../components/charts';
import { IconPlus, IconArrowRight, IconMoon, IconPulse, IconCheck } from '../components/icons';
import { TrainingReportModal } from '../components/TrainingReportModal';
import type { Route } from '../lib/nav';

export function Dashboard({
  data,
  report,
  onOpenCheck,
  onNavigate,
  onSaveSession,
}: {
  data: NilgoonData;
  report: DailyReport;
  onOpenCheck: (date?: ISODate) => void;
  onNavigate: (r: Route) => void;
  onSaveSession: (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => boolean | void | Promise<boolean | void>;
}) {
  const [range, setRange] = useState<7 | 30 | 90>(7);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const today = todayISO();
  const dates = useMemo(() => dateRange(today, range), [today, range]);
  const series = useMemo(() => readinessSeries(data.checks, data.sessions, data.profile, dates), [data, dates]);

  const entry = report.entry;
  const noData = data.checks.length === 0;

  const scoreOf = (key: string) => report.scores.find((s) => s.key === key)?.value ?? null;
  const recoveryValue = scoreOf('recovery');

  /* Load-risk proxy: acute:chronic strain + how the swimmer feels today.
     Clearly framed as training guidance, never a medical diagnosis. */
  const loadRisk = useMemo(() => {
    if (!entry && report.acuteChronic === null) return null;
    const ac = report.acuteChronic;
    const acPart = ac === null ? 0 : clamp(((ac - 0.9) / 0.8) * 100, 0, 100);
    const fat = entry ? ((entry.fatigue - 1) / 9) * 100 : 0;
    const sore = entry ? ((entry.soreness - 1) / 9) * 100 : 0;
    const readPart = report.readiness.value === null ? 0 : 100 - report.readiness.value;
    return Math.round(clamp(0.4 * acPart + 0.25 * fat + 0.2 * sore + 0.15 * readPart, 0, 100));
  }, [entry, report.acuteChronic, report.readiness.value]);

  const sessionsToday = data.sessions.filter((s) => s.date === today);
  const hasSessionToday = sessionsToday.length > 0;

  const prevDays = useMemo(() => {
    const out: DailyReport[] = [];
    for (const d of dateRange(today, 14).slice(0, -1).reverse()) {
      out.push(buildDailyReport(d, data.checks, data.sessions, data.profile));
    }
    return out.filter((r) => r.entry);
  }, [data, today]);

  const recent = report.entry ? [report, ...prevDays].slice(0, 6) : prevDays.slice(0, 6);

  const trends = [
    { key: 'readiness', title: 'Readiness', value: report.readiness.value, points: series.map((s) => ({ date: s.date, value: s.value })), color: 'var(--cyan-400)' },
    { key: 'sleep', title: 'Sleep', value: scoreOf('sleep'), points: series.map((s) => ({ date: s.date, value: s.sleep })), color: 'var(--violet-400)' },
    { key: 'fatigue', title: 'Fatigue', value: scoreOf('fatigue'), points: series.map((s) => ({ date: s.date, value: s.fatigue })), color: 'var(--amber-400)' },
    { key: 'recovery', title: 'Recovery', value: recoveryValue, points: series.map((s) => ({ date: s.date, value: s.recovery })), color: 'var(--emerald-400)' },
  ];

  const insights = useMemo(() => {
    if (noData) return ['Complete your first Morning Check to unlock readiness, sleep and recovery insights.'];
    const out: string[] = [];
    const last = report.headlines[report.headlines.length - 1];
    if (last) out.push(last);
    if (report.readinessDelta !== null && Math.abs(report.readinessDelta) >= 5)
      out.push(`Readiness is ${report.readinessDelta > 0 ? 'up' : 'down'} ${Math.abs(report.readinessDelta)} points versus your own baseline.`);
    if (entry?.sleepDurationMin && entry.sleepDurationMin < data.profile.sleepNeedHours * 60 - 30)
      out.push(`Sleep was ${fmtDuration(entry.sleepDurationMin)} — about ${Math.round((data.profile.sleepNeedHours * 60 - entry.sleepDurationMin))} min short of your ${data.profile.sleepNeedHours} h target.`);
    if (report.acuteChronic !== null && report.acuteChronic > 1.4)
      out.push('Training load is rising fast (acute:chronic > 1.4) — keep an eye on recovery today.');
    if (!hasSessionToday) out.push('No session logged for today yet — add a Training Report after practice.');
    return out.slice(0, 4);
  }, [noData, report, entry, data.profile.sleepNeedHours, hasSessionToday]);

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
          {!report.entry && (
            <button className="btn btn-primary" onClick={() => onOpenCheck()}>
              <IconPlus size={15} /> Morning Check
            </button>
          )}
        </div>
      </div>

      {/* ---- three headline scores, like an athlete app home ---- */}
      <div className="score-strip">
        <ScoreCard
          label="Readiness"
          value={report.readiness.value}
          status={statusLabel(report.readiness.value)}
          tone={toneFor(report.readiness.value)}
          hint="Composite of sleep, recovery, fatigue, stress and wellness."
        />
        <ScoreCard
          label="Recovery"
          value={recoveryValue}
          status={statusLabel(recoveryValue)}
          tone={toneFor(recoveryValue)}
          hint="Sleep, soreness, fatigue and baseline-relative heart rate."
        />
        <ScoreCard
          label="Load risk"
          value={loadRisk}
          status={loadRisk === null ? '—' : riskLabel(loadRisk)}
          tone={riskTone(loadRisk)}
          hint="Training-load ratio plus today’s fatigue and soreness. Guidance only — not a medical diagnosis."
        />
      </div>
      <div className="score-footnote">
        Load risk combines acute:chronic training load, fatigue and soreness — it is guidance, not a medical diagnosis.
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

      {/* ---- quick actions ---- */}
      <div className="quick-grid">
        <Card className="quick-card">
          <div className="quick-top">
            <span className={`quick-badge ${entry ? 'ok' : 'warn'}`}>
              {entry ? (
                <>
                  <IconCheck size={13} /> Completed today
                </>
              ) : (
                'Pending today'
              )}
            </span>
          </div>
          <h3>Morning Check-In</h3>
          <p>{entry ? 'Today’s check-in is saved and feeding every score.' : 'Takes about 45 seconds. Sleep, mood, fatigue and heart rate.'}</p>
          <button className="btn btn-ghost btn-sm" onClick={() => onOpenCheck()}>
            {entry ? (isCheckLocked(entry) ? 'View check-in' : 'Edit check-in') : 'Start check-in'}
          </button>
        </Card>

        <Card className="quick-card">
          <div className="quick-top">
            <span className={`quick-badge ${hasSessionToday ? 'ok' : 'warn'}`}>
              {hasSessionToday ? (
                <>
                  <IconCheck size={13} /> Logged today
                </>
              ) : (
                'Pending today'
              )}
            </span>
          </div>
          <h3>Training Report</h3>
          <p>
            {hasSessionToday
              ? `${sessionsToday.length} session${sessionsToday.length > 1 ? 's' : ''} logged today — ${sessionsToday.reduce((a, s) => a + s.durationMin, 0)} min.`
              : 'Log today’s workout: type, duration, RPE and distance.'}
          </p>
          <button className="btn btn-primary btn-sm" onClick={() => setTrainingOpen(true)}>
            <IconPlus size={14} /> {hasSessionToday ? 'Log another' : 'Start report'}
          </button>
        </Card>
      </div>

      {/* ---- performance trends ---- */}
      <div className="section-row">
        <div>
          <h2>📈 Performance Trends</h2>
          <div className="section-sub">Every score is baseline-aware and recalculated as you log.</div>
        </div>
        <Segmented
          ariaLabel="Trend range"
          value={range}
          onChange={setRange}
          options={[
            { value: 7, label: '7D' },
            { value: 30, label: '30D' },
            { value: 90, label: '90D' },
          ]}
        />
      </div>

      <div className="trend-stack">
        {trends.map((t) => (
          <TrendCard key={t.key} title={t.title} value={t.value} points={t.points} color={t.color} />
        ))}
      </div>

      {!noData && (
        <div className="intel-card">
          <div className="intel-eyebrow">NILGOON INTELLIGENCE</div>
          <h3>Your daily briefing</h3>
          <ul className="insight-list">
            {insights.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <div className="intel-foot">Computed on this device from your check-ins and sessions. Records sync privately to your account.</div>
        </div>
      )}

      <div className="grid grid-dash" style={{ marginTop: 16 }}>
        <Card>
          <CardHead
            title="Today at a glance"
            sub="Latest morning inputs"
            right={
              report.rhrBaseline ? (
                <span className="muted-chip">RHR baseline {round(report.rhrBaseline.mean, 0)}</span>
              ) : undefined
            }
          />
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
                <span className="v">{entry.rhr ? `${entry.rhr} bpm` : '—'}</span>
              </div>
              <div className="kv">
                <span className="k">HRV (rMSSD)</span>
                <span className="v">{entry.hrv ? `${entry.hrv} ms` : 'Not provided'}</span>
              </div>
              <div className="kv">
                <span className="k">Training load today</span>
                <span className="v">{report.trainingLoadToday} AU</span>
              </div>
              <div className="kv">
                <span className="k">7-day load</span>
                <span className="v">{report.trainingLoad7d} AU</span>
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

        <CollapsibleCard
          title="Daily performance history"
          sub={`${recent.length} most recent entries`}
          right={
            <button className="btn btn-subtle btn-sm" onClick={() => onNavigate('history')}>
              All entries
            </button>
          }
        >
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
        </CollapsibleCard>
      </div>

      <TrainingReportModal
        open={trainingOpen}
        onClose={() => setTrainingOpen(false)}
        onSave={(draft, id) => {
          onSaveSession(draft, id);
          setTrainingOpen(false);
        }}
      />
    </>
  );
}

function ScoreCard({
  label,
  value,
  status,
  tone,
  hint,
}: {
  label: string;
  value: number | null;
  status: string;
  tone: string;
  hint: string;
}) {
  return (
    <div className="score-card" title={hint}>
      <div className="score-card-top">
        <span>{label}</span>
        <span className="info-dot" aria-hidden="true">
          i
        </span>
      </div>
      <div className="score-value" style={{ color: tone }}>
        {value ?? '—'}
      </div>
      <div className="score-status" style={{ color: tone }}>
        {status}
      </div>
      <div className="score-hint">{hint}</div>
    </div>
  );
}

function TrendCard({
  title,
  value,
  points,
  color,
}: {
  title: string;
  value: number | null;
  points: { date: ISODate; value: number | null }[];
  color: string;
}) {
  return (
    <article className="trend-card">
      <header className="trend-head">
        <div>
          <div className="trend-title">{title}</div>
          <div className="trend-value-row">
            <span className="trend-value" style={{ color: value === null ? 'var(--text-muted)' : 'var(--text)' }}>
              {value === null ? '—' : round(value, 0)}
            </span>
            <span className="trend-status" style={{ color }}>
              {statusLabel(value)}
            </span>
          </div>
        </div>
        <span className="trend-range">Today’s score</span>
      </header>
      <Chart
        series={[{ name: title, color, area: true, points }]}
        height={158}
        statusForValue={(v) => statusLabel(v)}
        ariaLabel={`${title} trend, last ${points.length} days`}
      />
    </article>
  );
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function toneFor(v: number | null) {
  if (v === null) return 'var(--text-muted)';
  if (v >= 80) return 'var(--good)';
  if (v >= 65) return 'var(--cyan-400)';
  if (v >= 45) return 'var(--moderate)';
  return 'var(--attention)';
}

function riskLabel(v: number) {
  if (v < 20) return 'Very low';
  if (v < 35) return 'Low';
  if (v < 55) return 'Moderate';
  if (v < 75) return 'Elevated';
  return 'High';
}

function riskTone(v: number | null) {
  if (v === null) return 'var(--text-muted)';
  if (v < 20) return 'var(--good)';
  if (v < 35) return 'var(--cyan-400)';
  if (v < 55) return 'var(--moderate)';
  return 'var(--attention)';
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
