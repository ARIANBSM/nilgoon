import { useMemo, useState } from 'react';
import type { NilgoonData, MorningCheck, ISODate } from '../lib/types';
import { buildDailyReport } from '../lib/scoring';
import { dateRange, todayISO, relativeDay, fmtDuration, fmtShort, round, statusLabel, STATUS_COLOR, fmtWeekday, isCheckLocked } from '../lib/utils';
import { CollapsibleCard, Empty, StatusPill, Segmented } from '../components/ui';
import { IconEdit, IconTrash, IconPlus, IconDownload, IconLock } from '../components/icons';
import { checksCsv, download, stamp } from '../lib/export';

export function History({
  data,
  onEdit,
  onDelete,
  onOpenCheck,
}: {
  data: NilgoonData;
  onEdit: (c: MorningCheck) => void;
  onDelete: (id: string) => boolean | void | Promise<boolean | void>;
  onOpenCheck: (date?: ISODate) => void;
}) {
  const [range, setRange] = useState<7 | 30 | 90 | 365>(30);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  const rows = useMemo(() => {
    const dates = new Set(dateRange(todayISO(), range));
    return data.checks
      .filter((c) => dates.has(c.date))
      .map((c) => ({ check: c, report: buildDailyReport(c.date, data.checks, data.sessions, data.profile) }))
      .sort((a, b) => (a.check.date < b.check.date ? 1 : -1));
  }, [data, range]);

  const noteRows = rows.filter((r) => r.check.notes);

  const avg = (fn: (r: ReturnType<typeof buildDailyReport>) => number | null) => {
    const vals = rows.map((r) => fn(r.report)).filter((v): v is number => v !== null);
    return vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 0) : null;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>History</h1>
          <p>Every saved Morning Check, with the readiness score the engine produced for that day. Edit any entry — all scores recompute.</p>
        </div>
        <div className="page-head-actions">
          <Segmented
            ariaLabel="Range"
            value={range}
            onChange={setRange}
            options={[
              { value: 7, label: '7d' },
              { value: 30, label: '30d' },
              { value: 90, label: '90d' },
              { value: 365, label: '1y' },
            ]}
          />
          <button
            className="btn btn-ghost"
            onClick={() => download(`nilgoon-checks-${stamp()}.csv`, checksCsv(data.checks), 'text/csv')}
          >
            <IconDownload size={15} /> CSV
          </button>
          <button className="btn btn-primary" onClick={() => onOpenCheck()}>
            <IconPlus size={15} /> New check
          </button>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Mini label="Entries in range" value={String(rows.length)} />
        <Mini label="Average readiness" value={avg((r) => r.readiness.value)?.toString() ?? '—'} />
        <Mini
          label="Average sleep"
          value={
            rows.length
              ? `${round(rows.reduce((a, r) => a + (r.check.sleepDurationMin ?? 0), 0) / rows.length / 60, 1)} h`
              : '—'
          }
        />
        <Mini
          label="Best day"
          value={
            rows.length
              ? relativeDay(
                  [...rows].sort((a, b) => (b.report.readiness.value ?? -1) - (a.report.readiness.value ?? -1))[0].check.date,
                )
              : '—'
          }
        />
      </div>

      <CollapsibleCard title="Daily entries" sub={`${rows.length} records`} count={rows.length}>
        {rows.length === 0 ? (
          <Empty
            title="No entries in this range"
            body="Morning checks you save will appear here, newest first."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => onOpenCheck()}>
                <IconPlus size={14} /> Start a check
              </button>
            }
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Sleep</th>
                  <th>Quality</th>
                  <th>RHR</th>
                  <th>HRV</th>
                  <th>Fatigue</th>
                  <th>Stress</th>
                  <th>Readiness</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ check, report }) => (
                  <tr key={check.id}>
                    <td data-label="Date">
                      <div style={{ fontWeight: 600 }}>{fmtShort(check.date)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtWeekday(check.date)}</div>
                    </td>
                    <td data-label="Sleep">{fmtDuration(check.sleepDurationMin)}</td>
                    <td data-label="Quality">{check.sleepQuality}/5</td>
                    <td data-label="RHR">{check.rhr ?? '—'}</td>
                    <td data-label="HRV">{check.hrv ?? '—'}</td>
                    <td data-label="Fatigue">{check.fatigue}/10</td>
                    <td data-label="Stress">{check.stress}/10</td>
                    <td data-label="Readiness" style={{ fontWeight: 700, color: STATUS_COLOR[report.status] }}>
                      {report.readiness.value ?? '—'}
                    </td>
                    <td data-label="Status">
                      <StatusPill score={report.readiness.value} />
                    </td>
                    <td className="cell-actions" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {isCheckLocked(check, nowMs) ? (
                        <button
                          className="icon-btn lock-ico"
                          onClick={() => onEdit(check)}
                          aria-label="View entry (locked)"
                          title="Locked — check-ins can only be edited within 10 minutes"
                        >
                          <IconLock size={15} />
                        </button>
                      ) : (
                        <>
                          <button className="icon-btn" onClick={() => onEdit(check)} aria-label="Edit entry">
                            <IconEdit size={16} />
                          </button>{' '}
                          {confirmId === check.id ? (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => {
                                onDelete(check.id);
                                setConfirmId(null);
                              }}
                            >
                              Confirm
                            </button>
                          ) : (
                            <button className="icon-btn" onClick={() => setConfirmId(check.id)} aria-label="Delete entry">
                              <IconTrash size={16} />
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CollapsibleCard>

      <CollapsibleCard
        title="Day-by-day notes"
        sub="Optional remarks you added with each check"
        count={noteRows.length}
        style={{ marginTop: 16 }}
      >
        {noteRows.length === 0 ? (
          <div className="hint">No notes recorded in this range.</div>
        ) : (
          <div className="list">
            {noteRows.map((r) => (
                <div key={r.check.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                  <div className="row-date">
                    <div className="d1">{relativeDay(r.check.date)}</div>
                    <div className="d2">{fmtShort(r.check.date)}</div>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-soft)', flex: 1 }}>{r.check.notes}</div>
                  <StatusPill score={r.report.readiness.value} label={statusLabel(r.report.readiness.value)} />
                </div>
              ))}
          </div>
        )}
      </CollapsibleCard>
    </>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="tile">
      <div className="tile-top">
        <span className="tile-label">{label}</span>
      </div>
      <div className="tile-value" style={{ fontSize: 22 }}>
        {value}
      </div>
    </div>
  );
}
