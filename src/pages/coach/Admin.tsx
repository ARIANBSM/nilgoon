import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CoachActions } from '../../lib/coachTypes';
import {
  adminSetCoachStatus,
  adminSetRole,
  listAccounts,
  listAudit,
  writeAudit,
  type AccountRow,
  type AppRole,
  type AuditRow,
} from '../../lib/roles';
import { IconRefresh } from '../../components/icons';

export function Admin({ actions }: { actions: CoachActions }) {
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'coaches'>('all');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, log] = await Promise.all([listAccounts(), listAudit(60)]);
      setRows(a);
      setAudit(log);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load accounts');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pending = useMemo(() => (rows ?? []).filter((r) => r.role === 'coach' && r.coach_status === 'pending'), [rows]);
  const shown = useMemo(() => {
    const list = rows ?? [];
    if (filter === 'pending') return list.filter((r) => r.role === 'coach' && r.coach_status === 'pending');
    if (filter === 'coaches') return list.filter((r) => r.role === 'coach' || r.role === 'admin');
    return [...list].sort((a, b) => {
      const rank = (r: AccountRow) => (r.role === 'coach' && r.coach_status === 'pending' ? 0 : r.role === 'admin' ? 1 : r.role === 'coach' ? 2 : 3);
      return rank(a) - rank(b) || (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '');
    });
  }, [rows, filter]);

  const decide = async (row: AccountRow, status: 'approved' | 'rejected' | 'pending') => {
    try {
      await adminSetCoachStatus(row.id, status);
      actions.toast(`${row.full_name || row.email || 'Account'} → coach ${status}`);
      await load();
    } catch (e) {
      actions.toast(e instanceof Error ? e.message : 'Action failed');
    }
  };

  const changeRole = async (row: AccountRow, role: AppRole) => {
    if (!window.confirm(`Change ${row.full_name || row.email} to role “${role}”?`)) return;
    try {
      await adminSetRole(row.id, role);
      await writeAudit('admin.role_changed', 'user', row.id, { role });
      actions.toast(`Role set to ${role}`);
      await load();
    } catch (e) {
      actions.toast(e instanceof Error ? e.message : 'Could not change role');
    }
  };

  const roleLabel = (r: AccountRow) =>
    r.role === 'admin' ? 'Administrator' : r.role === 'coach' ? `Coach (${r.coach_status})` : 'Athlete';

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Admin &amp; approvals</h1>
          <p>
            Coach accounts never gain privileges by selecting “Coach” at signup. Approve or reject requests here; until
            approved, the account stays a normal swimmer account with no coach access.
          </p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={load}>
            <IconRefresh size={14} /> Reload
          </button>
        </div>
      </div>

      {error && (
        <div className="c-notice warn">
          <span>{error}</span>
        </div>
      )}

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Pending coach requests ({pending.length})</h2>
            <div className="sub">Verify the person’s identity through your own trusted process before approving</div>
          </div>
        </div>
        {pending.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
            No pending coach requests.
          </div>
        ) : (
          <div className="alert-list">
            {pending.map((r) => (
              <div className="alert-card" key={r.id} style={{ ['--ac' as string]: 'var(--moderate)' }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {r.full_name || '(no name)'}
                    <span className="pill moderate">Coach request</span>
                  </div>
                  <div className="alert-meta">
                    {r.email ?? 'no email'} · requested {r.requested_at ? new Date(r.requested_at).toLocaleString() : '—'}
                  </div>
                </div>
                <div className="alert-actions" style={{ flexDirection: 'row' }}>
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => decide(r, 'approved')}>
                    Approve coach
                  </button>
                  <button className="btn btn-danger btn-sm" type="button" onClick={() => decide(r, 'rejected')}>
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="c-panel">
        <div className="c-panel-head" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2>All accounts ({rows?.length ?? '—'})</h2>
            <div className="sub">Role and coach verification status for every NILGOON account</div>
          </div>
          <div className="spacer" />
          <div className="segmented" role="tablist" aria-label="Filter accounts">
            {(['all', 'pending', 'coaches'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className={filter === f ? 'active' : ''}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'pending' ? 'Pending' : 'Coaches & admins'}
              </button>
            ))}
          </div>
        </div>
        {rows === null ? (
          <div className="c-chart-note">Loading accounts…</div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Role</th>
                  <th>Coach status</th>
                  <th>Joined</th>
                  <th>Change role</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="no-hover">
                    <td className="cell-person" data-label="Account">
                      <div style={{ minWidth: 0 }}>
                        <div className="nm">{r.full_name || '(no name)'}</div>
                        <div className="sub">{r.email}</div>
                      </div>
                    </td>
                    <td data-label="Role">{roleLabel(r)}</td>
                    <td data-label="Coach status">
                      {r.role === 'coach' ? (
                        <>
                          <span
                            className={`pill ${
                              r.coach_status === 'approved' ? 'good' : r.coach_status === 'pending' ? 'moderate' : 'attention'
                            } pill-sm`}
                          >
                            {r.coach_status}
                          </span>{' '}
                          {r.coach_status === 'approved' ? (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => decide(r, 'rejected')}>
                              Revoke
                            </button>
                          ) : r.coach_status === 'pending' ? (
                            <button className="btn btn-primary btn-sm" type="button" onClick={() => decide(r, 'approved')}>
                              Approve
                            </button>
                          ) : (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => decide(r, 'approved')}>
                              Approve
                            </button>
                          )}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Joined">{r.created_at ? r.created_at.slice(0, 10) : '—'}</td>
                    <td data-label="Change role">
                      <select
                        className="c-select sm"
                        value={r.role}
                        aria-label={`Change role for ${r.email ?? r.id}`}
                        onChange={(e) => changeRole(r, e.target.value as AppRole)}
                      >
                        <option value="athlete">Athlete</option>
                        <option value="coach">Coach</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Audit log</h2>
            <div className="sub">Latest 60 sensitive events (approvals, connections, revocations, role changes)</div>
          </div>
        </div>
        {audit.length === 0 ? (
          <div className="c-empty" style={{ padding: 20 }}>
            No audit entries yet.
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="no-hover">
                    <td data-label="When">{new Date(a.created_at).toLocaleString()}</td>
                    <td data-label="Actor">{a.actor_email ?? a.actor_id?.slice(0, 8) ?? 'system'}</td>
                    <td data-label="Action">
                      <code>{a.action}</code>
                    </td>
                    <td data-label="Target">
                      {a.target_type ?? '—'}
                      {a.target_id ? ` · ${a.target_id.slice(0, 8)}…` : ''}
                    </td>
                    <td data-label="Detail">
                      <code style={{ fontSize: 11 }}>{JSON.stringify(a.detail)}</code>
                    </td>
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
