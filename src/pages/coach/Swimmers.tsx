import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary, HealthKey } from '../../lib/coachInsights';
import { HEALTH_META, fmtScore, fmtDelta, fmtDateTime } from '../../lib/coachInsights';
import { Avatar, HealthPill } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import { relativeDay, todayISO } from '../../lib/utils';
import { IconSearch, IconDownload, IconArrowRight } from '../../components/icons';
import { buildTeamCsv, downloadCsv, exportFilename } from '../../lib/coachReports';

type SortKey = 'name' | 'group' | 'score' | 'delta' | 'last';
type StatusFilter = 'all' | 'attention' | 'watch' | 'good' | 'missing';

export function Swimmers({
  summaries,
  data,
  actions,
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [group, setGroup] = useState<string>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [minScore, setMinScore] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const groups = data.groups;

  const filtered = useMemo(() => {
    const min = minScore === '' ? null : Number(minScore);
    const max = maxScore === '' ? null : Number(maxScore);
    const needle = q.trim().toLowerCase();
    let rows = summaries.filter((s) => {
      if (needle) {
        const hay = `${s.name} ${s.profile.stroke} ${s.profile.club} ${s.groupName}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (status === 'missing') {
        if (s.health !== 'none') return false;
      } else if (status !== 'all') {
        if (s.health !== (status as HealthKey)) return false;
      }
      if (group === 'none' && s.groupId) return false;
      if (group !== 'all' && group !== 'none' && s.groupId !== group) return false;
      if (from && (!s.latestDate || s.latestDate < from)) return false;
      if (to && (!s.latestDate || s.latestDate > to)) return false;
      if (min !== null && (s.readiness === null || s.readiness < min)) return false;
      if (max !== null && (s.readiness === null || s.readiness > max)) return false;
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    rows = [...rows].sort((a, b) => {
      switch (sortKey) {
        case 'score':
          return ((a.readiness ?? -1) - (b.readiness ?? -1)) * dir;
        case 'delta':
          return ((a.deltaFromBaseline ?? -999) - (b.deltaFromBaseline ?? -999)) * dir;
        case 'last':
          return ((a.latestDate ?? '').localeCompare(b.latestDate ?? '')) * dir;
        case 'group':
          return a.groupName.localeCompare(b.groupName) * dir || a.name.localeCompare(b.name);
        default:
          return a.name.localeCompare(b.name) * dir;
      }
    });
    return rows;
  }, [summaries, q, status, group, from, to, minScore, maxScore, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'score' || key === 'delta' || key === 'last' ? 'desc' : 'asc');
    }
  };

  const filterSummary = useMemo(() => {
    const bits: string[] = [];
    bits.push(status === 'all' ? 'all statuses' : status === 'missing' ? 'missing check-in today' : `status: ${status}`);
    bits.push(group === 'all' ? 'all groups' : group === 'none' ? 'no group' : groups.find((g) => g.id === group)?.name ?? 'group');
    if (from || to) bits.push(`last check-in ${from || '…'} → ${to || '…'}`);
    if (minScore !== '' || maxScore !== '') bits.push(`score ${minScore || '0'}–${maxScore || '100'}`);
    return bits.join(' · ');
  }, [status, group, from, to, minScore, maxScore, groups]);

  const exportCsv = () => {
    const content = buildTeamCsv(
      {
        title: 'Team roster snapshot',
        period: from || to ? `${from || 'start'} → ${to || todayISO()}` : `as of ${todayISO()}`,
        coverage: `${filtered.length} of ${summaries.length} connected swimmers · ${filterSummary}`,
        generatedFor: 'coach',
      },
      filtered.map((s) => ({
        name: s.name,
        group: s.groupName,
        score: s.readiness,
        baseline: s.baselineMean,
        delta: s.deltaFromBaseline,
        status: HEALTH_META[s.health].label,
        lastCheck: s.latestDate ?? '',
        daysSince: s.daysSinceCheck,
        checkedToday: s.checkedInToday,
      })),
    );
    downloadCsv(exportFilename('team', 'swimmers'), content);
    actions.toast(`Exported ${filtered.length} swimmers to CSV`);
  };

  const sortTh = (k: SortKey, label: string) => (
    <th key={k} className="sortable" onClick={() => toggleSort(k)}>
      {label}
      <span className="arrow">{sortKey === k ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span>
    </th>
  );

  return (
    <>
      <div className="c-head">
        <div>
          <h1>My swimmers</h1>
          <p>
            {summaries.length} connected swimmer{summaries.length === 1 ? '' : 's'} · showing {filtered.length}
          </p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={exportCsv} disabled={!filtered.length}>
            <IconDownload size={14} /> Export CSV
          </button>
        </div>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input
              type="search"
              placeholder="Search name, stroke, club…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search swimmers"
            />
          </div>
          <select className="c-select" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Filter by status">
            <option value="all">All swimmers</option>
            <option value="attention">Needs attention</option>
            <option value="watch">Worth monitoring</option>
            <option value="good">Normal range</option>
            <option value="missing">No check-in today</option>
          </select>
          <select className="c-select" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filter by group">
            <option value="all">All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            <option value="none">No group</option>
          </select>
          <input
            className="c-input"
            style={{ width: 136 }}
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="Last check-in from"
          />
          <input
            className="c-input"
            style={{ width: 136 }}
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            aria-label="Last check-in to"
          />
          <input
            className="c-input"
            style={{ width: 86 }}
            type="number"
            min={0}
            max={100}
            placeholder="Score ≥"
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            aria-label="Minimum readiness score"
          />
          <input
            className="c-input"
            style={{ width: 86 }}
            type="number"
            min={0}
            max={100}
            placeholder="Score ≤"
            value={maxScore}
            onChange={(e) => setMaxScore(e.target.value)}
            aria-label="Maximum readiness score"
          />
          {(q || status !== 'all' || group !== 'all' || from || to || minScore !== '' || maxScore !== '') && (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                setQ('');
                setStatus('all');
                setGroup('all');
                setFrom('');
                setTo('');
                setMinScore('');
                setMaxScore('');
              }}
            >
              Clear
            </button>
          )}
        </div>

        {!filtered.length ? (
          <div className="c-empty">
            <h3>{summaries.length ? 'No swimmers match these filters' : 'No connected swimmers yet'}</h3>
            <p>{summaries.length ? 'Try clearing the search or widening the date range.' : 'Invite a swimmer to get started.'}</p>
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>Swimmer</th>
                  {sortTh('group', 'Group')}
                  {sortTh('score', 'Readiness')}
                  {sortTh('delta', 'vs baseline')}
                  <th>Status</th>
                  {sortTh('last', 'Last check-in')}
                  <th aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} onClick={() => actions.navigate(coachHash('athlete', s.id))}>
                    <td className="cell-person" data-label="Swimmer">
                      <Avatar name={s.name} initials={s.initials} size={34} />
                      <div style={{ minWidth: 0 }}>
                        <div className="nm">{s.name}</div>
                        <div className="sub">
                          {s.profile.stroke}
                          {s.profile.level ? ` · ${s.profile.level}` : ''}
                        </div>
                      </div>
                    </td>
                    <td data-label="Group">{s.groupName}</td>
                    <td data-label="Readiness">
                      <span className="num">{fmtScore(s.readiness)}</span>
                      {s.latestDate && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> /100</span>}
                    </td>
                    <td data-label="vs baseline">
                      <span className={`c-delta ${(s.deltaFromBaseline ?? 0) > 0.5 ? 'up' : (s.deltaFromBaseline ?? 0) < -0.5 ? 'down' : 'flat'}`}>
                        {fmtDelta(s.deltaFromBaseline)}
                      </span>
                    </td>
                    <td data-label="Status">
                      <HealthPill health={s.health} label={s.statusLabel || HEALTH_META[s.health].short} small />
                    </td>
                    <td data-label="Last check-in">
                      {s.latestDate ? (
                        <>
                          {relativeDay(s.latestDate)}
                          <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> · {fmtDateTime(s.latestCheck?.createdAt).split(' ').slice(-1)}</span>
                        </>
                      ) : (
                        'Never'
                      )}
                    </td>
                    <td className="cell-actions" data-label="">
                      <IconArrowRight size={15} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
