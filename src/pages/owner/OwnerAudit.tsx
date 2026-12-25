import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from '../../lib/i18n/core';
import { useMemo, useState } from 'react';
import type { OwnerData } from '../../lib/ownerTypes';
import { IconSearch } from '../../components/icons';
type Category = 'all' | 'roles' | 'coaches' | 'admins' | 'accounts' | 'settings' | 'connections' | 'owner';
export const AUDIT_CATEGORIES: {
  key: Category;
  label: string;
}[] = [{
  key: 'all',
  label: 'All events'
}, {
  key: 'roles',
  label: 'Role changes'
}, {
  key: 'coaches',
  label: 'Coach events'
}, {
  key: 'admins',
  label: 'Admin events'
}, {
  key: 'accounts',
  label: 'Suspend / restore'
}, {
  key: 'connections',
  label: 'Connections'
}, {
  key: 'settings',
  label: 'Platform settings'
}, {
  key: 'owner',
  label: 'Owner'
}];
function categoryOf(action: string): Category {
  if (action.startsWith('owner.role_changed') || action === 'owner.role_changed') return 'roles';
  if (action.startsWith('owner.coach_') || action.startsWith('coach.')) return 'coaches';
  if (action.startsWith('owner.admin_')) return 'admins';
  if (action.startsWith('owner.account_')) return 'accounts';
  if (action === 'owner.platform_settings') return 'settings';
  if (action.startsWith('connection.')) return 'connections';
  if (action.startsWith('owner.') || action.startsWith('admin.')) return 'owner';
  return 'roles';
}
const ACTION_LABEL: Record<string, string> = {
  'owner.role_changed': 'Role changed',
  'owner.coach_assigned': 'Coach role assigned',
  'owner.coach_approved': 'Coach approved',
  'owner.coach_removed': 'Coach role removed',
  'owner.admin_assigned': 'Admin role assigned',
  'owner.admin_removed': 'Admin role removed',
  'owner.account_suspended': 'Account suspended',
  'owner.account_restored': 'Account restored',
  'owner.platform_settings': 'Platform settings updated',
  'owner.bootstrapped': 'Owner established by migration',
  'coach.role_requested': 'Coach access requested',
  'connection.accepted': 'Swimmer approved connection',
  'connection.revoked': 'Connection revoked',
  'connection.declined': 'Invitation declined',
  'admin.coach_status': 'Legacy admin coach action',
  'admin.role_changed': 'Legacy admin role change',
  'admin.set_role': 'Legacy admin role change'
};
export function OwnerAudit({
  data
}: {
  data: OwnerData;
}) {
  useLang();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category>('all');
  const userById = useMemo(() => new Map(data.users.map(u => [u.id, u])), [data.users]);
  const userByEmail = useMemo(() => new Map(data.users.map(u => [u.email.toLowerCase(), u])), [data.users]);
  const targetLabel = (targetId: string | null, targetType: string | null): string => {
    if (!targetId) return targetType && targetType !== 'user' ? targetType : '—';
    const u = userById.get(targetId);
    if (u) return `${u.full_name || i18t('(no name)')} · ${u.email}`;
    if (targetType === 'platform') return i18t('Platform');
    return targetId.length > 16 ? `${targetId.slice(0, 12)}…` : targetId;
  };
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.audit.filter(a => {
      if (cat !== 'all' && categoryOf(a.action) !== cat) return false;
      if (!needle) return true;
      const tgt = a.target_id ? userById.get(a.target_id) : undefined;
      const hay = `${a.action} ${a.actor_email ?? ''} ${tgt?.full_name ?? ''} ${tgt?.email ?? ''} ${a.previous_state ?? ''} ${a.new_state ?? ''} ${JSON.stringify(a.detail ?? {})}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [data.audit, q, cat, userById]);
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Security & audit logs")}</h1>
          <p>{i18t("Append-only record of every sensitive action: role changes, coach/admin assignments, suspensions, restores and platform setting changes. Only the Owner can read the full log.")}</p>
        </div>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input type="search" placeholder={i18t("Search actor, target, action…")} value={q} onChange={e => setQ(e.target.value)} aria-label={i18t("Search audit log")} />
          </div>
          <select className="c-select" value={cat} onChange={e => setCat(e.target.value as Category)} aria-label={i18t("Filter audit actions")}>
            {AUDIT_CATEGORIES.map(c => <option key={c.key} value={c.key}>
                {i18t(c.label)}
              </option>)}
          </select>
          <span className="owner-count-chip">
            {rows.length} {i18t("of")} {data.audit.length}{' '}{i18t("entries")}</span>
        </div>

        {rows.length === 0 ? <div className="c-empty">
            <h3>{i18t("No audit entries match")}</h3>
            <p>{i18t("The latest 300 events are loaded.")}</p>
          </div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Timestamp")}</th>
                  <th>{i18t("Actor")}</th>
                  <th>{i18t("Action")}</th>
                  <th>{i18t("Target user")}</th>
                  <th>{i18t("Previous state")}</th>
                  <th>{i18t("New state")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(a => {
              const actorUser = a.actor_email ? userByEmail.get(a.actor_email.toLowerCase()) : undefined;
              return <tr key={a.id} className="no-hover">
                      <td data-label={i18t("Timestamp")}>{new Date(a.created_at).toLocaleString(localeFor(getLang()))}</td>
                      <td data-label={i18t("Actor")}>
                        {a.actor_email ?? i18t('system:migration')}
                        {actorUser && actorUser.full_name && <div style={{
                    fontSize: 11,
                    color: 'var(--text-muted)'
                  }}>{actorUser.full_name}</div>}
                      </td>
                      <td data-label={i18t("Action")}>
                        <span className="audit-action">{i18t(ACTION_LABEL[a.action] ?? a.action)}</span>
                        <div style={{
                    fontSize: 10.5,
                    color: 'var(--text-muted)'
                  }}>
                          <code>{a.action}</code>
                        </div>
                      </td>
                      <td data-label={i18t("Target user")}>
                        {targetLabel(a.target_id, a.target_type)}
                        {a.target_type && a.target_type !== 'user' && <div style={{
                    fontSize: 11,
                    color: 'var(--text-muted)'
                  }}>
                            {a.target_type}
                            {a.target_id && a.target_type !== 'platform' ? ` · ${a.target_id.slice(0, 12)}` : ''}
                          </div>}
                      </td>
                      <td data-label={i18t("Previous state")}>
                        {a.previous_state ? <code className="state-code">{a.previous_state}</code> : '—'}
                      </td>
                      <td data-label={i18t("New state")}>
                        {a.new_state ? <code className="state-code">{a.new_state}</code> : '—'}
                      </td>
                    </tr>;
            })}
              </tbody>
            </table>
          </div>}
        <div className="c-chart-note" style={{
        marginTop: 8
      }}>{i18t("Audit entries cannot be edited or deleted by coaches, athletes or admins — the database has no update or delete policy on the audit table. Showing the latest")}{' '}{data.audit.length}{' '}{i18t("events.")}</div>
      </div>
    </>;
}
