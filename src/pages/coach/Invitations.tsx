import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from '../../lib/i18n/core';
import { useEffect, useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { InvitationRow } from '../../lib/coachCloud';
import { IconCopy, IconCheck, IconPlus } from '../../components/icons';
import { getPlatformSettings, DEFAULT_PLATFORM_SETTINGS } from '../../lib/roles';
type InviteStatus = 'active' | 'used' | 'declined' | 'expired' | 'revoked';
export function inviteStatus(inv: InvitationRow, now = Date.now()): InviteStatus {
  if (inv.revoked_at) return 'revoked';
  if (inv.used_at) return 'used';
  if (inv.declined_at) return 'declined';
  if (new Date(inv.expires_at).getTime() <= now) return 'expired';
  return 'active';
}
function expiryText(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return i18t('expired');
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return i18t('expires in {n} min', { n: Math.max(1, Math.floor(ms / 60000)) });
  if (hours < 48) return i18t('expires in {n} h', { n: hours });
  return i18t('expires in {n} days', { n: Math.floor(hours / 24) });
}
export function shareLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/connect?invite=${encodeURIComponent(code)}`;
}
export function Invitations({
  data,
  actions
}: {
  data: CoachDataset;
  actions: CoachActions;
}) {
  useLang();
  const [label, setLabel] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [latest, setLatest] = useState<InvitationRow | null>(null);
  const [maxDays, setMaxDays] = useState(DEFAULT_PLATFORM_SETTINGS.invitation_max_days);
  const dayOptions = [1, 3, 7, 14, 30, 60, 90].filter(d => d <= maxDays);
  useEffect(() => {
    let alive = true;
    getPlatformSettings().then(s => {
      if (!alive) return;
      setMaxDays(s.invitation_max_days);
      setDays(d => Math.min(d, s.invitation_max_days));
    });
    return () => {
      alive = false;
    };
  }, []);
  const sorted = useMemo(() => [...data.invitations].sort((a, b) => b.created_at.localeCompare(a.created_at)), [data.invitations]);
  const active = sorted.filter(i => inviteStatus(i) === 'active');
  const history = sorted.filter(i => inviteStatus(i) !== 'active');
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(k => k === key ? null : k), 1800);
    } catch {
      actions.toast(i18t('Could not copy — select and copy manually'));
    }
  };
  const generate = async () => {
    setBusy(true);
    const inv = await actions.createInvitation(label, days);
    setBusy(false);
    if (inv) {
      setLatest(inv);
      setLabel('');
    }
  };
  const StatusPill = ({
    s
  }: {
    s: InviteStatus;
  }) => {
    const map: Record<InviteStatus, {
      label: string;
      cls: string;
    }> = {
      active: {
        label: i18t('Awaiting swimmer'),
        cls: 'normal'
      },
      used: {
        label: i18t('Accepted'),
        cls: 'good'
      },
      declined: {
        label: i18t('Declined'),
        cls: 'none'
      },
      expired: {
        label: i18t('Expired'),
        cls: 'none'
      },
      revoked: {
        label: i18t('Cancelled'),
        cls: 'attention'
      }
    };
    return <span className={`pill ${map[s].cls}`}>{map[s].label}</span>;
  };
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Invitations")}</h1>
          <p>{i18t("Every code is unique, single-use and expires after the period you choose. A swimmer must enter the code and explicitly approve the connection before you can see any of their data.")}</p>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Generate an invitation")}</h2>
            <div className="sub">{i18t("Share the code or link with one swimmer — it stops working as soon as they accept. Maximum validity is")}{' '}
              {maxDays} {i18t("day")}{maxDays === 1 ? '' : 's'}{' '}{i18t("(set by the Owner).")}</div>
          </div>
        </div>
        <div style={{
        display: 'flex',
        gap: 10,
        flexWrap: 'wrap',
        alignItems: 'flex-end'
      }}>
          <div style={{
          flex: '1 1 220px',
          maxWidth: 320
        }}>
            <label className="c-label" htmlFor="inv-label">{i18t("Label (optional)")}</label>
            <input id="inv-label" className="c-input" value={label} maxLength={60} onChange={e => setLabel(e.target.value)} placeholder={i18t("e.g. Arian — Senior squad")} />
          </div>
          <div>
            <label className="c-label" htmlFor="inv-days">{i18t("Expires after")}</label>
            <select id="inv-days" className="c-select" value={days} onChange={e => setDays(Number(e.target.value))}>
              {dayOptions.map(d => <option key={d} value={d}>
                  {d === 1 ? i18t('{day} day', { day: d }) : i18t('{day} days', { day: d })}
                </option>)}
            </select>
          </div>
          <button className="btn btn-primary" type="button" onClick={generate} disabled={busy}>
            <IconPlus size={15} /> {busy ? i18t('Generating…') : i18t('Generate code')}
          </button>
        </div>

        {latest && inviteStatus(latest) === 'active' && <div className="c-notice" style={{
        marginTop: 14,
        display: 'block'
      }}>
            <div style={{
          fontWeight: 700,
          marginBottom: 8
        }}>{i18t("New invitation ready — share it with your swimmer")}</div>
            <div className="invite-share">
              <span className="code-chip">
                {latest.code}
                <button type="button" onClick={() => copy(latest.code, 'latest-code')} aria-label={i18t("Copy code")}>
                  {copied === 'latest-code' ? <IconCheck size={15} /> : <IconCopy size={15} />}
                </button>
              </span>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => copy(shareLink(latest.code), 'latest-link')}>
                {copied === 'latest-link' ? i18t('Link copied') : i18t('Copy invitation link')}
              </button>
              <span style={{
            fontSize: 12,
            color: 'var(--text-soft)'
          }}>
                {latest.label ? `${latest.label} · ` : ''}
                {expiryText(latest.expires_at)}
              </span>
            </div>
            <div style={{
          fontSize: 12,
          color: 'var(--text-muted)',
          marginTop: 8
        }}>{i18t("The swimmer signs in, opens")}<b>{i18t("Coach")}</b>{i18t("in their sidebar, enters this code, reviews who is asking and what will be shared, then approves.")}</div>
          </div>}
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Pending invitations (")}{active.length})</h2>
            <div className="sub">{i18t("Not yet used and not expired")}</div>
          </div>
        </div>
        {active.length === 0 ? <div className="c-empty" style={{
        padding: 22
      }}>{i18t("No pending invitations. Generate one above.")}</div> : <div className="alert-list">
            {active.map(inv => <div className="alert-card" key={inv.id} style={{
          ['--ac' as string]: 'var(--blue-400)'
        }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {inv.label || i18t('Untitled invitation')}
                    <StatusPill s="active" />
                  </div>
                  <div className="alert-meta">{i18t("Created")}{new Date(inv.created_at).toLocaleString(localeFor(getLang()))} · {expiryText(inv.expires_at)}{i18t("· single use")}</div>
                  <div className="invite-share" style={{
              marginTop: 9
            }}>
                    <span className="code-chip">
                      {inv.code}
                      <button type="button" onClick={() => copy(inv.code, inv.id)} aria-label={i18t('Copy code {code}', { code: inv.code })}>
                        {copied === inv.id ? <IconCheck size={15} /> : <IconCopy size={15} />}
                      </button>
                    </span>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => copy(shareLink(inv.code), `${inv.id}-link`)}>
                      {copied === `${inv.id}-link` ? i18t('Link copied') : i18t('Copy link')}
                    </button>
                  </div>
                </div>
                <div className="alert-actions">
                  <button className="btn btn-danger btn-sm" type="button" onClick={() => {
              if (window.confirm(i18t('Cancel this invitation? The code will stop working immediately.'))) actions.revokeInvitation(inv.id);
            }}>{i18t("Cancel code")}</button>
                </div>
              </div>)}
          </div>}
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Invitation history")}</h2>
            <div className="sub">{i18t("Used, declined, expired and cancelled codes are kept for your records")}</div>
          </div>
        </div>
        {history.length === 0 ? <div className="c-empty" style={{
        padding: 22
      }}>{i18t("No past invitations yet.")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Code")}</th>
                  <th>{i18t("Label")}</th>
                  <th>{i18t("Status")}</th>
                  <th>{i18t("Swimmer")}</th>
                  <th>{i18t("Created")}</th>
                  <th>{i18t("Expires")}</th>
                </tr>
              </thead>
              <tbody>
                {history.map(inv => {
              const s = inviteStatus(inv);
              return <tr key={inv.id} className="no-hover">
                      <td data-label={i18t("Code")}>
                        <code>{inv.code}</code>
                      </td>
                      <td data-label={i18t("Label")}>{inv.label || '—'}</td>
                      <td data-label={i18t("Status")}>
                        <StatusPill s={s} />
                      </td>
                      <td data-label={i18t("Swimmer")}>
                        {inv.used_by_name || '—'}
                      </td>
                      <td data-label={i18t("Created")}>{inv.created_at.slice(0, 10)}</td>
                      <td data-label={i18t("Expires")}>{inv.expires_at.slice(0, 10)}</td>
                    </tr>;
            })}
              </tbody>
            </table>
          </div>}
      </section>

      <div className="c-notice">
        <span>
          <b>{i18t("How sharing works.")}</b>{' '}{i18t("A connection only exists after the swimmer approves your code. They can disconnect at any time from their Coach page, which immediately removes your read access. You can never search for or browse swimmers who have not connected to you.")}</span>
      </div>
    </>;
}
