import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from '../../lib/i18n/core';
import { useEffect, useState } from 'react';
import type { OwnerActivity, OwnerUserRow } from '../../lib/ownerCloud';
import { ownerUserActivity } from '../../lib/ownerCloud';
import type { AppRole } from '../../lib/roles';
import { Avatar, Modal } from '../coach/bits';
import { initials } from '../../lib/coachInsights';
import { IconShield, IconCheck } from '../icons';
export const ROLE_LABEL: Record<AppRole, string> = {
  athlete: 'Athlete',
  coach: 'Coach',
  admin: 'Admin',
  owner: 'Owner'
};
export function RoleBadge({
  role,
  small
}: {
  role: AppRole;
  small?: boolean;
}) {
  useLang();
  return <span className={`pill role-${role}${small ? ' pill-sm' : ''}`}>
      {role === 'owner' && <IconShield size={10} />}
      {i18t(ROLE_LABEL[role] ?? role)}
    </span>;
}
export function AccountStatusBadge({
  status
}: {
  status: string;
}) {
  useLang();
  const suspended = status === 'suspended';
  return <span className={`pill ${suspended ? 'attention' : 'good'} pill-sm`}>
      {suspended ? i18t('Suspended') : i18t('Active')}
    </span>;
}
export function CoachStatusBadge({
  user
}: {
  user: OwnerUserRow;
}) {
  useLang();
  if (user.role !== 'coach') return <span style={{
    color: 'var(--text-muted)'
  }}>—</span>;
  if (user.coach_status === 'approved') return <span className="pill good pill-sm">{i18t("Approved")}</span>;
  if (user.coach_status === 'pending') return <span className="pill moderate pill-sm">{i18t("Pending owner approval")}</span>;
  return <span className="pill none pill-sm">{i18t(user.coach_status === 'none' ? 'Not requested' : user.coach_status === 'rejected' ? 'Rejected' : user.coach_status)}</span>;
}
export function UserCell({
  user,
  size = 34
}: {
  user: {
    full_name: string;
    email: string;
  };
  size?: number;
}) {
  useLang();
  const name = user.full_name || user.email;
  return <>
      <Avatar name={name} initials={initials(name)} size={size} />
      <div style={{
      minWidth: 0
    }}>
        <div className="nm">{user.full_name || i18t('(no name)')}</div>
        <div className="sub">{user.email}</div>
      </div>
    </>;
}
export const ROLE_CONSEQUENCE: Record<'athlete' | 'coach' | 'admin', string> = {
  athlete: 'Athlete access only: personal dashboard, Morning Check-ins, Readiness Score and training log. Any coach-dashboard or admin access is revoked immediately. Historical data and coach connections are kept but are not readable by this account.',
  coach: 'Coach Dashboard access is granted immediately. The coach can monitor only swimmers who explicitly approved a connection, and can never edit or delete their submissions. Historical data is preserved.',
  admin: 'Grants the read-only Admin console (account directory only). Admins cannot change roles, suspend accounts, read coach notes, or see audit logs — those remain Owner-only.'
};

/** Confirmation dialog for any sensitive role change. */
export function RoleChangeDialog({
  user,
  newRole,
  onClose,
  onConfirm
}: {
  user: OwnerUserRow;
  newRole: 'athlete' | 'coach' | 'admin';
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
}) {
  useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const approvingCoach = newRole === 'coach' && user.role === 'coach' && user.coach_status !== 'approved';
  const to = i18t(approvingCoach ? 'Coach (approved)' : ROLE_LABEL[newRole]);
  return <Modal title={i18t("Confirm role change")} sub={i18t("This takes effect immediately and is recorded in the audit log.")} onClose={onClose} footer={<>
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>{i18t("Cancel")}</button>
          <div className="spacer" />
          <button className="btn btn-primary" type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      setError(null);
      const err = await onConfirm();
      setBusy(false);
      if (err) setError(err);else onClose();
    }}>
            {busy ? i18t('Applying…') : approvingCoach ? i18t('Approve coach') : i18t('Change to {role}', { role: to })}
          </button>
        </>}>
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14
    }}>
        <Avatar name={user.full_name || user.email} initials={initials(user.full_name || user.email)} size={40} />
        <div>
          <div style={{
          fontWeight: 700
        }}>{user.full_name || i18t('(no name)')}</div>
          <div style={{
          fontSize: 12.5,
          color: 'var(--text-muted)'
        }}>{user.email}</div>
        </div>
      </div>
      <div className="role-change-row">
        <RoleBadge role={user.role} />
        <span className="arrow">→</span>
        <span className={`pill role-${newRole}`}>{to}</span>
      </div>
      <div className="c-notice" style={{
      marginTop: 14
    }}>
        <span>{i18t(approvingCoach ? ROLE_CONSEQUENCE.coach : ROLE_CONSEQUENCE[newRole])}</span>
      </div>
      {newRole === 'athlete' && user.role === 'coach' && <div className="c-notice warn" style={{
      marginTop: 10
    }}>
          <span>{i18t("Removing Coach privileges immediately closes the Coach Dashboard and all swimmer data for this account. No athlete records, notes or connections are deleted.")}</span>
        </div>}
      {error && <div className="auth-banner err" role="alert" style={{
      marginTop: 12
    }}>
          {error}
        </div>}
      <div style={{
      height: 10
    }} />
    </Modal>;
}

