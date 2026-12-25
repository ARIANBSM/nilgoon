import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { OwnerUserRow } from '../../lib/ownerCloud';
import { AccountStatusBadge, AccountStatusDialog, RoleBadge, UserActivityModal, UserCell } from '../../components/owner/parts';
import { IconSearch, IconCopy } from '../../components/icons';
type RoleFilter = 'all' | 'athlete' | 'coach' | 'admin' | 'owner' | 'pending_coach';
type StatusFilter = 'all' | 'active' | 'suspended';
export function OwnerUsers({
  data,
  actions
}: {
  data: OwnerData;
  actions: OwnerActions;
}) {
  useLang();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [activityId, setActivityId] = useState<string | null>(null);
  const [statusDialog, setStatusDialog] = useState<{
    user: OwnerUserRow;
    target: 'active' | 'suspended';
  } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.users.filter(u => {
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
      window.setTimeout(() => setCopied(c => c === id ? null : c), 1500);
    } catch {
      actions.toast(i18t('Could not copy the user ID'));
    }
  };
  const totals = useMemo(() => ({
    all: data.users.length,
    active: data.users.filter(u => u.account_status === 'active').length,
    suspended: data.users.filter(u => u.account_status === 'suspended').length,
    pending: data.users.filter(u => u.role === 'coach' && u.coach_status === 'pending').length
  }), [data.users]);
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("User management")}</h1>
          <p>{i18t("Every registered NILGOON account. Search, inspect activity, suspend or restore — role assignments live in")}{' '}
            <button className="link-btn" type="button" onClick={() => actions.navigate('/owner/roles')}>{i18t("Role Management")}</button>
            <span>.</span>
          </p>
        </div>
        <div className="c-head-right">
          <span className="owner-count-chip">{filtered.length} {i18t("of")} {totals.all} {i18t("users")}</span>
        </div>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input type="search" placeholder={i18t("Search name, email, user ID, coach…")} value={q} onChange={e => setQ(e.target.value)} aria-label={i18t("Search users")} />
          </div>
          <select className="c-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value as RoleFilter)} aria-label={i18t("Filter by role")}>
            <option value="all">{i18t("All roles")}</option>
            <option value="athlete">{i18t("Athlete")}</option>
            <option value="coach">{i18t("Coach")}</option>
            <option value="admin">{i18t("Admin")}</option>
            <option value="owner">{i18t("Owner")}</option>
            <option value="pending_coach">{i18t("Pending coach approval")}</option>
          </select>
          <select className="c-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value as StatusFilter)} aria-label={i18t("Filter by account status")}>
            <option value="all">{i18t("All statuses")}</option>
            <option value="active">{i18t("Active")}</option>
            <option value="suspended">{i18t("Suspended")}</option>
          </select>
          {(q || roleFilter !== 'all' || statusFilter !== 'all') && <button className="btn btn-ghost btn-sm" type="button" onClick={() => {
          setQ('');
          setRoleFilter('all');
          setStatusFilter('all');
        }}>{i18t("Clear")}</button>}
        </div>

        {filtered.length === 0 ? <div className="c-empty">
            <h3>{i18t("No users match these filters")}</h3>
            <p>{i18t("Try a different search, role or status.")}</p>
          </div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive">
              <thead>
                <tr>
                  <th>{i18t("Full name / email")}</th>
                  <th>{i18t("User ID")}</th>
                  <th>{i18t("Registered")}</th>
                  <th>{i18t("Role")}</th>
                  <th>{i18t("Status")}</th>
                  <th>{i18t("Coach / assigned coach")}</th>
                  <th>{i18t("Activity")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => <tr key={u.id} className="no-hover">
                    <td className="cell-person" data-label={i18t("User")}>
                      <UserCell user={u} />
                    </td>
                    <td data-label={i18t("User ID")}>
                      <span className="owner-id">
                        <code title={u.id}>{u.id.slice(0, 8)}…</code>
                        <button type="button" className="icon-btn" style={{
                    width: 26,
                    height: 26
                  }} onClick={() => copyId(u.id)} aria-label={i18t('Copy user ID for {email}', { email: u.email })}>
                          <IconCopy size={12} />
                        </button>
                        {copied === u.id && <span className="copied">{i18t("copied")}</span>}
                      </span>
                    </td>
                    <td data-label={i18t("Registered")}>{u.created_at.slice(0, 10)}</td>
                    <td data-label={i18t("Role")}>
                      <RoleBadge role={u.role} small />
                      {u.role === 'coach' && u.coach_status !== 'approved' && <div style={{
                  fontSize: 11,
                  color: 'var(--moderate)',
                  marginTop: 4
                }}>{i18t("coach:")} {u.coach_status}</div>}
                    </td>
                    <td data-label={i18t("Status")}>
                      <AccountStatusBadge status={u.account_status} />
                    </td>
                    <td data-label={i18t("Coach / assigned coach")}>
                      {u.role === 'coach' ? <span>
                          {u.athlete_count} {i18t("connected swimmer")}{u.athlete_count === 1 ? '' : 's'}
                          {u.pending_invites > 0 ? ` · ${i18t('{n} pending invite', { n: u.pending_invites })}${u.pending_invites === 1 ? '' : 's'}` : ''}
                        </span> : u.role === 'athlete' ? u.coaches ? <span>{u.coaches}</span> : <span style={{
                  color: 'var(--text-muted)'
                }}>{i18t("No coach connected")}</span> : <span style={{
                  color: 'var(--text-muted)'
                }}>—</span>}
                    </td>
                    <td data-label={i18t("Activity")}>
                      <div style={{
                  display: 'flex',
                  gap: 6,
                  justifyContent: 'flex-end',
                  flexWrap: 'wrap'
                }}>
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setActivityId(u.id)}>{i18t("View")}</button>
                        {u.role !== 'owner' && (u.account_status === 'suspended' ? <button className="btn btn-primary btn-sm" type="button" onClick={() => setStatusDialog({
                    user: u,
                    target: 'active'
                  })}>{i18t("Restore")}</button> : <button className="btn btn-danger btn-sm" type="button" onClick={() => setStatusDialog({
                    user: u,
                    target: 'suspended'
                  })}>{i18t("Suspend")}</button>)}
                      </div>
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
        <div className="c-chart-note" style={{
        marginTop: 8
      }}>
          {totals.active} {i18t("active ·")} {totals.suspended} {i18t("suspended ·")} {totals.pending}{' '}{i18t("pending coach request")}{totals.pending === 1 ? '' : 's'}{i18t(". Suspended accounts keep their data; all reads and writes are blocked at the database until restored.")}</div>
      </div>

      {activityId && <UserActivityModal userId={activityId} users={data.users} onClose={() => setActivityId(null)} />}
      {statusDialog && <AccountStatusDialog user={statusDialog.user} target={statusDialog.target} onClose={() => setStatusDialog(null)} onConfirm={() => actions.setStatus(statusDialog.user, statusDialog.target)} />}
    </>;
}
