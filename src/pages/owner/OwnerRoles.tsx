import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import { RoleBadge, RoleChangeDialog, UserCell } from '../../components/owner/parts';
import { IconSearch, IconShield } from '../../components/icons';

type TargetRole = 'athlete' | 'coach' | 'admin';

export function OwnerRoles({ data, actions }: { data: OwnerData; actions: OwnerActions }) {
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'athlete' | 'coach' | 'admin'>('all');
  const [pending, setPending] = useState<{ user: OwnerUserRow; role: TargetRole } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, TargetRole>>({});

  const counts = useMemo(
    () => ({
      athlete: data.users.filter((u) => u.role === 'athlete').length,
      coach: data.users.filter((u) => u.role === 'coach').length,
      admin: data.users.filter((u) => u.role === 'admin').length,
      owner: data.users.filter((u) => u.role === 'owner').length,
      pending: data.users.filter((u) => u.role === 'coach' && u.coach_status === 'pending').length,
    }),
    [data.users],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.users
      .filter((u) => {
        if (needle && !`${u.full_name} ${u.email} ${u.id}`.toLowerCase().includes(needle)) return false;
        if (roleFilter === 'athlete') return u.role === 'athlete';
        if (roleFilter === 'coach') return u.role === 'coach';
        if (roleFilter === 'admin') return u.role === 'admin';
        return true;
      })
      .sort((a, b) => {
        const rank = (u: OwnerUserRow) => (u.role === 'owner' ? 0 : u.role === 'coach' && u.coach_status === 'pending' ? 1 : u.role === 'admin' ? 2 : u.role === 'coach' ? 3 : 4);
        return rank(a) - rank(b) || (a.full_name || a.email).localeCompare(b.full_name || b.email);
      });
  }, [data.users, q, roleFilter]);

  const targetFor = (u: OwnerUserRow): TargetRole => drafts[u.id] ?? (u.role === 'owner' ? 'athlete' : (u.role as TargetRole));

  const openDialog = (u: OwnerUserRow) => {
    if (u.role === 'owner') return;
    const target = targetFor(u);
    if (target === u.role && !(u.role === 'coach' && u.coach_status !== 'approved')) return;
    setPending({ user: u, role: target });
  };

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Role management</h1>
          <p>
            Central place where you decide who is an Athlete, Coach or Admin. Changes are confirmed, applied
            immediately, and recorded in the audit log with who changed what and when.
          </p>
        </div>
      </div>

      <div className="cstat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="cstat">
          <div className="cstat-label">Athletes</div>
          <div className="cstat-value">{counts.athlete}</div>
          <div className="cstat-sub">default role</div>
        </div>
        <div className="cstat">
          <div className="cstat-label">Coaches</div>
          <div className="cstat-value" style={{ color: 'var(--cyan-400)' }}>
            {counts.coach}
          </div>
          <div className="cstat-sub">{counts.pending} pending approval</div>
        </div>
        <div className="cstat">
          <div className="cstat-label">Admins</div>
          <div className="cstat-value" style={{ color: 'var(--moderate)' }}>
            {counts.admin}
          </div>
          <div className="cstat-sub">read-only console</div>
        </div>
        <div className="cstat">
          <div className="cstat-label">Owner</div>
          <div className="cstat-value" style={{ color: 'var(--violet-400)' }}>
            {counts.owner}
          </div>
          <div className="cstat-sub">fixed by migration</div>
        </div>
      </div>

      <div className="c-notice owner-notice">
        <IconShield size={16} />
        <span>
          <b>Owner role is locked.</b> It is set only by a trusted database migration and protected by a unique index
          and trigger. No API request, admin action or browser storage change can create another Owner or alter this one.
        </span>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input
              type="search"
              placeholder="Search name, email, user ID…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search users for role management"
            />
          </div>
          <div className="segmented" role="tablist" aria-label="Filter by role">
            {(['all', 'athlete', 'coach', 'admin'] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={roleFilter === r}
                className={roleFilter === r ? 'active' : ''}
                onClick={() => setRoleFilter(r)}
              >
                {r === 'all' ? 'All' : r === 'athlete' ? 'Athletes' : r === 'coach' ? 'Coaches' : 'Admins'}
              </button>
            ))}
          </div>
          <span className="owner-count-chip">{rows.length} shown</span>
        </div>

        {rows.length === 0 ? (
          <div className="c-empty">
            <h3>No users match</h3>
          </div>
        ) : (
          <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Current role</th>
                  <th>Last role change</th>
                  <th>New role</th>
                  <th aria-label="Apply" />
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => {
                  const isOwner = u.role === 'owner';
                  const pendingApproval = u.role === 'coach' && u.coach_status !== 'approved';
                  const target = targetFor(u);
                  const enabled = !isOwner && (target !== u.role || pendingApproval);
                  return (
                    <tr key={u.id} className="no-hover">
                      <td className="cell-person" data-label="User">
                        <UserCell user={u} />
                      </td>
                      <td data-label="Current role">
                        <RoleBadge role={u.role} />
                        {pendingApproval && (
                          <div style={{ fontSize: 11, color: 'var(--moderate)', marginTop: 4 }}>
                            Coach access pending Owner approval
                          </div>
                        )}
                        {isOwner && (
                          <div style={{ fontSize: 11, color: 'var(--violet-400)', marginTop: 4 }}>
                            Protected — non-transferable
                          </div>
                        )}
                      </td>
                      <td data-label="Last role change">
                        {u.role_updated_at ? (
                          <>
                            {new Date(u.role_updated_at).toLocaleDateString()}
                            <span style={{ color: 'var(--text-muted)' }}>
                              {' '}
                              by {u.role_updated_by_email ?? 'system'}
                            </span>
                          </>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td data-label="New role">
                        {isOwner ? (
                          <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Locked</span>
                        ) : (
                          <select
                            className="c-select sm"
                            value={target}
                            aria-label={`New role for ${u.email}`}
                            onChange={(e) => setDrafts((d) => ({ ...d, [u.id]: e.target.value as TargetRole }))}
                          >
                            <option value="athlete">Athlete</option>
                            <option value="coach">Coach</option>
                            <option value="admin">Admin</option>
                          </select>
                        )}
                      </td>
                      <td className="cell-actions" data-label="">
                        {!isOwner && (
                          <button
                            className="btn btn-primary btn-sm"
                            type="button"
                            disabled={!enabled}
                            onClick={() => openDialog(u)}
                          >
                            {pendingApproval && target === 'coach' ? 'Approve' : 'Change role'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="c-chart-note" style={{ marginTop: 8 }}>
          Assigning Coach makes the Coach Dashboard available immediately. Changing a Coach back to Athlete revokes that
          access immediately. Data is never deleted by a role change.
        </div>
      </div>

      {pending && (
        <RoleChangeDialog
          user={pending.user}
          newRole={pending.role}
          onClose={() => {
            setPending(null);
          }}
          onConfirm={async () => {
            const err = await actions.setRole(pending.user, pending.role);
            if (!err) setDrafts((d) => {
              const next = { ...d };
              delete next[pending.user.id];
              return next;
            });
            return err;
          }}
        />
      )}
    </>
  );
}