/** Confirmation dialog for suspend / restore. */
export function AccountStatusDialog({
  user,
  target,
  onClose,
  onConfirm
}: {
  user: OwnerUserRow;
  target: 'active' | 'suspended';
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
}) {
  useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suspend = target === 'suspended';
  return <Modal title={suspend ? i18t('Suspend account') : i18t('Restore account')} sub={suspend ? i18t('Access is blocked immediately at the database level.') : i18t('The account regains its previous role privileges.')} onClose={onClose} footer={<>
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>{i18t("Cancel")}</button>
          <div className="spacer" />
          <button className={`btn ${suspend ? 'btn-danger' : 'btn-primary'}`} type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      setError(null);
      const err = await onConfirm();
      setBusy(false);
      if (err) setError(err);else onClose();
    }}>
            {busy ? i18t('Applying…') : suspend ? i18t('Suspend account') : i18t('Restore account')}
          </button>
        </>}>
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10
    }}>
        <Avatar name={user.full_name || user.email} initials={initials(user.full_name || user.email)} size={40} />
        <div>
          <div style={{
          fontWeight: 700
        }}>{user.full_name || i18t('(no name)')}</div>
          <div style={{
          fontSize: 12.5,
          color: 'var(--text-muted)'
        }}>
            {user.email} · <RoleBadge role={user.role} small />
          </div>
        </div>
      </div>
      <div className={`c-notice${suspend ? ' warn' : ''}`} style={{
      marginTop: 14
    }}>
        <span>
          {suspend ? i18t('The account keeps its role and all historical data, but every read/write is blocked by database policy (including direct API requests) until restored. It cannot sign in to any dashboard, coach area or admin console.') : i18t('The account is reactivated with its existing role and data. Access returns on the next request.')}
        </span>
      </div>
      {error && <div className="auth-banner err" role="alert" style={{
      marginTop: 12
    }}>
          {error}
        </div>}
      <div style={{
      height: 10
    }} />
    </Modal>;
}

