import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import {
  AccountStatusBadge,
  RoleChangeDialog,
  UserActivityModal,
  UserCell,
} from '../../components/owner/parts';
import { IconCheck } from '../../components/icons';

export function OwnerCoaches({ data, actions }: { data: OwnerData; actions: OwnerActions }) {
  const [activityId, setActivityId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ user: OwnerUserRow; role: 'athlete' | 'coach' } | null>(null);

  const pending = useMemo(
    () => data.users.filter((u) => u.role === 'coach' && u.coach_status === 'pending'),
    [data.users],
  );
  const coaches = useMemo(
    () =>
      data.users
        .filter((u) => u.role === 'coach' && u.coach_status === 'approved')
        .sort((a, b) => b.athlete_count - a.athlete_count || (a.full_name || a.email).localeCompare(b.full_name || b.email)),
    [data.users],
  );

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Coach management</h1>
          <p>
            Coach Dashboard access exists only for accounts you approve here. A coach can see only swimmers who
            approved a connection, and can never edit or delete athlete submissions.
          </p>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Pending coach requests ({pending.length})</h2>
            <div className="sub">
              These accounts chose “Coach” at signup. They have no coach access until you approve them.
            </div>
          </div>
        </div>
        {pending.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
            No pending coach requests.
          </div>
        ) : (
          <div className="alert-list">
            {pending.map((u) => (
              <div key={u.id} className="alert-card" style={{ ['--ac' as string]: 'var(--moderate)' }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {u.full_name || '(no name)'}
                    <span className="pill moderate pill-sm">Coach request</span>
                  </div>
                  <div className="alert-meta">
                    {u.email} · registered {u.created_at.slice(0, 10)}
                  </div>
                </div>
                <div className="alert-actions" style={{ flexDirection: 'row' }}>
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    onClick={() => setDialog({ user: u, role: 'coach' })}
                  >
                    <IconCheck size={13} /> Approve
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => setDialog({ user: u, role: 'athlete' })}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Approved coaches ({coaches.length})</h2>
            <div className="sub">Only these accounts can open the Coach Dashboard</div>
          </div>
        </div>
        {coaches.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
            No approved coaches yet. Assign the Coach role from Role Management, or approve a request above.
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>Coach</th>
                  <th>Status</th>
                  <th>Connected swimmers</th>
                  <th>Pending invitations</th>
                  <th>Approved</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {coaches.map((u) => (
                  <tr key={u.id} className="no-hover">
                    <td className="cell-person" data-label="Coach">
                      <UserCell user={u} />
                    </td>
                    <td data-label="Status">
                      <AccountStatusBadge status={u.account_status} />
                    </td>
                    <td data-label="Connected swimmers">
                      <b>{u.athlete_count}</b>
                      <span style={{ color: 'var(--text-muted)' }}> · {u.coach_count > 0 ? `${u.athlete_count} active` : 'none yet'}</span>
                    </td>
                    <td data-label="Pending invitations">{u.pending_invites}</td>
                    <td data-label="Approved">
                      {u.role_updated_at ? new Date(u.role_updated_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="cell-actions" data-label="">
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setActivityId(u.id)}>
                          Activity
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          type="button"
                          onClick={() => setDialog({ user: u, role: 'athlete' })}
                        >
                          Remove coach role
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="c-chart-note" style={{ marginTop: 8 }}>
          Removing the Coach role immediately closes the Coach Dashboard and all swimmer data for that account. Notes,
          groups, invitations and connection records are preserved, not deleted.
        </div>
      </section>

      {activityId && <UserActivityModal userId={activityId} users={data.users} onClose={() => setActivityId(null)} />}
      {dialog && (
        <RoleChangeDialog
          user={dialog.user}
          newRole={dialog.role}
          onClose={() => setDialog(null)}
          onConfirm={() => actions.setRole(dialog.user, dialog.role)}
        />
      )}
    </>
  );
}
