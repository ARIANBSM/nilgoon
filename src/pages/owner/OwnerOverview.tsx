import { useMemo } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import { StatCard } from '../../components/coach/bits';
import { RoleBadge, UserCell } from '../../components/owner/parts';
import { ownerHash } from '../../lib/ownerNav';
import { todayISO } from '../../lib/utils';
import { IconArrowRight, IconRefresh, IconShield } from '../../components/icons';

function countByRole(users: OwnerUserRow[], role: string) {
  return users.filter((u) => u.role === role).length;
}

export function OwnerOverview({
  data,
  actions,
  pendingCoaches,
}: {
  data: OwnerData;
  actions: OwnerActions;
  pendingCoaches: OwnerUserRow[];
}) {
  const today = todayISO();
  const stats = useMemo(() => {
    const users = data.users;
    const activeConnections = users.reduce((a, u) => a + (u.role === 'coach' ? u.athlete_count : 0), 0);
    const checkinsToday = users.filter((u) => u.last_checkin === today).length;
    return {
      total: users.length,
      athletes: countByRole(users, 'athlete'),
      coaches: countByRole(users, 'coach'),
      admins: countByRole(users, 'admin'),
      owners: countByRole(users, 'owner'),
      suspended: users.filter((u) => u.account_status === 'suspended').length,
      activeConnections,
      checkinsToday,
      totalCheckins: users.reduce((a, u) => a + u.checkin_count, 0),
    };
  }, [data.users, today]);

  const recent = data.audit.slice(0, 8);
  const roleRows: { role: 'athlete' | 'coach' | 'admin' | 'owner'; n: number; color: string }[] = [
    { role: 'athlete', n: stats.athletes, color: 'var(--blue-400)' },
    { role: 'coach', n: stats.coaches, color: 'var(--cyan-400)' },
    { role: 'admin', n: stats.admins, color: 'var(--amber-400)' },
    { role: 'owner', n: stats.owners, color: 'var(--violet-400)' },
  ];

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Control center</h1>
          <p>
            Platform-wide view of accounts, roles and access. Every action here is Owner-only and enforced by database
            policies — not by this screen.
          </p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.refresh()}>
            <IconRefresh size={14} /> Refresh
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => actions.navigate(ownerHash('roles'))}>
            Manage roles
          </button>
        </div>
      </div>

      <div className="cstat-grid">
        <StatCard label="Total users" value={stats.total} sub="All registered accounts" />
        <StatCard label="Athletes" value={stats.athletes} sub="Default role" accent="var(--blue-400)" />
        <StatCard
          label="Coaches"
          value={stats.coaches}
          sub={pendingCoaches.length ? `${pendingCoaches.length} pending approval` : 'Owner-assigned only'}
          accent="var(--cyan-400)"
        />
        <StatCard label="Admins" value={stats.admins} sub="Read-only console" accent="var(--amber-400)" />
        <StatCard
          label="Suspended"
          value={stats.suspended}
          sub={stats.suspended ? 'Access blocked by RLS' : 'No suspended accounts'}
          accent={stats.suspended ? 'var(--attention)' : undefined}
        />
        <StatCard
          label="Connections"
          value={stats.activeConnections}
          sub="Approved coach ↔ swimmer links"
          onClick={() => actions.navigate(ownerHash('coaches'))}
          icon={<IconArrowRight size={14} />}
        />
      </div>

      <div className="owner-grid-2">
        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>Role distribution</h2>
              <div className="sub">Exactly one verified Owner account is allowed by the database</div>
            </div>
          </div>
          <div className="owner-role-bars">
            {roleRows.map((r) => {
              const pct = stats.total ? Math.round((r.n / stats.total) * 100) : 0;
              return (
                <div className="owner-role-bar" key={r.role}>
                  <div className="row">
                    <RoleBadge role={r.role} small />
                    <span className="n">{r.n}</span>
                    <span className="pct">{pct}%</span>
                  </div>
                  <div className="bar" style={{ height: 7 }}>
                    <span style={{ width: `${pct}%`, background: r.color }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="owner-kpi-row">
            <div>
              <div className="k">Check-ins today</div>
              <div className="v">{stats.checkinsToday}</div>
            </div>
            <div>
              <div className="k">Total check-ins on file</div>
              <div className="v">{stats.totalCheckins}</div>
            </div>
            <div>
              <div className="k">Pending coach approvals</div>
              <div className="v">{pendingCoaches.length}</div>
            </div>
          </div>
        </section>

        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>Pending coach approvals</h2>
              <div className="sub">Accounts that requested coach access at signup</div>
            </div>
            <div className="spacer" />
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('coaches'))}>
              Open coach management
            </button>
          </div>
          {pendingCoaches.length === 0 ? (
            <div className="c-empty" style={{ padding: 22 }}>
              No pending coach requests.
            </div>
          ) : (
            <div className="alert-list">
              {pendingCoaches.map((u) => (
                <div key={u.id} className="alert-card" style={{ ['--ac' as string]: 'var(--moderate)' }}>
                  <div className="alert-main">
                    <div className="alert-title">{u.full_name || '(no name)'}</div>
                    <div className="alert-meta">{u.email}</div>
                  </div>
                  <div className="alert-actions">
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={() => actions.navigate(ownerHash('coaches'))}
                    >
                      Review
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Recent security activity</h2>
            <div className="sub">Latest entries from the append-only audit log</div>
          </div>
          <div className="spacer" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('audit'))}>
            Open audit logs <IconArrowRight size={13} />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="c-empty" style={{ padding: 22 }}>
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
                  <th>Previous → new</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((a) => (
                  <tr key={a.id} className="no-hover">
                    <td data-label="When">{new Date(a.created_at).toLocaleString()}</td>
                    <td data-label="Actor">{a.actor_email ?? a.actor_id?.slice(0, 8) ?? 'system'}</td>
                    <td data-label="Action">
                      <code style={{ fontSize: 11 }}>{a.action}</code>
                    </td>
                    <td data-label="Previous → new">
                      {a.previous_state || '—'} → {a.new_state || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="c-notice owner-notice">
        <IconShield size={16} />
        <span>
          <b>Owner authority.</b> Only this verified Owner account can assign Athlete, Coach or Admin roles. The Owner
          role itself is fixed by a trusted database migration and cannot be created, changed or suspended through any
          API, admin console or browser request.
        </span>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>Latest accounts</h2>
            <div className="sub">Newest registrations</div>
          </div>
          <div className="spacer" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('users'))}>
            All users
          </button>
        </div>
        <div className="alert-list">
          {data.users.slice(0, 5).map((u) => (
            <div key={u.id} className="group-member" style={{ padding: '8px 0' }}>
              <span className="cell-person" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <UserCell user={u} size={28} />
              </span>
              <RoleBadge role={u.role} small />
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {new Date(u.created_at).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
