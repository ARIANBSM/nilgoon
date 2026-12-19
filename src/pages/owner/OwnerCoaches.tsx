import { useMemo, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import type { CoachCodeRow, OwnerUserRow } from '../../lib/ownerCloud';
import {
  AccountStatusBadge,
  RoleChangeDialog,
  UserActivityModal,
  UserCell,
} from '../../components/owner/parts';
import { IconCheck, IconCopy } from '../../components/icons';

type CodeStatus = 'active' | 'used' | 'expired' | 'revoked';

function codeStatus(c: CoachCodeRow, now = Date.now()): CodeStatus {
  if (c.revoked_at) return 'revoked';
  if (c.used_at) return 'used';
  if (new Date(c.expires_at).getTime() <= now) return 'expired';
  return 'active';
}

function codeExpiry(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return `expires in ${Math.max(1, Math.floor(ms / 60000))} min`;
  if (hours < 48) return `expires in ${hours} h`;
  return `expires in ${Math.floor(hours / 24)} days`;
}

function coachCodeLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/connect?coachcode=${encodeURIComponent(code)}`;
}

export function OwnerCoaches({ data, actions }: { data: OwnerData; actions: OwnerActions }) {
  const [activityId, setActivityId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ user: OwnerUserRow; role: 'athlete' | 'coach' } | null>(null);
  const [codeLabel, setCodeLabel] = useState('');
  const [codeDays, setCodeDays] = useState(7);
  const [codeBusy, setCodeBusy] = useState(false);
  const [latestCode, setLatestCode] = useState<CoachCodeRow | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((k) => (k === key ? null : k)), 1800);
    } catch {
      actions.toast('Could not copy — select and copy manually');
    }
  };

  const generateCode = async () => {
    setCodeBusy(true);
    const row = await actions.createCoachCode(codeLabel, codeDays);
    setCodeBusy(false);
    if (row) {
      setLatestCode(row);
      setCodeLabel('');
    }
  };

  const codes = useMemo(
    () => [...(data.coachCodes ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data.coachCodes],
  );
  const activeCodes = codes.filter((c) => codeStatus(c) === 'active');
  const pastCodes = codes.filter((c) => codeStatus(c) !== 'active');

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
            <h2>Coach access codes</h2>
            <div className="sub">
              Generate a single-use code and send it to a coach. When they enter it in NILGOON, their account becomes
              an approved Coach automatically — no manual approval needed. Only you can create these codes.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
            <label className="c-label" htmlFor="coach-code-label">
              Label (optional)
            </label>
            <input
              id="coach-code-label"
              className="c-input"
              value={codeLabel}
              maxLength={60}
              onChange={(e) => setCodeLabel(e.target.value)}
              placeholder="e.g. Coach Reza — Bushehr"
            />
          </div>
          <div>
            <label className="c-label" htmlFor="coach-code-days">
              Expires after
            </label>
            <select
              id="coach-code-days"
              className="c-select"
              value={codeDays}
              onChange={(e) => setCodeDays(Number(e.target.value))}
            >
              <option value={1}>1 day</option>
              <option value={3}>3 days</option>
              <option value={7}>7 days</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
          </div>
          <button className="btn btn-primary" type="button" onClick={generateCode} disabled={codeBusy}>
            <IconCheck size={15} /> {codeBusy ? 'Generating…' : 'Generate coach code'}
          </button>
        </div>

        {latestCode && codeStatus(latestCode) === 'active' && (
          <div className="c-notice owner-notice" style={{ marginTop: 14, display: 'block' }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>New coach access code — share it with your coach</div>
            <div className="invite-share">
              <span className="code-chip">
                {latestCode.code}
                <button
                  type="button"
                  onClick={() => copy(latestCode.code, 'latest-code')}
                  aria-label="Copy coach code"
                >
                  {copied === 'latest-code' ? <IconCheck size={15} /> : <IconCopy size={15} />}
                </button>
              </span>
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={() => copy(coachCodeLink(latestCode.code), 'latest-link')}
              >
                {copied === 'latest-link' ? 'Link copied' : 'Copy activation link'}
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                {latestCode.label ? `${latestCode.label} · ` : ''}
                {codeExpiry(latestCode.expires_at)}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
              The coach signs in (or creates an account choosing “Coach”), enters this code on the “Awaiting approval”
              screen or in <b>Profile → Coach connection</b>, and gets the Coach role immediately. The code works once.
            </div>
          </div>
        )}

        {activeCodes.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <label className="c-label">Active codes ({activeCodes.length})</label>
            <div className="alert-list">
              {activeCodes.map((c) => (
                <div key={c.id} className="alert-card" style={{ ['--ac' as string]: 'var(--violet-400)' }}>
                  <div className="alert-main">
                    <div className="alert-title">
                      {c.label || 'Coach access code'}
                      <span className="pill role-owner pill-sm">Unused</span>
                    </div>
                    <div className="alert-meta">
                      Created {new Date(c.created_at).toLocaleString()} · {codeExpiry(c.expires_at)} · single use
                    </div>
                    <div className="invite-share" style={{ marginTop: 9 }}>
                      <span className="code-chip">
                        {c.code}
                        <button type="button" onClick={() => copy(c.code, c.id)} aria-label={`Copy coach code ${c.code}`}>
                          {copied === c.id ? <IconCheck size={15} /> : <IconCopy size={15} />}
                        </button>
                      </span>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={() => copy(coachCodeLink(c.code), `${c.id}-link`)}
                      >
                        {copied === `${c.id}-link` ? 'Link copied' : 'Copy link'}
                      </button>
                    </div>
                  </div>
                  <div className="alert-actions">
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      onClick={() => {
                        if (window.confirm('Cancel this coach access code? It will stop working immediately.'))
                          actions.revokeCoachCode(c.id);
                      }}
                    >
                      Cancel code
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {pastCodes.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <label className="c-label">Code history ({pastCodes.length})</label>
            <div className="c-table-wrap cardify">
              <table className="ctable responsive compact">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Label</th>
                    <th>Status</th>
                    <th>Used by</th>
                    <th>Created</th>
                    <th>Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {pastCodes.map((c) => {
                    const st = codeStatus(c);
                    return (
                      <tr key={c.id} className="no-hover">
                        <td data-label="Code">
                          <code>{c.code}</code>
                        </td>
                        <td data-label="Label">{c.label || '—'}</td>
                        <td data-label="Status">
                          <span className={`pill ${st === 'used' ? 'good' : st === 'revoked' ? 'attention' : 'none'} pill-sm`}>
                            {st === 'used' ? 'Used' : st === 'revoked' ? 'Cancelled' : 'Expired'}
                          </span>
                        </td>
                        <td data-label="Used by">{c.used_by_email || '—'}</td>
                        <td data-label="Created">{c.created_at.slice(0, 10)}</td>
                        <td data-label="Expires">{c.expires_at.slice(0, 10)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {codes.length === 0 && (
          <div className="c-chart-note" style={{ marginTop: 12 }}>
            No coach access codes yet. Generate one above and send it to your coach.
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
