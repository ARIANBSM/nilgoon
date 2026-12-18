import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import { AccountStatusBadge, AccountStatusDialog, RoleBadge, UserActivityModal, UserCell } from '../../components/owner/parts';
import { IconSearch, IconCopy } from '../../components/icons';

type RoleFilter = 'all' | 'athlete' | 'coach' | 'admin' | 'owner' | 'pending_coach';
type StatusFilter = 'all' | 'active' | 'suspended';

export function OwnerUsers({ data, actions }: { data: OwnerData; actions: OwnerActions }) {
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [activityId, setActivityId] = useState<string | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ user: OwnerUserRow; target: 'active' | 'suspended' } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.users.filter((u) => {
      if (needle) {
        const hay = `${u.id} ${u.full_name} ${u.email} ${u.coaches ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (roleFilter === 'pending_coach') {
        if (!(u.role === 'coach' && u.coach_status === 'pending')) return false;
      } else if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.account_status !== statusFilter) return false;
      return true;
    });
  }, [data.users, q, roleFilter, statusFilter]);

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(id);
      window.setTimeout(() => setCopied((c) => (c === id ? null : c)), 1500);
    } catch {
      actions.toast('Could not copy the user ID');
    }
  };

  const totals = useMemo(
    () => ({
      all: data.users.length,
      active: data.users.filter((u) => u.account_status === 'active').length,
      suspended: data.users.filter((u) => u.account_status === 'suspended').length,
      pending: data.users.filter((u) => u.role === 'coach' && u.coach_status === 'pending').length,
    }),
    [data.users],
  );

  return (
    <>
      <div className="c-head">
        <div>
          <h1>User management</h1>
          <p>
            Every registered NILGOON account. Search, inspect activity, suspend or restore — role assignments live in{' '}
            <button className="link-btn" type="button" onClick={() => actions.navigate('/owner/roles')}>
              Role Management
            </button>
            <span>.</span>
          </p>
        </div>
        <div className="c-head-right">
          <span className="owner-count-chip">{filtered.length} of {totals.all} users</span>
        </div>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input
              type="search"
              placeholder="Search name, email, user ID, coach…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search users"
            />
          </div>
          <select
            className="c-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            aria-label="Filter by role"
          >
            <option value="all">All roles</option>
            <option value="athlete">Athlete</option>
            <option value="coach">Coach</option>
            <option value="admin">Admin</option>
            <option value="owner">Owner</option>
            <option value="pending_coach">Pending coach approval</option>
          </select>
          <select
            className="c-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter by account status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          {(q || roleFilter !== 'all' || statusFilter !== 'all') && (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                setQ('');
                setRoleFilter('all');
                setStatusFilter('all');
              }}
            >
              Clear
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="c-empty">
            <h3>No users match these filters</h3>
            <p>Try a different search, role or status.</p>
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>Full name / email</th>
                  <th>User ID</th>
                  <th>Registered</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Coach / assigned coach</th>
                  <th>Activity</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id} className="no-hover">
                    <td className="cell-person" data-label="User">
                      <UserCell user={u} />
                    </td>
                    <td data-label="User ID">
                      <span className="owner-id">
                        <code title={u.id}>{u.id.slice(0, 8)}…</code>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          onClick={() => copyId(u.id)}
                          aria-label={`Copy user ID for ${u.email}`}
                        >
                          <IconCopy size={12} />
                        </button>
                        {copied === u.id && <span className="copied">copied</span>}
                      </span>
                    </td>
                    <td data-label="Registered">{u.created_at.slice(0, 10)}</td>
                    <td data-label="Role">
                      <RoleBadge role={u.role} small />
                      {u.role === 'coach' && u.coach_status !== 'approved' && (
                        <div style={{ fontSize: 11, color: 'var(--moderate)', marginTop: 4 }}>coach: {u.coach_status}</div>
                      )}
                    </td>
                    <td data-label="Status">
                      <AccountStatusBadge status={u.account_status} />
                    </td>
                    <td data-label="Coach / assigned coach">
                      {u.role === 'coach' ? (
                        <span>
                          {u.athlete_count} connected swimmer{u.athlete_count === 1 ? '' : 's'}
                          {u.pending_invites > 0 ? ` · ${u.pending_invites} pending invite${u.pending_invites === 1 ? '' : 's'}` : ''}
                        </span>
                      ) : u.role === 'athlete' ? (
                        u.coaches ? (
                          <span>{u.coaches}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>No coach connected</span>
                        )
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td data-label="Activity">
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setActivityId(u.id)}>
                          View
                        </button>
                        {u.role !== 'owner' &&
                          (u.account_status === 'suspended' ? (
                            <button
                              className="btn btn-primary btn-sm"
                              type="button"
                              onClick={() => setStatusDialog({ user: u, target: 'active' })}
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              className="btn btn-danger btn-sm"
                              type="button"
                              onClick={() => setStatusDialog({ user: u, target: 'suspended' })}
                            >
                              Suspend
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="c-chart-note" style={{ marginTop: 8 }}>
          {totals.active} active · {totals.suspended} suspended · {totals.pending} pending coach request
          {totals.pending === 1 ? '' : 's'}. Suspended accounts keep their data; all reads and writes are blocked at the
          database until restored.
        </div>
      </div>

      {activityId && <UserActivityModal userId={activityId} users={data.users} onClose={() => setActivityId(null)} />}
      {statusDialog && (
        <AccountStatusDialog
          user={statusDialog.user}
          target={statusDialog.target}
          onClose={() => setStatusDialog(null)}
          onConfirm={() => actions.setStatus(statusDialog.user, statusDialog.target)}
        />
      )}
    </>
  );
}
