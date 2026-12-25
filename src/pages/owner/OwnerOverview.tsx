import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from "../../lib/i18n/core";
import { useMemo } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import { StatCard } from '../../components/coach/bits';
import { RoleBadge, UserCell } from '../../components/owner/parts';
import { ownerHash } from '../../lib/ownerNav';
import { todayISO } from '../../lib/utils';
import { IconArrowRight, IconRefresh, IconShield } from '../../components/icons';
function countByRole(users: OwnerUserRow[], role: string) {
  return users.filter(u => u.role === role).length;
}
export function OwnerOverview({
  data,
  actions,
  pendingCoaches
}: {
  data: OwnerData;
  actions: OwnerActions;
  pendingCoaches: OwnerUserRow[];
}) {
  useLang();
  const today = todayISO();
  const stats = useMemo(() => {
    const users = data.users;
    const activeConnections = users.reduce((a, u) => a + (u.role === 'coach' ? u.athlete_count : 0), 0);
    const checkinsToday = users.filter(u => u.last_checkin === today).length;
    return {
      total: users.length,
      athletes: countByRole(users, 'athlete'),
      coaches: countByRole(users, 'coach'),
      admins: countByRole(users, 'admin'),
      owners: countByRole(users, 'owner'),
      suspended: users.filter(u => u.account_status === 'suspended').length,
      activeConnections,
      checkinsToday,
      totalCheckins: users.reduce((a, u) => a + u.checkin_count, 0)
    };
  }, [data.users, today]);
  const recent = data.audit.slice(0, 8);
  const roleRows: {
    role: 'athlete' | 'coach' | 'admin' | 'owner';
    n: number;
    color: string;
  }[] = [{
    role: 'athlete',
    n: stats.athletes,
    color: 'var(--blue-400)'
  }, {
    role: 'coach',
    n: stats.coaches,
    color: 'var(--cyan-400)'
  }, {
    role: 'admin',
    n: stats.admins,
    color: 'var(--amber-400)'
  }, {
    role: 'owner',
    n: stats.owners,
    color: 'var(--violet-400)'
  }];
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Control center")}</h1>
          <p>{i18t("Platform-wide view of accounts, roles and access. Every action here is Owner-only and enforced by database policies — not by this screen.")}</p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.refresh()}>
            <IconRefresh size={14} />{' '}{i18t("Refresh")}</button>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => actions.navigate(ownerHash('roles'))}>{i18t("Manage roles")}</button>
        </div>
      </div>

      <div className="cstat-grid">
        <StatCard label={i18t("Total users")} value={stats.total} sub={i18t("All registered accounts")} />
        <StatCard label={i18t("Athletes")} value={stats.athletes} sub={i18t("Default role")} accent="var(--blue-400)" />
        <StatCard label={i18t("Coaches")} value={stats.coaches} sub={pendingCoaches.length ? i18t('{n} pending approval', { n: pendingCoaches.length }) : i18t('Owner-assigned only')} accent="var(--cyan-400)" />
        <StatCard label={i18t("Admins")} value={stats.admins} sub={i18t("Read-only console")} accent="var(--amber-400)" />
        <StatCard label={i18t("Suspended")} value={stats.suspended} sub={stats.suspended ? i18t('Access blocked by RLS') : i18t('No suspended accounts')} accent={stats.suspended ? 'var(--attention)' : undefined} />
        <StatCard label={i18t("Connections")} value={stats.activeConnections} sub={i18t("Approved coach ↔ swimmer links")} onClick={() => actions.navigate(ownerHash('coaches'))} icon={<IconArrowRight size={14} />} />
      </div>

      <div className="owner-grid-2">
        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>{i18t("Role distribution")}</h2>
              <div className="sub">{i18t("Exactly one verified Owner account is allowed by the database")}</div>
            </div>
          </div>
          <div className="owner-role-bars">
            {roleRows.map(r => {
            const pct = stats.total ? Math.round(r.n / stats.total * 100) : 0;
            return <div className="owner-role-bar" key={r.role}>
                  <div className="row">
                    <RoleBadge role={r.role} small />
                    <span className="n">{r.n}</span>
                    <span className="pct">{pct}%</span>
                  </div>
                  <div className="bar" style={{
                height: 7
              }}>
                    <span style={{
                  width: `${pct}%`,
                  background: r.color
                }} />
                  </div>
                </div>;
          })}
          </div>
          <div className="owner-kpi-row">
            <div>
              <div className="k">{i18t("Check-ins today")}</div>
              <div className="v">{stats.checkinsToday}</div>
            </div>
            <div>
              <div className="k">{i18t("Total check-ins on file")}</div>
              <div className="v">{stats.totalCheckins}</div>
            </div>
            <div>
              <div className="k">{i18t("Pending coach approvals")}</div>
              <div className="v">{pendingCoaches.length}</div>
            </div>
          </div>
        </section>

        <section className="c-panel">
          <div className="c-panel-head">
            <div>
              <h2>{i18t("Pending coach approvals")}</h2>
              <div className="sub">{i18t("Accounts that requested coach access at signup")}</div>
            </div>
            <div className="spacer" />
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('coaches'))}>{i18t("Open coach management")}</button>
          </div>
          {pendingCoaches.length === 0 ? <div className="c-empty" style={{
          padding: 22
        }}>{i18t("No pending coach requests.")}</div> : <div className="alert-list">
              {pendingCoaches.map(u => <div key={u.id} className="alert-card" style={{
            ['--ac' as string]: 'var(--moderate)'
          }}>
                  <div className="alert-main">
                    <div className="alert-title">{u.full_name || i18t('(no name)')}</div>
                    <div className="alert-meta">{u.email}</div>
                  </div>
                  <div className="alert-actions">
                    <button className="btn btn-primary btn-sm" type="button" onClick={() => actions.navigate(ownerHash('coaches'))}>{i18t("Review")}</button>
                  </div>
                </div>)}
            </div>}
        </section>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Recent security activity")}</h2>
            <div className="sub">{i18t("Latest entries from the append-only audit log")}</div>
          </div>
          <div className="spacer" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('audit'))}>{i18t("Open audit logs")}{' '}<IconArrowRight size={13} />
          </button>
        </div>
        {recent.length === 0 ? <div className="c-empty" style={{
        padding: 22
      }}>{i18t("No audit entries yet.")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("When")}</th>
                  <th>{i18t("Actor")}</th>
                  <th>{i18t("Action")}</th>
                  <th>{i18t("Previous → new")}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(a => <tr key={a.id} className="no-hover">
                    <td data-label={i18t("When")}>{new Date(a.created_at).toLocaleString(localeFor(getLang()))}</td>
                    <td data-label={i18t("Actor")}>{a.actor_email ?? a.actor_id?.slice(0, 8) ?? 'system'}</td>
                    <td data-label={i18t("Action")}>
                      <code style={{
                  fontSize: 11
                }}>{a.action}</code>
                    </td>
                    <td data-label={i18t("Previous → new")}>
                      {a.previous_state || '—'} → {a.new_state || '—'}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
      </section>

      <div className="c-notice owner-notice">
        <IconShield size={16} />
        <span>
          <b>{i18t("Owner authority.")}</b>{' '}{i18t("Only this verified Owner account can assign Athlete, Coach or Admin roles. The Owner role itself is fixed by a trusted database migration and cannot be created, changed or suspended through any API, admin console or browser request.")}</span>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Latest accounts")}</h2>
            <div className="sub">{i18t("Newest registrations")}</div>
          </div>
          <div className="spacer" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.navigate(ownerHash('users'))}>{i18t("All users")}</button>
        </div>
        <div className="alert-list">
          {data.users.slice(0, 5).map(u => <div key={u.id} className="group-member" style={{
          padding: '8px 0'
        }}>
              <span className="cell-person" style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flex: 1,
            minWidth: 0
          }}>
                <UserCell user={u} size={28} />
              </span>
              <RoleBadge role={u.role} small />
              <span style={{
            fontSize: 11.5,
            color: 'var(--text-muted)'
          }}>
                {new Date(u.created_at).toLocaleDateString(localeFor(getLang()))}
              </span>
            </div>)}
        </div>
      </section>
    </>;
}
