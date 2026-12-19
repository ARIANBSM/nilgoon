import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary } from '../../lib/coachInsights';
import {
  HEALTH_META,
  ageFromBirthYear,
  athleteDaySeries,
  fmtDelta,
  fmtScore,
  type DayPoint,
} from '../../lib/coachInsights';
import { buildDailyReport } from '../../lib/scoring';
import type { DailyReport, ISODate, MetricScore, MorningCheck } from '../../lib/types';
import {
  daysBetween,
  fmtClock,
  fmtDuration,
  fmtLong,
  fmtShort,
  relativeDay,
  round,
  statusFor,
  statusLabel,
  todayISO,
} from '../../lib/utils';
import { Chart } from '../../components/charts';
import { Avatar, Delta, HealthPill, Modal, RangePicker, defaultRange, resolveRange, type RangeSel } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import {
  CHECK_METRIC_LABELS,
  buildSwimmerChecksCsv,
  downloadCsv,
  esc,
  exportFilename,
  printHtml,
  printableMeta,
  type CheckMetricKey,
  type ExportMeta,
} from '../../lib/coachReports';
import { IconDownload, IconPlus, IconTrash } from '../../components/icons';
import { CoachGymPanel } from '../../components/coach/GymCoachPanel';

function ringColor(score: number | null): string {
  const key = statusFor(score);
  return key === 'good' ? 'var(--good)' : key === 'normal' ? 'var(--normal)' : key === 'moderate' ? 'var(--moderate)' : key === 'attention' ? 'var(--attention)' : 'var(--muted)';
}

function RingGauge({ score, size = 148 }: { score: number | null; size?: number }) {
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score));
  return (
    <div className="ring-box" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-2)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={ringColor(score)}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          style={{ transition: 'stroke-dasharray 0.8s cubic-bezier(0.22,0.8,0.3,1)' }}
        />
      </svg>
      <div className="ring-value">
        <div className="num">{fmtScore(score)}</div>
        <div className="of">of 100</div>
      </div>
    </div>
  );
}

function V({ v, missing }: { v: string | number | null | undefined; missing?: boolean }) {
  return <span className={`v${missing ? ' missing' : ''}`}>{v === null || v === undefined ? 'Not recorded' : v}</span>;
}

