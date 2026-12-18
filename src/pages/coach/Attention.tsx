import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary, CoachAlert } from '../../lib/coachInsights';
import { ALERT_RULE_DOCS } from '../../lib/coachInsights';
import { Avatar, SectionHead } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import { fmtShort, relativeDay, todayISO } from '../../lib/utils';
import { IconArrowRight, IconCheck } from '../../components/icons';

export function Attention({
  summaries,
  data,
  actions,
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  const [severity, setSeverity] = useState<'all' | 'attention' | 'watch'>('all');
  const [showRules, setShowRules] = useState(false);
  const today = todayISO();

  const reviewedKeys = useMemo(() => new Set(data.reviews.map((r) => r.alert_key)), [data.reviews]);

  const allAlerts = useMemo(() => {
    const list: CoachAlert[] = [];
    for (const s of summaries) list.push(...s.alerts);
    return list.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'attention' ? -1 : 1;
      return a.athleteName.localeCompare(b.athleteName);
    });
  }, [summaries]);

  const open = allAlerts.filter((a) => !reviewedKeys.has(a.key) && (severity === 'all' || a.severity === severity));
  const reviewedOpen = allAlerts.filter((a) => reviewedKeys.has(a.key));
  const bySwimmer = useMemo(() => {
    const map = new Map<string, CoachAlert[]>();
    for (const a of open) {
      const list = map.get(a.athleteId) ?? [];
      list.push(a);
      map.set(a.athleteId, list);
    }
    return [...map.entries()];
  }, [open]);

  const athleteName = (id: string) => summaries.find((s) => s.id === id)?.name ?? 'Swimmer';
  const athleteInitials = (id: string) => summaries.find((s) => s.id === id)?.initials ?? '?';

  const reviewedHistory = useMemo(() => {
    const seen = new Set<string>();
    const fromLive = reviewedOpen.map((a) => ({
      key: a.key,
      athleteId: a.athleteId,
      summary: `${a.title} — ${a.previousLabel}: ${a.previousValue}; ${a.latestLabel}: ${a.latestValue}`,
      rule: a.rule,
      detectedOn: a.detectedOn,
      reviewedAt: data.reviews.find((r) => r.alert_key === a.key)?.reviewed_at ?? null,
    }));
    for (const r of reviewedOpen) seen.add(r.key);
    const fromStore = data.reviews
      .filter((r) => !seen.has(r.alert_key))
      .map((r) => ({
        key: r.alert_key,
        athleteId: r.athlete_id,
        summary: r.summary || r.rule,
        rule: r.rule,
        detectedOn: r.detected_at.slice(0, 10),
        reviewedAt: r.reviewed_at,
      }));
    return [...fromLive, ...fromStore].sort((a, b) => (b.reviewedAt ?? '').localeCompare(a.reviewedAt ?? '')).slice(0, 60);
  }, [reviewedOpen, data.reviews]);

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Attention required</h1>
          <p>
            Swimmers whose own recent data crossed a monitoring rule. These are conversation prompts from self-reported
            check-ins — not medical findings, risk predictions, or a guarantee of training safety.
          </p>
        </div>
        <div className="c-head-right">
          <div className="segmented" role="tablist" aria-label="Alert severity filter">
            {(['all', 'attention', 'watch'] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={severity === s}
                className={severity === s ? 'active' : ''}
                onClick={() => setSeverity(s)}
              >
                {s === 'all' ? 'All open' : s === 'attention' ? 'Needs attention' : 'Monitor'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="c-stat-grid-3">
        <div className="c-notice">
          <span>
            <b>{open.length}</b> open alert{open.length === 1 ? '' : 's'} across <b>{bySwimmer.length}</b> swimmer
            {bySwimmer.length === 1 ? '' : 's'} · <b>{reviewedHistory.length}</b> reviewed in history
          </span>
        </div>
        <div className="c-head-right" style={{ marginLeft: 0 }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShowRules((v) => !v)}>
            {showRules ? 'Hide alert rules' : 'How alerts work'}
          </button>
        </div>
      </div>

      {showRules && (
        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>Documented monitoring rules</h2>
              <div className="sub">
                Comparisons use each swimmer’s own history (28-day rolling baseline), not fixed population cut-offs.
                Thresholds are configurable in Settings.
              </div>
            </div>
          </div>
          <div className="alert-list">
            {ALERT_RULE_DOCS.map((r) => (
              <div key={r.rule} className="kv-row" style={{ alignItems: 'flex-start' }}>
                <span className="k" style={{ minWidth: 150 }}>
                  {r.label}
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--text-soft)', textAlign: 'right', flex: 1 }}>{r.description}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {open.length === 0 ? (
        <div className="c-empty">
          <h3>Nothing needs attention right now</h3>
          <p>
            {allAlerts.length
              ? 'All current alerts have been reviewed. New alerts appear when a swimmer’s data crosses a rule.'
              : 'No swimmer currently meets a monitoring rule.'}
          </p>
        </div>
      ) : (
        bySwimmer.map(([athleteId, alerts]) => (
          <section className="c-panel" key={athleteId}>
            <div className="c-panel-head">
              <Avatar name={athleteName(athleteId)} initials={athleteInitials(athleteId)} size={34} />
              <div>
                <h2>{athleteName(athleteId)}</h2>
                <div className="sub">
                  {alerts.length} open alert{alerts.length === 1 ? '' : 's'} · last check-in{' '}
                  {summaries.find((s) => s.id === athleteId)?.latestDate
                    ? relativeDay(summaries.find((s) => s.id === athleteId)!.latestDate as string)
                    : 'never'}
                </div>
              </div>
              <div className="spacer" />
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={() => actions.navigate(coachHash('athlete', athleteId))}
              >
                Open profile <IconArrowRight size={13} />
              </button>
            </div>
            <div className="alert-list">
              {alerts.map((a) => (
                <article key={a.key} className={`alert-card ${a.severity}`}>
                  <div className="alert-main">
                    <div className="alert-title">
                      {a.title}
                      <span className={`pill ${a.severity === 'attention' ? 'attention' : 'moderate'}`}>
                        {a.severity === 'attention' ? 'Needs attention' : 'Monitor'}
                      </span>
                    </div>
                    <div className="alert-rule">{a.ruleLabel}</div>
                    <div className="alert-compare">
                      <div className="cmp">
                        <div className="k">Metric</div>
                        <div className="v">{a.metric}</div>
                      </div>
                      <div className="cmp">
                        <div className="k">{a.previousLabel}</div>
                        <div className="v prev">{a.previousValue}</div>
                      </div>
                      <div className="cmp">
                        <div className="k">{a.latestLabel}</div>
                        <div className="v now">{a.latestValue}</div>
                      </div>
                      <div className="cmp">
                        <div className="k">Detected</div>
                        <div className="v prev">
                          {a.detectedOn === today ? 'Today' : `${fmtShort(a.detectedOn)} (${a.detectedOn})`}
                        </div>
                      </div>
                    </div>
                    <div className="alert-meta">
                      From check-in dated {a.detectedOn}
                      {a.detectedOn !== today ? ` · ${relativeDay(a.detectedOn)}` : ''}
                    </div>
                  </div>
                  <div className="alert-actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => actions.markReviewed(a)}
                    >
                      <IconCheck size={13} /> Mark reviewed
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}

      <section className="c-panel">
        <SectionHead
          title="Reviewed alerts — history"
          sub="Alerts are never deleted. Marking one as reviewed only records that you have seen it."
        />
        {reviewedHistory.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
            No alerts reviewed yet.
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>Swimmer</th>
                  <th>Alert</th>
                  <th>Detected</th>
                  <th>Reviewed</th>
                </tr>
              </thead>
              <tbody>
                {reviewedHistory.map((r) => (
                  <tr key={r.key} className="no-hover">
                    <td className="cell-person" data-label="Swimmer">
                      <div className="nm">{athleteName(r.athleteId)}</div>
                    </td>
                    <td data-label="Alert" style={{ maxWidth: 420 }}>
                      <span className={`pill ${r.rule ? 'none' : 'none'} pill-sm`} style={{ marginRight: 6 }}>
                        {ALERT_RULE_DOCS.find((d) => d.rule === r.rule)?.label ?? r.rule}
                      </span>
                      {r.summary}
                    </td>
                    <td data-label="Detected">{r.detectedOn}</td>
                    <td data-label="Reviewed">{r.reviewedAt ? new Date(r.reviewedAt).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