/** Owner-only: inspect an account's activity (counts, connections, recent audit). */
export function UserActivityModal({
  userId,
  users,
  onClose
}: {
  userId: string;
  users: OwnerUserRow[];
  onClose: () => void;
}) {
  useLang();
  const [data, setData] = useState<OwnerActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const row = users.find(u => u.id === userId);
  useEffect(() => {
    let alive = true;
    ownerUserActivity(userId).then(d => alive && setData(d)).catch(e => alive && setError(e instanceof Error ? e.message : i18t('Could not load activity')));
    return () => {
      alive = false;
    };
  }, [userId]);
  return <Modal title={i18t("Account activity")} sub={row ? `${row.full_name || i18t('(no name)')} · ${row.email}` : userId} onClose={onClose} wide>
      {error && <div className="auth-banner err">{error}</div>}
      {!data && !error && <div className="c-chart-note">{i18t("Loading activity…")}</div>}
      {data && <>
          <div className="owner-activity-head">
            <div>
              <div className="k">{i18t("Account ID")}</div>
              <code style={{
            fontSize: 12
          }}>{data.user.id}</code>
            </div>
            <div>
              <div className="k">{i18t("Role")}</div>
              <RoleBadge role={data.user.role as AppRole} />
            </div>
            <div>
              <div className="k">{i18t("Status")}</div>
              <AccountStatusBadge status={data.user.account_status} />
            </div>
            <div>
              <div className="k">{i18t("Registered")}</div>
              <div className="v">{new Date(data.user.created_at).toLocaleDateString(localeFor(getLang()))}</div>
            </div>
            <div>
              <div className="k">{i18t("Coach review")}</div>
              <div className="v">{data.user.role === 'coach' ? data.user.coach_status : '—'}</div>
            </div>
          </div>

          <div className="cstat-grid" style={{
        gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
        marginTop: 14
      }}>
            <div className="cstat">
              <div className="cstat-label">{i18t("Morning Check-ins")}</div>
              <div className="cstat-value">{data.counts.checkins}</div>
              <div className="cstat-sub">{data.last_checkin ? i18t('last {date}', { date: data.last_checkin }) : i18t('never')}</div>
            </div>
            <div className="cstat">
              <div className="cstat-label">{i18t("Training sessions")}</div>
              <div className="cstat-value">{data.counts.sessions}</div>
              <div className="cstat-sub">{data.last_session ? i18t('last {date}', { date: data.last_session }) : i18t('never')}</div>
            </div>
            <div className="cstat">
              <div className="cstat-label">{i18t("Active connections")}</div>
              <div className="cstat-value">{data.counts.connections_active}</div>
              <div className="cstat-sub">{i18t("coach ↔ swimmer")}</div>
            </div>
            <div className="cstat">
              <div className="cstat-label">{i18t("Coach notes")}</div>
              <div className="cstat-value">{data.counts.notes_written}</div>
              <div className="cstat-sub">{i18t("written as coach")}</div>
            </div>
            <div className="cstat">
              <div className="cstat-label">{i18t("Invitations")}</div>
              <div className="cstat-value">{data.counts.invitations}</div>
              <div className="cstat-sub">{i18t("created as coach")}</div>
            </div>
          </div>

          <h4 style={{
        margin: '18px 0 8px'
      }}>{i18t("Connections")}</h4>
          {data.connections.length === 0 ? <div className="c-chart-note">{i18t("No coach–swimmer connections.")}</div> : <div className="c-table-wrap cardify">
              <table className="ctable compact">
                <thead>
                  <tr>
                    <th>{i18t("Coach")}</th>
                    <th>{i18t("Swimmer")}</th>
                    <th>{i18t("Status")}</th>
                    <th>{i18t("Since")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.connections.map(c => <tr key={c.id} className="no-hover">
                      <td>{c.coach_name}</td>
                      <td>{c.athlete_name}</td>
                      <td>
                        <span className={`pill ${c.status === 'active' ? 'good' : 'none'} pill-sm`}>{c.status}</span>
                      </td>
                      <td>{new Date(c.connected_at).toLocaleDateString(localeFor(getLang()))}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>}

          <h4 style={{
        margin: '18px 0 8px'
      }}>{i18t("Recent audit events")}</h4>
          {data.recent_audit.length === 0 ? <div className="c-chart-note">{i18t("No audit events for this account yet.")}</div> : <div className="c-table-wrap cardify">
              <table className="ctable compact">
                <thead>
                  <tr>
                    <th>{i18t("When")}</th>
                    <th>{i18t("Action")}</th>
                    <th>{i18t("Actor")}</th>
                    <th>{i18t("Previous → new")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_audit.map(a => <tr key={a.id} className="no-hover">
                      <td>{new Date(a.created_at).toLocaleString(localeFor(getLang()))}</td>
                      <td>
                        <code style={{
                  fontSize: 11
                }}>{a.action}</code>
                      </td>
                      <td>{a.actor_email ?? a.actor_id?.slice(0, 8) ?? 'system'}</td>
                      <td>
                        {a.previous_state || '—'} → {a.new_state || '—'}
                      </td>
                    </tr>)}
                </tbody>
              </table>
            </div>}
          <div style={{
        height: 14
      }} />
        </>}
    </Modal>;
}
export function CheckIcon() {
  useLang();
  return <IconCheck size={14} />;
}
