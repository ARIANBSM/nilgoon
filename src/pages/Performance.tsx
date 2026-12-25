import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { NilgoonData, ISODate, MetricScore } from '../lib/types';
import { buildDailyReport, readinessSeries } from '../lib/scoring';
import { addDays, dateRange, todayISO, relativeDay, round, statusLabel, STATUS_COLOR, STATUS_BANDS, fmtDuration, baselineSampleCount, MIN_BASELINE_SAMPLES } from '../lib/utils';
import { Card, CardHead, ScoreTile, Ring, Segmented, Empty, Bar } from '../components/ui';
import { Chart } from '../components/charts';
import { IconInfo, IconPlus, IconCheck } from '../components/icons';
export function Performance({
  data,
  onOpenCheck
}: {
  data: NilgoonData;
  onOpenCheck: (d?: ISODate) => void;
}) {
  useLang();
  const today = todayISO();
  const [selected, setSelected] = useState<ISODate>(today);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [openFormula, setOpenFormula] = useState<string | null>(null);
  const report = useMemo(() => buildDailyReport(selected, data.checks, data.sessions, data.profile), [selected, data]);
  const dates = useMemo(() => dateRange(today, range), [today, range]);
  const series = useMemo(() => readinessSeries(data.checks, data.sessions, data.profile, dates), [data, dates]);

  // Day picker only offers Today and Yesterday (no older days).
  const availableDates = useMemo(() => {
    const set = new Set(data.checks.map(c => c.date));
    return [today, addDays(today, -1)].map(d => ({
      date: d,
      has: set.has(d)
    }));
  }, [data.checks, today]);

  // Baseline eligibility comes from lib/utils.baselineSampleCount, the same
  // rule computeBaseline() uses: strictly prior days, inside the window, with a
  // finite value. Never re-derived here, so banner and engine cannot disagree.
  const baselineInfo = useMemo(() => {
    const priorEntries = baselineSampleCount(data.checks.map(c => ({
      date: c.date,
      value: 1
    })), selected);
    const rhrSamples = baselineSampleCount(data.checks.map(c => ({
      date: c.date,
      value: c.rhr
    })), selected);
    const hrvSamples = baselineSampleCount(data.checks.map(c => ({
      date: c.date,
      value: c.hrv
    })), selected);
    return {
      priorEntries,
      rhrSamples,
      hrvSamples,
      rhrActive: report.rhrBaseline !== null,
      hrvActive: report.hrvBaseline !== null,
      subjectiveActive: report.rhrBaseline !== null || report.hrvBaseline !== null ? true : priorEntries >= MIN_BASELINE_SAMPLES,
      shortBy: Math.max(0, MIN_BASELINE_SAMPLES - priorEntries)
    };
  }, [data.checks, selected, report.rhrBaseline, report.hrvBaseline]);
  const readiness = report.readiness;
  return <>
      <div className="page-head">
        <div>
          <h1>{i18t("Performance")}</h1>
          <p>{i18t("Readiness is computed from your Morning Check and compared with your own rolling baseline. Every score shows how it was built — nothing here is a population cut-off.")}</p>
        </div>
        <div className="page-head-actions">
          <select value={selected} onChange={e => setSelected(e.target.value)} style={{
          minWidth: 160
        }} aria-label={i18t("Select day")}>
            {availableDates.map(d => <option key={d.date} value={d.date}>
                {relativeDay(d.date)} {d.has ? '' : i18t('(no entry)')}
              </option>)}
          </select>
          <button className="btn btn-primary" onClick={() => onOpenCheck(selected)}>
            <IconPlus size={15} /> {report.entry ? i18t('Edit entry') : i18t('Add entry')}
          </button>
        </div>
      </div>

      {/* baseline coverage banner — reports actual per-metric eligibility */}
      <div className="card" style={{
      display: 'flex',
      gap: 14,
      alignItems: 'center',
      padding: '14px 18px',
      marginBottom: 16,
      borderInlineStart: `3px solid ${baselineInfo.subjectiveActive ? 'var(--good)' : 'var(--moderate)'}`
    }}>
        <IconInfo size={18} />
        <div style={{
        flex: 1,
        minWidth: 0
      }}>
          <div style={{
          fontSize: 13,
          fontWeight: 600
        }}>
            {baselineInfo.priorEntries >= MIN_BASELINE_SAMPLES ? i18t('Personal baselines active — {n} prior entries in the 28-day window', { n: baselineInfo.priorEntries }) : i18t('Building baselines — {n} of {need} prior entries ({more} more needed)', { n: baselineInfo.priorEntries, need: MIN_BASELINE_SAMPLES, more: baselineInfo.shortBy })}
          </div>
          <div style={{
          fontSize: 12,
          color: 'var(--text-muted)',
          marginTop: 4
        }}>{i18t("Resting HR:")}{' '}
            <strong style={{
            color: baselineInfo.rhrActive ? 'var(--good)' : 'var(--moderate)'
          }}>
              {baselineInfo.rhrActive ? i18t('scored vs your baseline') : i18t('{have}/{need} prior readings', { have: baselineInfo.rhrSamples, need: MIN_BASELINE_SAMPLES })}
            </strong>
            {'  ·  '}{i18t("HRV:")}{' '}
            <strong style={{
            color: baselineInfo.hrvActive ? 'var(--good)' : 'var(--text-muted)'
          }}>
              {baselineInfo.hrvActive ? i18t('scored vs your baseline') : baselineInfo.hrvSamples === 0 ? i18t('not measured') : i18t('{have}/{need} prior readings', { have: baselineInfo.hrvSamples, need: MIN_BASELINE_SAMPLES })}
            </strong>
          </div>
          <div style={{
          fontSize: 11.5,
          color: 'var(--text-muted)',
          marginTop: 3
        }}>
            {baselineInfo.priorEntries >= MIN_BASELINE_SAMPLES ? i18t('Heart rate and HRV are compared with your own history, never with population cut-offs. A day never counts toward its own baseline.') : i18t('A metric needs {n} prior days before it is scored; until then it is excluded and the remaining weights are renormalised — never treated as zero.', { n: MIN_BASELINE_SAMPLES })}
          </div>
        </div>
        <div style={{
        width: 120
      }}>
          <Bar value={Math.min(100, baselineInfo.priorEntries / MIN_BASELINE_SAMPLES * 100)} color={baselineInfo.priorEntries >= MIN_BASELINE_SAMPLES ? 'var(--good)' : 'var(--moderate)'} height={6} />
        </div>
      </div>

      {!report.entry ? <Card>
          <Empty title={i18t("No Morning Check for this day")} body={i18t("Insufficient data. Performance scores are built from the subjective ratings in a Morning Check — add one to see the breakdown.")} action={<button className="btn btn-primary btn-sm" onClick={() => onOpenCheck(selected)}>
                <IconPlus size={14} />{i18t("Add Morning Check")}</button>} />
        </Card> : <>
          {/* headline */}
          <div className="hero" style={{
        marginBottom: 16
      }}>
            <Ring value={readiness.value} size={148} color="#fff" label={readiness.value === null ? i18t('no score') : i18t('of 100')} />
            <div className="hero-body">
              <div className="hero-eyebrow">{relativeDay(selected)} {i18t("· overall readiness")}</div>
              <div className="hero-title">
                {readiness.value === null ? i18t('Insufficient data') : statusLabel(readiness.value)}
              </div>
              <div className="hero-sub">
                {readiness.value === null ? i18t('This entry is missing too many components to produce a reliable score. Scores are never padded with zeros.') : verdictText(readiness.value)}
              </div>
              <div className="hero-chips">
                {report.readinessBaseline && <span className="hero-chip">{i18t("Baseline")}{round(report.readinessBaseline.mean, 0)} ·{' '}
                    {report.readinessDelta !== null ? i18t('{delta} today', { delta: `${report.readinessDelta >= 0 ? '+' : ''}${report.readinessDelta}` }) : i18t('no delta')}
                  </span>}
                <span className="hero-chip">{readiness.confidence === 'full' ? i18t('Complete input') : i18t('Partial input')}</span>
                {report.entry.rhr && <span className="hero-chip">{report.entry.rhr} {i18t("bpm")}</span>}
              </div>
            </div>
          </div>

          {/* component tiles */}
          <div className="grid grid-4" style={{
        marginBottom: 16
      }}>
            {report.scores.map(s => <ScoreTile key={s.key} label={s.label} value={s.value} hint={shortHint(s)} />)}
          </div>

          <div className="grid grid-dash" style={{
        marginBottom: 16
      }}>
            {/* breakdown */}
            <Card>
              <CardHead title={i18t("Score breakdown")} sub={i18t("Weights, inputs and formula for this day")} />
              <div className="list">
                {[readiness, ...report.scores].map(s => <div key={s.key} style={{
              borderBottom: '1px solid var(--border)',
              padding: '12px 0'
            }}>
                    <button style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                textAlign: 'start'
              }} onClick={() => setOpenFormula(openFormula === s.key ? null : s.key)}>
                      <span className={`dot`} style={{
                  background: STATUS_COLOR[valueStatus(s.value)]
                }} />
                      <span style={{
                  fontSize: 13.5,
                  fontWeight: 600
                }}>{s.label}</span>
                      {s.confidence !== 'full' && <span className="tag" style={{
                  fontSize: 9.5
                }}>
                          {i18t('partial')}
                        </span>}
                      <span style={{
                  marginInlineStart: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10
                }}>
                        <span style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: 15,
                    color: s.value === null ? 'var(--text-muted)' : 'var(--text)'
                  }}>
                          {s.value === null ? i18t('Insufficient data') : round(s.value, 0)}
                        </span>
                        <span style={{
                    color: 'var(--text-muted)',
                    fontSize: 11
                  }}>{openFormula === s.key ? '▲' : '▼'}</span>
                      </span>
                    </button>

                    {s.value !== null && <Bar value={s.value} height={4} />}

                    {openFormula === s.key && <div style={{
                marginTop: 12
              }}>
                        {s.components.length > 0 && <table className="table" style={{
                  marginBottom: 10
                }}>
                            <thead>
                              <tr>
                                <th>{i18t("Component")}</th>
                                <th>{i18t("Weight")}</th>
                                <th>{i18t("Score")}</th>
                                <th>{i18t("Source")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {s.components.map((c, i) => <tr key={`${c.label}-${i}`}>
                                  <td style={{
                        fontWeight: 600
                      }}>{c.label}</td>
                                  <td>{Math.round(c.weight * 100)}%</td>
                                  <td>{c.score === null ? '—' : round(c.score, 1)}</td>
                                  <td style={{
                        color: 'var(--text-muted)',
                        fontSize: 12
                      }}>{c.source}</td>
                                </tr>)}
                            </tbody>
                          </table>}
                        <div className="formula">{s.formula}</div>
                        {s.note && <div className="hint" style={{
                  marginTop: 8
                }}>{s.note}</div>}
                      </div>}
                  </div>)}
              </div>
            </Card>

            {/* explanation */}
            <Card>
              <CardHead title={i18t("What this means today")} sub={i18t("Generated from your entry, not generic advice")} />
              <div className="list" style={{
            gap: 10
          }}>
                {report.headlines.map((h, i) => <div key={i} className="explain">
                    <IconCheck size={14} />
                    <span>{h}</span>
                  </div>)}
              </div>

              <div style={{
            marginTop: 18
          }}>
                <h4 style={{
              marginBottom: 10
            }}>{i18t("Training-load context")}</h4>
                <div className="kv">
                  <span className="k">{i18t("Yesterday’s load")}</span>
                  <span className="v">{report.priorDayLoad ? `${report.priorDayLoad} AU` : i18t('No session')}</span>
                </div>
                <div className="kv">
                  <span className="k">{i18t("Load ratio vs chronic")}</span>
                  <span className="v">{report.loadRatio ? `${report.loadRatio.toFixed(2)}×` : i18t('Not enough history')}</span>
                </div>
                <div className="kv">
                  <span className="k">{i18t("Acute:chronic (7d/28d)")}</span>
                  <span className="v">{report.acuteChronic ? report.acuteChronic.toFixed(2) : '—'}</span>
                </div>
                <div className="kv">
                  <span className="k">{i18t("Load applied to readiness")}</span>
                  <span className="v">{report.loadModifier < 1 ? `−${round((1 - report.loadModifier) * 100, 1)}%` : i18t('None')}</span>
                </div>
              </div>
            </Card>
          </div>

          {/* trend */}
          <Card>
            <CardHead title={i18t("Readiness history")} sub={i18t("Same engine re-run for every recorded day")} right={<Segmented ariaLabel={i18t("Time range")} value={range} onChange={setRange} options={[{
          value: 7,
          label: '7d'
        }, {
          value: 30,
          label: '30d'
        }, {
          value: 90,
          label: '90d'
        }]} />} />
            <Chart series={[{
          name: i18t('Readiness'),
          color: 'var(--blue-500)',
          area: true,
          points: series.map(s => ({
            date: s.date,
            value: s.value
          }))
        }]} height={210} yMin={0} yMax={100} yTicks={[0, 20, 40, 60, 80, 100]} band={{
          from: 65,
          to: 100
        }} baseline={report.readinessBaseline?.mean ?? null} />
            <div className="legend" style={{
          marginTop: 12
        }}>
              <span>
                <span className="dot" style={{
              background: 'var(--good)',
              opacity: 0.35
            }} />{i18t("Ready zone")}</span>
              <span>{i18t("Dashed line = your readiness baseline")}</span>
            </div>
          </Card>

          <Card style={{
        marginTop: 16
      }}>
            <CardHead title={i18t("Status bands")} sub={i18t("How scores map to colour and wording")} />
            <div className="insight-grid">
              {STATUS_BANDS.map(b => <div key={b.key} className="tile" style={{
            gap: 8
          }}>
                  <div className="tile-top">
                    <span className="dot" style={{
                background: STATUS_COLOR[b.key]
              }} />
                    <span className="tile-label">{i18t(b.label)}</span>
                  </div>
                  <div style={{
              fontSize: 12.5,
              color: 'var(--text-muted)'
            }}>{bandRange(b.key)}</div>
                </div>)}
            </div>
          </Card>
        </>}
    </>;
}
function bandRange(key: string) {
  if (key === 'good') return i18t('80–100 · fully recovered, train as planned');
  if (key === 'normal') return i18t('65–79 · normal training day');
  if (key === 'moderate') return i18t('45–64 · reduce volume or intensity');
  return i18t('0–44 · prioritise recovery, review load');
}
function valueStatus(v: number | null) {
  if (v === null) return 'none' as const;
  if (v >= 80) return 'good' as const;
  if (v >= 65) return 'normal' as const;
  if (v >= 45) return 'moderate' as const;
  return 'attention' as const;
}
function shortHint(s: MetricScore): string {
  if (s.value === null) return i18t('Insufficient data');
  if (s.key === 'sleep') return i18t('Duration, quality, continuity');
  if (s.key === 'fatigue') return s.note ? i18t('Base scale only') : i18t('Baseline-adjusted');
  if (s.key === 'stress') return s.note ? i18t('Base scale only') : i18t('Baseline-adjusted');
  if (s.key === 'wellness') return i18t('Hooper-informed mix');
  if (s.key === 'recovery') return s.note ?? i18t('Physiology + perception');
  return statusLabel(s.value);
}
function verdictText(v: number) {
  if (v >= 80) return i18t('Your markers point to a fully recovered athlete. A high-intensity or high-volume session fits today, and this is a good window for a test set.');
  if (v >= 65) return i18t('Readiness is in the normal training band. Execute the planned session, but keep an eye on how the warm-up feels.');
  if (v >= 45) return i18t('Several markers are dragging. Keep the technical work, cut the volume or intensity, and re-check tomorrow morning.');
  return i18t('Multiple markers are unfavourable. Recovery work, sleep and low-intensity movement are the priority today.');
}
export { fmtDuration };