function ScoreBreakdown({ report }: { report: DailyReport }) {
  const [open, setOpen] = useState<string | null>(null);
  const items: MetricScore[] = [report.readiness, ...report.scores];
  return (
    <div className="score-breakdown">
      {items.map((m) => {
        const isOpen = open === m.key;
        return (
          <div className="sb-row" key={m.key}>
            <button type="button" className="sb-head" onClick={() => setOpen(isOpen ? null : m.key)} aria-expanded={isOpen}>
              <span className="nm">{m.key === 'readiness' ? 'Overall readiness' : m.label}</span>
              <span className="bar-wrap">
                <div className="bar" style={{ height: 6 }}>
                  <span style={{ width: `${m.value ?? 0}%`, background: ringColor(m.value) }} />
                </div>
              </span>
              <span className="sc">{m.value === null ? '—' : round(m.value, 0)}</span>
              <span className="chev">{isOpen ? '▾' : '▸'}</span>
            </button>
            {isOpen && (
              <div className="sb-body">
                {m.components.length === 0 ? (
                  <div className="sb-comp">
                    <span className="cs">{m.formula}</span>
                  </div>
                ) : (
                  m.components.map((comp, i) => (
                    <div className="sb-comp" key={`${comp.label}-${i}`}>
                      <span className="cl">{comp.label}</span>
                      <span className="cs">
                        {comp.source} · weight {Math.round(comp.weight * 100)}%
                      </span>
                      <span className="cv">{comp.score === null ? 'excluded' : round(comp.score, 1)}</span>
                    </div>
                  ))
                )}
                <div className="sb-formula">{m.formula}</div>
                {m.note && (
                  <div className="c-chart-note" style={{ paddingBottom: 4 }}>
                    {m.note}
                  </div>
                )}
                {m.confidence !== 'full' && (
                  <div className="c-chart-note" style={{ paddingBottom: 4 }}>
                    Confidence: {m.confidence === 'partial' ? 'partial (some inputs unavailable)' : 'insufficient data'}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CheckFields({ check, report }: { check: MorningCheck; report?: DailyReport | null }) {
  return (
    <div className="kv-grid">
      <div className="kv-row">
        <span className="k">Sleep start</span>
        <V v={fmtClock(check.sleepTime)} />
      </div>
      <div className="kv-row">
        <span className="k">Wake time</span>
        <V v={fmtClock(check.wakeTime)} />
      </div>
      <div className="kv-row">
        <span className="k">Sleep duration</span>
        <V v={`${fmtDuration(check.sleepDurationMin)} (${(check.sleepDurationMin / 60).toFixed(1)} h)`} />
      </div>
      <div className="kv-row">
        <span className="k">Sleep quality</span>
        <V v={`${check.sleepQuality} / 5`} />
      </div>
      <div className="kv-row">
        <span className="k">Sleep disturbance</span>
        <V v={`${check.sleepDisturbance} / 5`} />
      </div>
      <div className="kv-row">
        <span className="k">Resting HR</span>
        {check.rhr === null ? <V v={null} missing /> : <V v={`${check.rhr} bpm`} />}
      </div>
      <div className="kv-row">
        <span className="k">HRV (rMSSD)</span>
        {check.hrv === null ? <V v={null} missing /> : <V v={`${check.hrv} ms`} />}
      </div>
      <div className="kv-row">
        <span className="k">Fatigue</span>
        <V v={`${check.fatigue} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">Stress</span>
        <V v={`${check.stress} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">Soreness</span>
        <V v={`${check.soreness} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">Mood</span>
        <V v={`${check.mood} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">Motivation</span>
        <V v={`${check.motivation} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">General wellness</span>
        <V v={`${check.wellness} / 10`} />
      </div>
      <div className="kv-row">
        <span className="k">Submitted</span>
        <V v={relativeDay(check.date) === check.date ? check.date : `${check.date} · ${check.createdAt.slice(11, 16)} UTC`} />
      </div>
      {report && (
        <>
          <div className="kv-row">
            <span className="k">Readiness score</span>
            <V v={report.readiness.value === null ? 'Insufficient data' : `${round(report.readiness.value, 1)} / 100`} />
          </div>
          <div className="kv-row">
            <span className="k">Readiness status</span>
            <V v={statusLabel(report.readiness.value)} />
          </div>
        </>
      )}
      <div className="kv-row" style={{ gridColumn: '1 / -1' }}>
        <span className="k">Athlete’s note</span>
        <V v={check.notes && check.notes.trim() ? check.notes : null} missing={!check.notes || !check.notes.trim()} />
      </div>
    </div>
  );
}

export function SwimmerDetail({
  athleteId,
  summaries,
  data,
  actions,
}: {
  athleteId: string;
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  const athlete = summaries.find((s) => s.id === athleteId) ?? null;
  const today = todayISO();
  const [range, setRange] = useState<RangeSel>(() => defaultRange(30));
  const [dayOpen, setDayOpen] = useState<ISODate | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [metrics, setMetrics] = useState<CheckMetricKey[]>([
    'readiness',
    'sleepHours',
    'sleepQuality',
    'fatigue',
    'stress',
    'soreness',
    'rhr',
    'hrv',
    'notes',
  ]);
  const [noteModal, setNoteModal] = useState<{ id?: string; title: string; body: string } | null>(null);
  const [histSort, setHistSort] = useState<'desc' | 'asc' | 'score'>('desc');

  const resolved = resolveRange(range);

  const series: DayPoint[] = useMemo(() => {
    if (!athlete) return [];
    return athleteDaySeries(athlete.checks, athlete.sessions, athlete.profile, resolved.dates);
  }, [athlete, resolved.dates]);

  const rangeChecks = useMemo(() => {
    if (!athlete) return [];
    return athlete.checks
      .filter((c) => c.date >= resolved.from && c.date <= resolved.to && c.date <= today)
      .sort((a, b) => (histSort === 'asc' ? (a.date < b.date ? -1 : 1) : histSort === 'desc' ? (a.date < b.date ? 1 : -1) : 0));
  }, [athlete, resolved.from, resolved.to, histSort, today]);

  const readinessByDate = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const p of series) if (p.hasCheck) map[p.date] = p.readiness;
    return map;
  }, [series]);

  const athleteNotes = useMemo(
    () => data.notes.filter((n) => n.athlete_id === athleteId),
    [data.notes, athleteId],
  );

  if (!athlete) {
    return (
      <div className="c-empty">
        <h3>Swimmer not found</h3>
        <p>This swimmer is not connected to your account (or access was revoked).</p>
        <button className="btn btn-primary" type="button" onClick={() => actions.navigate(coachHash('swimmers'))}>
          Back to my swimmers
        </button>
      </div>
    );
  }

  const latest = athlete.latestCheck;
  const report = athlete.report;
  const age = ageFromBirthYear(athlete.profile.birthYear, today);
  const meta: ExportMeta = {
    title: `${athlete.name} — Morning Check-ins`,
    period: resolved.label,
    coverage: `${rangeChecks.length} check-in${rangeChecks.length === 1 ? '' : 's'} in range · ${athlete.checks.length} total records on file`,
    generatedFor: 'coach',
  };

  const scoreVals = series.filter((p) => p.readiness !== null).map((p) => p.readiness as number);
  const periodAvg = scoreVals.length ? round(scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length, 1) : null;

  const dayCheck = dayOpen ? athlete.checks.find((c) => c.date === dayOpen) ?? null : null;
  const dayReport = dayOpen ? buildDailyReport(dayOpen, athlete.checks, athlete.sessions, athlete.profile) : null;

  const doCsv = () => {
    const content = buildSwimmerChecksCsv({
      swimmer: athlete.name,
      meta: { ...meta, coverage: `${rangeChecks.length} check-ins in range · ${athlete.checks.length} total on file` },
      checks: rangeChecks,
      readinessByDate,
      metrics,
    });
    downloadCsv(exportFilename('swimmer', athlete.name.replace(/\s+/g, '-').toLowerCase()), content);
    setExportOpen(false);
    actions.toast(`Exported ${rangeChecks.length} check-ins to CSV`);
  };

  const doPrint = () => {
    const statusColor = athlete.health === 'good' ? 'good' : athlete.health === 'watch' ? 'watch' : athlete.health === 'attention' ? 'attention' : 'none';
    const latestRows = latest
      ? [
          ['Sleep start / wake', `${fmtClock(latest.sleepTime)} → ${fmtClock(latest.wakeTime)}`],
          ['Sleep duration', `${fmtDuration(latest.sleepDurationMin)} (${(latest.sleepDurationMin / 60).toFixed(1)} h)`],
          ['Sleep quality', `${latest.sleepQuality}/5`],
          ['Sleep disturbance', `${latest.sleepDisturbance}/5`],
          ['Resting HR', latest.rhr === null ? 'Not recorded' : `${latest.rhr} bpm`],
          ['HRV (rMSSD)', latest.hrv === null ? 'Not recorded' : `${latest.hrv} ms`],
          ['Fatigue', `${latest.fatigue}/10`],
          ['Stress', `${latest.stress}/10`],
          ['Soreness', `${latest.soreness}/10`],
          ['Mood', `${latest.mood}/10`],
          ['Motivation', `${latest.motivation}/10`],
          ['General wellness', `${latest.wellness}/10`],
          ['Athlete note', latest.notes?.trim() ? latest.notes : '—'],
        ]
      : [];
    const body = `
      <h1>${esc(athlete.name)} — swimmer report</h1>
      ${printableMeta(meta)}
      <div class="cards">
        <div class="kpi"><div class="k">Latest readiness</div><div class="v">${fmtScore(athlete.readiness)}${athlete.readiness !== null ? '/100' : ''}</div></div>
        <div class="kpi"><div class="k">Status</div><div class="v"><span class="pill ${statusColor}">${esc(HEALTH_META[athlete.health].label)}</span></div></div>
        <div class="kpi"><div class="k">Personal baseline</div><div class="v">${athlete.baselineMean === null ? '—' : `${round(athlete.baselineMean, 0)}/100`}</div></div>
        <div class="kpi"><div class="k">vs baseline</div><div class="v">${fmtDelta(athlete.deltaFromBaseline)}</div></div>
        <div class="kpi"><div class="k">Period average</div><div class="v">${periodAvg === null ? '—' : `${periodAvg}/100`}</div></div>
        <div class="kpi"><div class="k">Check-ins in period</div><div class="v">${rangeChecks.length}</div></div>
      </div>
      <div class="meta"><b>Profile:</b> ${esc(athlete.profile.stroke)} · ${esc(athlete.profile.level)}${age ? ` · age ${age}` : ''}${athlete.profile.club ? ` · ${esc(athlete.profile.club)}` : ''} · group: ${esc(athlete.groupName)} · sleep need ${athlete.profile.sleepNeedHours} h${athlete.profile.weeklyHours ? ` · ${athlete.profile.weeklyHours} h training/week` : ''}</div>
      ${
        latest
          ? `<h2>Latest Morning Check-in — ${esc(fmtLong(latest.date))}</h2>
             <table><tbody>${latestRows.map(([k, v]) => `<tr><td style="width:34%"><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`
          : ''
      }
      ${
        report
          ? `<h2>Latest score breakdown (${esc(fmtLong(athlete.latestDate ?? today))})</h2>
             <table><thead><tr><th>Score</th><th>Value</th><th>Formula</th></tr></thead><tbody>
             ${[report.readiness, ...report.scores]
               .map((m) => `<tr><td><b>${esc(m.key === 'readiness' ? 'Overall readiness' : m.label)}</b></td><td>${m.value === null ? 'insufficient' : `${round(m.value, 1)}/100`}</td><td style="font-size:9.5px">${esc(m.formula)}</td></tr>`)
               .join('')}
             </tbody></table>`
          : ''
      }
      ${
        athlete.alerts.length
          ? `<h2>Open monitoring alerts</h2><table><thead><tr><th>Metric</th><th>Previous</th><th>Latest</th><th>Detected</th></tr></thead><tbody>
             ${athlete.alerts.map((a) => `<tr><td><b>${esc(a.title)}</b> <span class="pill ${a.severity === 'attention' ? 'attention' : 'watch'}">${a.severity}</span></td><td>${esc(a.previousLabel)}: ${esc(a.previousValue)}</td><td>${esc(a.latestLabel)}: ${esc(a.latestValue)}</td><td>${esc(a.detectedOn)}</td></tr>`).join('')}
             </tbody></table>`
          : ''
      }
      <h2>Check-in history — ${esc(resolved.label)}</h2>
      <table><thead><tr><th>Date</th><th>Readiness</th><th>Sleep h</th><th>Quality</th><th>Fatigue</th><th>Stress</th><th>Soreness</th><th>RHR</th><th>HRV</th></tr></thead><tbody>
        ${[...rangeChecks]
          .sort((a, b) => (a.date < b.date ? 1 : -1))
          .map((c) => {
            const p = series.find((x) => x.date === c.date);
            return `<tr><td>${esc(c.date)}</td><td>${p?.readiness === null || p?.readiness === undefined ? '—' : round(p.readiness, 1)}</td><td>${(c.sleepDurationMin / 60).toFixed(1)}</td><td>${c.sleepQuality}/5</td><td>${c.fatigue}/10</td><td>${c.stress}/10</td><td>${c.soreness}/10</td><td>${c.rhr === null ? '—' : `${c.rhr}`}</td><td>${c.hrv === null ? '—' : `${c.hrv}`}</td></tr>`;
          })
          .join('')}
      </tbody></table>
      ${
        athleteNotes.length
          ? `<h2>Coach notes (private)</h2>${athleteNotes.map((n) => `<p style="margin:6px 0"><b>${esc(n.title)}</b> — <span style="color:#5d6d88">${esc(new Date(n.updated_at).toLocaleDateString())}</span><br/>${esc(n.body)}</p>`).join('')}`
          : ''
      }
    `;
    printHtml(`${athlete.name} — NILGOON report`, body);
  };

  const sortedHistory = [...rangeChecks].sort((a, b) => {
    if (histSort === 'score') {
      const av = readinessByDate[a.date] ?? -1;
      const bv = readinessByDate[b.date] ?? -1;
      return bv - av;
    }
    return histSort === 'asc' ? (a.date < b.date ? -1 : 1) : a.date < b.date ? 1 : -1;
  });

  const rhrHasData = series.some((p) => p.rhr !== null);
  const hasAnyCheckInRange = rangeChecks.length > 0;

  return (
    <>
      <div className="c-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(coachHash('swimmers'))}>
            ← Swimmers
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Connected {athlete.connectedAt ? fmtLong(athlete.connectedAt.slice(0, 10)) : '—'}</span>
        </div>
      </div>

      <section className="c-panel">
        <div className="profile-head">
          <Avatar name={athlete.name} initials={athlete.initials} size={58} />
          <div className="profile-head-id">
            <h1>{athlete.name}</h1>
            <div className="meta">
              <span>{athlete.profile.stroke}</span>
              <span>·</span>
              <span>{athlete.profile.level}</span>
              {age !== null && (
                <>
                  <span>·</span>
                  <span>Age {age}</span>
                </>
              )}
              {athlete.profile.club && (
                <>
                  <span>·</span>
                  <span>{athlete.profile.club}</span>
                </>
              )}
              <span>·</span>
              <span>Group: {athlete.groupName}</span>
              {athlete.profile.weeklyHours ? (
                <>
                  <span>·</span>
                  <span>{athlete.profile.weeklyHours} h/week training</span>
                </>
              ) : null}
              <span>·</span>
              <span>Sleep need {athlete.profile.sleepNeedHours} h</span>
            </div>
          </div>
          <div className="profile-head-right">
            <HealthPill health={athlete.health} label={athlete.statusLabel || HEALTH_META[athlete.health].label} />
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setExportOpen(true)}>
              <IconDownload size={14} /> Export
            </button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={doPrint}>
              Print report
            </button>
            <button
              className="btn btn-danger btn-sm"
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    `Revoke access for ${athlete.name}? They will be removed from your dashboard and you will no longer be able to read their check-ins.`,
                  )
                )
                  actions.revokeConnection(athlete.connectionId);
              }}
            >
              Revoke access
            </button>
          </div>
        </div>
        <div className="c-notice" style={{ marginTop: 12 }}>
          <span>
            Account: {athlete.profile.fullName || athlete.name} · Connection status: <b>Active</b> (swimmer-approved
            sharing, read-only). Coach notes are private to you.
          </span>
        </div>
      </section>

      <div className="profile-grid">
        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>Current readiness</h2>
              <div className="sub">
                {latest
                  ? `Latest Morning Check-in · ${fmtLong(latest.date)} · submitted ${latest.createdAt.slice(0, 10)} ${latest.createdAt.slice(11, 16)} UTC`
                  : 'No Morning Check-in recorded yet'}
              </div>
            </div>
          </div>
          <div className="readiness-hero">
            <RingGauge score={athlete.readiness} size={148} />
            <div className="readiness-hero-info">
              <div className="big-line">
                {latest ? (
                  <>
                    <HealthPill health={athlete.health} label={athlete.statusLabel || HEALTH_META[athlete.health].label} />
                    {athlete.readinessConfidence === 'partial' && <span className="pill none">Partial inputs</span>}
                    {athlete.readinessConfidence === 'insufficient' && <span className="pill none">Insufficient data</span>}
                  </>
                ) : (
                  <span className="pill none">No data</span>
                )}
              </div>
              <div className="big-line">
                Personal baseline (28-day):{' '}
                <b style={{ color: 'var(--text)' }}>
                  {athlete.baselineMean === null ? 'not enough history yet' : `${round(athlete.baselineMean, 1)}/100 (n=${athlete.baselineN})`}
                </b>
              </div>
              <div className="big-line">
                Difference vs own baseline: <Delta value={athlete.deltaFromBaseline} /> · last check-in:{' '}
                <b style={{ color: 'var(--text)' }}>{latest ? relativeDay(latest.date) : 'never'}</b>
              </div>
            </div>
          </div>
          {report && (
            <div className="metric-bars">
              {[report.readiness, ...report.scores].map((m) => (
                <div className="metric-bar-row" key={m.key}>
                  <span className="lbl">{m.key === 'readiness' ? 'Readiness' : m.label}</span>
                  <div className="bar">
                    <span style={{ width: `${m.value ?? 0}%`, background: ringColor(m.value) }} />
                  </div>
                  <span className="val">{m.value === null ? '—' : round(m.value, 0)}</span>
                </div>
              ))}
            </div>
          )}
          {report && report.headlines.length > 0 && (
            <div className="c-chart-note" style={{ marginTop: 10 }}>
              {report.headlines[report.headlines.length - 1]}
            </div>
          )}
        </section>

        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>Latest Morning Check-in — submitted values</h2>
              <div className="sub">
                {latest ? `${fmtLong(latest.date)} · original athlete entries, no rounding or imputation` : 'No submission yet'}
              </div>
            </div>
          </div>
          {latest ? (
            <CheckFields check={latest} report={null} />
          ) : (
            <div className="c-empty" style={{ padding: 24 }}>
              This swimmer has not submitted a Morning Check-in yet.
            </div>
          )}
        </section>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Score breakdown — latest check-in</h2>
            <div className="sub">
              The live NILGOON scoring engine, unchanged. Tap a score to see its components and formula.
            </div>
          </div>
        </div>
        {report ? (
          <ScoreBreakdown report={report} />
        ) : (
          <div className="c-empty" style={{ padding: 20 }}>
            Scores appear after the first check-in.
          </div>
        )}
      </section>

      <CoachGymPanel sessions={athlete.sessions} />

      <section className="c-panel">
        <div className="c-panel-head" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2>Historical trends</h2>
            <div className="sub">
              {resolved.label} · {rangeChecks.length} submitted day{rangeChecks.length === 1 ? '' : 's'} · gaps mean no
              check-in, never an invented point
            </div>
          </div>
          <div className="spacer" />
          <RangePicker value={range} onChange={setRange} />
        </div>

        {!hasAnyCheckInRange ? (
          <div className="c-empty">
            <h3>No check-ins in this period</h3>
            <p>Choose a wider date range.</p>
          </div>
        ) : (
          <div className="c-chart-grid">
            <div className="c-chart-card wide">
              <div className="c-chart-head">
                <h3>Readiness Score</h3>
                <span className="sub">0–100 · dashed line = athlete’s 28-day baseline mean</span>
              </div>
              <Chart
                series={[
                  {
                    name: 'Readiness',
                    color: 'var(--blue-400)',
                    area: true,
                    points: series.map((p) => ({ date: p.date, value: p.readiness })),
                  },
                  {
                    name: 'Baseline',
                    color: 'var(--violet-400)',
                    dashed: true,
                    points: series.map((p) => ({ date: p.date, value: p.baseline })),
                  },
                ]}
                height={200}
                yMin={0}
                yMax={100}
                yTicks={[0, 25, 50, 75, 100]}
                ariaLabel={`${athlete.name} readiness history`}
              />
              <div className="legend">
                <span>
                  <span className="dot" style={{ background: 'var(--blue-400)' }} /> Readiness Score
                </span>
                <span>
                  <span className="dot" style={{ background: 'var(--violet-400)' }} /> Personal 28-day baseline mean
                </span>
              </div>
            </div>
            <div className="c-chart-card">
              <div className="c-chart-head">
                <h3>Sleep quality</h3>
                <span className="sub">1–5 (higher is better)</span>
              </div>
              <Chart
                series={[{ name: 'Sleep quality', color: 'var(--cyan-400)', area: true, points: series.map((p) => ({ date: p.date, value: p.sleepQuality })) }]}
                height={150}
                yMin={0}
                yMax={5}
                yTicks={[0, 1, 2, 3, 4, 5]}
                decimals={0}
                ariaLabel={`${athlete.name} sleep quality history`}
              />
            </div>
            <div className="c-chart-card">
              <div className="c-chart-head">
                <h3>Sleep duration</h3>
                <span className="sub">hours per night</span>
              </div>
              <Chart
                series={[{ name: 'Sleep hours', color: 'var(--violet-400)', area: true, points: series.map((p) => ({ date: p.date, value: p.sleepHours })) }]}
                height={150}
                yMin={0}
                yMax={12}
                yTicks={[0, 3, 6, 9, 12]}
                decimals={1}
                unit="h"
                ariaLabel={`${athlete.name} sleep duration history`}
              />
            </div>
            <div className="c-chart-card">
              <div className="c-chart-head">
                <h3>Fatigue &amp; stress</h3>
                <span className="sub">1–10 (lower is better)</span>
              </div>
              <Chart
                series={[
                  { name: 'Fatigue', color: 'var(--amber-400)', points: series.map((p) => ({ date: p.date, value: p.fatigue })) },
                  { name: 'Stress', color: 'var(--attention)', points: series.map((p) => ({ date: p.date, value: p.stress })) },
                ]}
                height={150}
                yMin={0}
                yMax={10}
                yTicks={[0, 2, 4, 6, 8, 10]}
                ariaLabel={`${athlete.name} fatigue and stress history`}
              />
              <div className="legend">
                <span>
                  <span className="dot" style={{ background: 'var(--amber-400)' }} /> Fatigue
                </span>
                <span>
                  <span className="dot" style={{ background: 'var(--attention)' }} /> Stress
                </span>
              </div>
            </div>
            {rhrHasData && (
              <div className="c-chart-card">
                <div className="c-chart-head">
                  <h3>Resting heart rate</h3>
                  <span className="sub">bpm · recorded days only</span>
                </div>
                <Chart
                  series={[{ name: 'Resting HR', color: 'var(--emerald-400)', points: series.map((p) => ({ date: p.date, value: p.rhr })) }]}
                  height={150}
                  yMin={30}
                  yMax={90}
                  yTicks={[30, 45, 60, 75, 90]}
                  unit=" bpm"
                  ariaLabel={`${athlete.name} resting heart rate history`}
                />
              </div>
            )}
          </div>
        )}
        <div className="c-chart-note" style={{ marginTop: 8 }}>
          Period average readiness: {periodAvg === null ? '—' : `${periodAvg}/100`}. Hover or tap any point to read the
          exact value and date.
        </div>
      </section>

      <section className="c-panel">
        <div className="c-panel-head" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2>Check-in history</h2>
            <div className="sub">
              {rangeChecks.length} submission{rangeChecks.length === 1 ? '' : 's'} between {resolved.from} and {resolved.to}
            </div>
          </div>
          <div className="spacer" />
          <select
            className="c-select sm"
            value={histSort}
            onChange={(e) => setHistSort(e.target.value as 'desc' | 'asc' | 'score')}
            aria-label="Sort history"
          >
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
            <option value="score">Highest readiness</option>
          </select>
        </div>
        {sortedHistory.length === 0 ? (
          <div className="c-empty">No check-ins in this period.</div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Readiness</th>
                  <th>Status</th>
                  <th>Sleep</th>
                  <th>Quality</th>
                  <th>Fatigue</th>
                  <th>Stress</th>
                  <th>Soreness</th>
                  <th>RHR</th>
                  <th>HRV</th>
                </tr>
              </thead>
              <tbody>
                {sortedHistory.map((c) => {
                  const sc = readinessByDate[c.date] ?? null;
                  return (
                    <tr key={c.id} onClick={() => setDayOpen(c.date)}>
                      <td data-label="Date">
                        <b>{fmtShort(c.date)}</b>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> · {relativeDay(c.date)}</span>
                      </td>
                      <td data-label="Readiness">
                        <span className="num">{fmtScore(sc)}</span>
                      </td>
                      <td data-label="Status">{statusLabel(sc)}</td>
                      <td data-label="Sleep">{(c.sleepDurationMin / 60).toFixed(1)} h</td>
                      <td data-label="Quality">{c.sleepQuality}/5</td>
                      <td data-label="Fatigue">{c.fatigue}/10</td>
                      <td data-label="Stress">{c.stress}/10</td>
                      <td data-label="Soreness">{c.soreness}/10</td>
                      <td data-label="RHR">{c.rhr === null ? '—' : `${c.rhr}`}</td>
                      <td data-label="HRV">{c.hrv === null ? '—' : `${c.hrv}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="c-chart-note">Tap any row to see exactly what the athlete submitted that day.</div>
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Coach notes</h2>
            <div className="sub">Private to you (and platform administrators for support). Athletes never see these.</div>
          </div>
          <div className="spacer" />
          <button
            className="btn btn-primary btn-sm"
            type="button"
            onClick={() => setNoteModal({ title: '', body: '' })}
          >
            <IconPlus size={14} /> Add note
          </button>
        </div>
        {athleteNotes.length === 0 ? (
          <div className="c-empty" style={{ padding: 24 }}>
            No notes yet for {athlete.name}.
          </div>
        ) : (
          <div className="alert-list">
            {athleteNotes.map((n) => (
              <article className="note-card" key={n.id}>
                <h3>{n.title}</h3>
                {n.body && <div className="body">{n.body}</div>}
                <div className="meta">
                  <span>Created {new Date(n.created_at).toLocaleDateString()}</span>
                  <span>Updated {new Date(n.updated_at).toLocaleDateString()}</span>
                  <span className="actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => setNoteModal({ id: n.id, title: n.title, body: n.body })}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      onClick={() => actions.deleteNote(n.id)}
                      aria-label={`Delete note ${n.title}`}
                    >
                      <IconTrash size={13} />
                    </button>
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {dayOpen && dayCheck && (
        <Modal
          title={`Morning Check-in — ${fmtLong(dayOpen)}`}
          sub={`Submitted ${dayCheck.createdAt.slice(0, 10)} at ${dayCheck.createdAt.slice(11, 16)} UTC · read-only original record`}
          onClose={() => setDayOpen(null)}
          wide
        >
          <CheckFields check={dayCheck} report={dayReport} />
          {dayReport && (
            <>
              <h4 style={{ margin: '18px 0 8px' }}>Scores for this day</h4>
              <ScoreBreakdown report={dayReport} />
            </>
          )}
          <div style={{ height: 14 }} />
        </Modal>
      )}

      {exportOpen && (
        <Modal
          title="Export swimmer records"
          sub={`${athlete.name} · ${resolved.label} · ${rangeChecks.length} check-ins in range`}
          onClose={() => setExportOpen(false)}
          footer={
            <>
              <button className="btn btn-ghost" type="button" onClick={() => setExportOpen(false)}>
                Cancel
              </button>
              <div className="spacer" />
              <button className="btn btn-primary" type="button" onClick={doCsv} disabled={!rangeChecks.length}>
                Download CSV
              </button>
            </>
          }
        >
          <div className="c-notice" style={{ marginBottom: 14 }}>
            <span>
              Export covers <b>{resolved.label}</b> · <b>{rangeChecks.length}</b> of {daysBetween(resolved.from, resolved.to) + 1} days
              in range, {athlete.checks.length} records on file. Only records you are authorised to read are included.
            </span>
          </div>
          <label className="c-label">Metrics to include</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6 }}>
            {CHECK_METRIC_LABELS.map((m) => (
              <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={metrics.includes(m.key)}
                  onChange={(e) =>
                    setMetrics((list) => (e.target.checked ? [...list, m.key] : list.filter((k) => k !== m.key)))
                  }
                />
                {m.label}
              </label>
            ))}
          </div>
          <div className="c-chart-note">
            Empty cells mean “not recorded” — a missing value is never exported as 0. Date and submission time are always
            included.
          </div>
        </Modal>
      )}

      {noteModal && (
        <Modal
          title={noteModal.id ? 'Edit note' : `New note — ${athlete.name}`}
          sub="Private to you; never visible to the athlete."
          onClose={() => setNoteModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" type="button" onClick={() => setNoteModal(null)}>
                Cancel
              </button>
              <div className="spacer" />
              <button
                className="btn btn-primary"
                type="button"
                disabled={!noteModal.title.trim()}
                onClick={async () => {
                  const ok = await actions.saveNote({
                    id: noteModal.id,
                    athleteId,
                    title: noteModal.title,
                    body: noteModal.body,
                  });
                  if (ok) setNoteModal(null);
                }}
              >
                Save note
              </button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="note-title">Title</label>
            <input
              id="note-title"
              value={noteModal.title}
              maxLength={120}
              onChange={(e) => setNoteModal({ ...noteModal, title: e.target.value })}
              placeholder="e.g. Talks about sleep before meets"
            />
          </div>
          <div className="field">
            <label htmlFor="note-body">Note</label>
            <textarea
              id="note-body"
              className="c-input"
              value={noteModal.body}
              onChange={(e) => setNoteModal({ ...noteModal, body: e.target.value })}
              placeholder="Observations, agreed actions, follow-ups…"
            />
          </div>
        </Modal>
      )}
    </>
  );
}
