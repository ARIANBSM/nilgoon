import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useEffect, useMemo, useState } from 'react';
import { adminListUsers, type AdminUserRow } from '../lib/ownerCloud';
import { Avatar } from '../components/coach/bits';
import { RoleBadge, AccountStatusBadge } from '../components/owner/parts';
import { initials } from '../lib/coachInsights';
import { IconSearch, IconShield } from '../components/icons';

/** Read-only administrative directory. No mutation exists in this screen. */
export function AdminConsole() {
  useLang();
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  useEffect(() => {
    adminListUsers().then(setRows).catch(e => setError(e instanceof Error ? e.message : i18t('Could not load accounts')));
  }, []);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter(r => {
      if (role !== 'all' && r.role !== role) return false;
      if (needle && !`${r.full_name} ${r.email} ${r.id}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, q, role]);
  const counts = useMemo(() => {
    const list = rows ?? [];
    return {
      total: list.length,
      athletes: list.filter(r => r.role === 'athlete').length,
      coaches: list.filter(r => r.role === 'coach').length,
      admins: list.filter(r => r.role === 'admin').length,
      suspended: list.filter(r => r.account_status === 'suspended').length
    };
  }, [rows]);
  return <div className="page" style={{
    display: 'flex',
    flexDirection: 'column',
    gap: 14
  }}>
      <div className="page-head">
        <div>
          <h1>{i18t("Admin console")}</h1>
          <p>{i18t("Read-only account directory for authorized administrators. Role changes, suspensions, audit logs and platform settings are exclusive to the website Owner.")}</p>
        </div>
      </div>

      <div className="c-notice">
        <IconShield size={16} />
        <span>
          <b>{i18t("Read-only.")}</b>{' '}{i18t("This console cannot modify any account. Requests to change roles or status are rejected by the database for Admin accounts.")}</span>
      </div>

      <section className="c-panel">
        <div className="cstat-grid" style={{
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
        marginBottom: 14
      }}>
          <div className="cstat">
            <div className="cstat-label">{i18t("Total users")}</div>
            <div className="cstat-value">{counts.total}</div>
          </div>
          <div className="cstat">
            <div className="cstat-label">{i18t("Athletes")}</div>
            <div className="cstat-value">{counts.athletes}</div>
          </div>
          <div className="cstat">
            <div className="cstat-label">{i18t("Coaches")}</div>
            <div className="cstat-value">{counts.coaches}</div>
          </div>
          <div className="cstat">
            <div className="cstat-label">{i18t("Admins")}</div>
            <div className="cstat-value">{counts.admins}</div>
          </div>
          <div className="cstat">
            <div className="cstat-label">{i18t("Suspended")}</div>
            <div className="cstat-value">{counts.suspended}</div>
          </div>
        </div>

        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input type="search" placeholder={i18t("Search name, email, user ID…")} value={q} onChange={e => setQ(e.target.value)} aria-label={i18t("Search accounts")} />
          </div>
          <select className="c-select" value={role} onChange={e => setRole(e.target.value)} aria-label={i18t("Filter by role")}>
            <option value="all">{i18t("All roles")}</option>
            <option value="athlete">{i18t("Athlete")}</option>
            <option value="coach">{i18t("Coach")}</option>
            <option value="admin">{i18t("Admin")}</option>
            <option value="owner">{i18t("Owner")}</option>
          </select>
          <span style={{
          fontSize: 12,
          color: 'var(--text-muted)'
        }}>{filtered.length} {i18t("shown")}</span>
        </div>

        {error ? <div className="auth-banner err">{error}</div> : rows === null ? <div className="c-chart-note">{i18t("Loading accounts…")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>{i18t("Account")}</th>
                  <th>{i18t("Role")}</th>
                  <th>{i18t("Status")}</th>
                  <th>{i18t("Joined")}</th>
                  <th>{i18t("Check-ins")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => <tr key={r.id} className="no-hover">
                    <td className="cell-person" data-label={i18t("Account")}>
                      <Avatar name={r.full_name || r.email} initials={initials(r.full_name || r.email)} size={32} />
                      <div style={{
                  minWidth: 0
                }}>
                        <div className="nm">{r.full_name || i18t('(no name)')}</div>
                        <div className="sub">{r.email}</div>
                      </div>
                    </td>
                    <td data-label={i18t("Role")}>
                      <RoleBadge role={r.role} small />
                    </td>
                    <td data-label={i18t("Status")}>
                      <AccountStatusBadge status={r.account_status} />
                    </td>
                    <td data-label={i18t("Joined")}>{r.created_at.slice(0, 10)}</td>
                    <td data-label={i18t("Check-ins")}>{r.checkin_count}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
      </section>
    </div>;
}
