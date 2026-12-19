import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import {
  AccountStatusBadge,
  RoleBadge,
  RoleChangeDialog,
  UserActivityModal,
} from '../../components/owner/parts';
import { AdminAccessCodes } from './AdminAccessCodes';

export function OwnerAdmins({ data, actions }: { data: OwnerData; actions: OwnerActions }) {
  const [activityId, setActivityId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ user: OwnerUserRow; role: 'athlete' | 'admin' } | null>(null);
  const [promoteId, setPromoteId] = useState('');

  const admins = useMemo(() => data.users.filter((u) => u.role === 'admin'), [data.users]);
  const candidates = useMemo(
    () =>
      data.users
        .filter((u) => u.role === 'athlete' || u.role === 'coach')
        .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)),
    [data.users],
  );

  const promoteTarget = candidates.find((c) => c.id === promoteId) ?? null;

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Admin management</h1>
          <p>
            Admins get a read-only account directory. They cannot change roles, suspend accounts, read coach notes or
            open the audit log — and they never receive Owner privileges.
          </p>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Administrators ({admins.length})</h2>
            <div className="sub">Accounts with access to the read-only Admin console</div>
          </div>
        </div>
        {admins.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
            No administrators yet.
          </div>
        ) : (
          <div className="alert-list">
            {admins.map((u) => (
              <div key={u.id} className="alert-card" style={{ ['--ac' as string]: 'var(--amber-400)' }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {u.full_name || '(no name)'}
                    <RoleBadge role="admin" small />
                    <AccountStatusBadge status={u.account_status} />
                  </div>
                  <div className="alert-meta">
                    {u.email} · {u.id}
                  </div>
                  <div className="alert-meta">
                    Admin since {u.role_updated_at ? new Date(u.role_updated_at).toLocaleString() : '—'}
                    {u.role_updated_by_email ? ` · assigned by ${u.role_updated_by_email}` : ''}
                  </div>
                </div>
                <div className="alert-actions" style={{ flexDirection: 'row' }}>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setActivityId(u.id)}>
                    Activity
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={() => setDialog({ user: u, role: 'athlete' })}
                  >
                    Remove admin role
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <AdminAccessCodes
        codes={data.adminCodes ?? []}
        onCreate={actions.createAdminCode}
        onRevoke={actions.revokeAdminCode}
        toast={actions.toast}
      />

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Assign an administrator</h2>
            <div className="sub">Promote an existing Athlete or Coach account to the read-only Admin role</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 260px', maxWidth: 380 }}>
            <label className="c-label" htmlFor="promote-admin">
              Account
            </label>
            <select
              id="promote-admin"
              className="c-select"
              style={{ width: '100%' }}
              value={promoteId}
              onChange={(e) => setPromoteId(e.target.value)}
            >
              <option value="">Choose an account…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name || '(no name)'} — {c.email} ({c.role})
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn btn-primary"
            type="button"
            disabled={!promoteTarget}
            onClick={() => promoteTarget && setDialog({ user: promoteTarget, role: 'admin' })}
          >
            Assign Admin role
          </button>
        </div>
      </section>

      {activityId && <UserActivityModal userId={activityId} users={data.users} onClose={() => setActivityId(null)} />}
      {dialog && (
        <RoleChangeDialog
          user={dialog.user}
          newRole={dialog.role}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const err = await actions.setRole(dialog.user, dialog.role);
            if (!err) setPromoteId('');
            return err;
          }}
        />
      )}
    </>
  );
}
