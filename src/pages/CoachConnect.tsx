import { useLang } from "../lib/i18n/react";
import { t as i18t, getLang } from "../lib/i18n/store";
import { localeFor } from "../lib/i18n/core";
import { useCallback, useEffect, useState } from 'react';
import type { MyAccount } from '../lib/roles';
import { acceptInvitation, declineInvitation, loadMyCoaches, lookupInvitation, revokeConnection, type InvitationLookup, type MyCoachConnection } from '../lib/coachCloud';
import { IconCheck, IconUsers, IconShield, IconArrowRight } from '../components/icons';
import { CoachCodeForm } from '../components/CoachCodeForm';
function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(localeFor(getLang()), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
export function CoachConnect({
  account,
  inviteParam,
  coachCodeParam,
  onAccountChanged,
  onOpenCoachDashboard
}: {
  account: MyAccount;
  inviteParam?: string;
  coachCodeParam?: string;
  onAccountChanged?: () => void;
  onOpenCoachDashboard: () => void;
}) {
  useLang();
  const [code, setCode] = useState(inviteParam ?? '');
  const [lookup, setLookup] = useState<InvitationLookup | null>(null);
  const [searchedCode, setSearchedCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [coaches, setCoaches] = useState<MyCoachConnection[] | null>(null);
  const refreshCoaches = useCallback(async () => {
    try {
      setCoaches(await loadMyCoaches());
    } catch {
      setCoaches([]);
    }
  }, []);
  const doLookup = useCallback(async (raw: string) => {
    const c = raw.trim();
    if (!c) return;
    setChecking(true);
    setError(null);
    setNotice(null);
    setLookup(null);
    try {
      const res = await lookupInvitation(c);
      if (!res) {
        setError(i18t('No invitation found for that code. Check the code with your coach and try again.'));
      } else {
        setLookup(res);
        setSearchedCode(c);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : i18t('Could not check the code'));
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    refreshCoaches();
  }, [refreshCoaches]);
  useEffect(() => {
    if (inviteParam) {
      setCode(inviteParam);
      doLookup(inviteParam);
    }
  }, [inviteParam, doLookup]);
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await acceptInvitation(searchedCode);
      setNotice(i18t('Connection approved. Your coach can now see your Morning Check-ins and readiness history.'));
      setLookup(null);
      setCode('');
      await refreshCoaches();
    } catch (e) {
      setError(e instanceof Error ? e.message : i18t('Could not accept the invitation'));
    } finally {
      setBusy(false);
    }
  };
  const decline = async () => {
    setBusy(true);
    setError(null);
    try {
      await declineInvitation(searchedCode);
      setNotice(i18t('Invitation declined. No data was shared.'));
      setLookup(null);
      setCode('');
    } catch (e) {
      setError(e instanceof Error ? e.message : i18t('Could not decline the invitation'));
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async (c: MyCoachConnection) => {
    if (!window.confirm(i18t('Disconnect from {name}? They will immediately lose access to your check-ins and readiness history.', { name: c.coach_name }))) return;
    setError(null);
    try {
      await revokeConnection(c.id);
      setNotice(i18t('Disconnected from {name}.', { name: c.coach_name }));
      await refreshCoaches();
    } catch (e) {
      setError(e instanceof Error ? e.message : i18t('Could not disconnect'));
    }
  };
  const valid = lookup?.status === 'valid';
  return <div className="page" style={{
    maxWidth: 820,
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 16
  }}>
      <div className="page-head">
        <div>
          <h1>{i18t("Coach connection")}</h1>
          <p>{i18t("Connect with your coach. You stay in control of what is shared, and you can disconnect at any time.")}</p>
        </div>
        {account.canCoach && <div className="page-head-actions">
            <button className="btn btn-primary btn-sm" type="button" onClick={onOpenCoachDashboard}>{i18t("Open coach dashboard")}<IconArrowRight size={14} />
            </button>
          </div>}
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{i18t("Enter an invitation code")}</h2>
            <div className="sub">{i18t("Your coach shares a single-use code or link with you.")}</div>
          </div>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap'
      }}>
          <input className="c-input" style={{
          maxWidth: 260,
          fontFamily: 'ui-monospace, monospace',
          letterSpacing: '0.06em',
          textTransform: 'uppercase'
        }} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder={i18t("XXXXX-XXXXX")} aria-label={i18t("Invitation code")} maxLength={24} onKeyDown={e => e.key === 'Enter' && doLookup(code)} />
          <button className="btn btn-primary btn-sm" type="button" disabled={!code.trim() || checking} onClick={() => doLookup(code)}>
            {checking ? i18t('Checking…') : i18t('Check code')}
          </button>
        </div>

        {error && <div className="auth-banner err" role="alert" style={{
        marginTop: 12
      }}>
            {error}
          </div>}
        {notice && <div className="auth-banner ok" style={{
        marginTop: 12
      }}>
            {notice}
          </div>}

        {lookup && <div style={{
        marginTop: 14,
        padding: 16,
        borderRadius: 14,
        border: '1px solid var(--border)',
        background: 'var(--surface-2)'
      }}>
            {valid ? <>
                <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 8
          }}>
                  <span className="c-avatar" style={{
              width: 40,
              height: 40,
              fontSize: 15,
              background: 'color-mix(in srgb, var(--blue-500) 14%, transparent)',
              color: 'var(--blue-600)'
            }}>
                    <IconUsers size={18} />
                  </span>
                  <div>
                    <div style={{
                fontWeight: 700,
                fontSize: 15
              }}>{lookup.coach_name}</div>
                    <div style={{
                fontSize: 12,
                color: 'var(--text-soft)'
              }}>
                      {lookup.club ? `${lookup.club} · ` : ''}{i18t("Coach account · code valid until")} {fmtDate(lookup.expires_at)}
                    </div>
                  </div>
                </div>
                <div className="c-notice" style={{
            marginBottom: 12
          }}>
                  <span>
                    <b>{i18t("If you approve, this coach will be able to see (past and future records):")}</b>{i18t("your profile basics (name, birth year, stroke, level, club, weekly hours, sleep need), your Morning Check-ins (sleep times, duration, quality, resting HR, HRV, fatigue, stress, soreness, mood, motivation, wellness, and free-text notes) and your training sessions. They may download or print these records for coaching purposes. They")}<b>{i18t("cannot")}</b>{i18t("edit or delete any of your data, and you can disconnect at any time.")}</span>
                </div>
                <div style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap'
          }}>
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={accept}>
                    <IconCheck size={15} /> {i18t("Approve — share my data with")} {lookup.coach_name}
                  </button>
                  <button className="btn btn-ghost" type="button" disabled={busy} onClick={decline}>{i18t("Reject")}</button>
                </div>
              </> : <div style={{
          fontSize: 13.5,
          color: 'var(--text-soft)'
        }}>
                {lookup.status === 'expired' && i18t('This invitation has expired. Ask your coach for a new code.')}
                {lookup.status === 'used' && i18t('This invitation has already been used. Ask your coach for a new code if you need to reconnect.')}
                {lookup.status === 'revoked' && i18t('This invitation was cancelled by the coach.')}
                {lookup.status === 'own' && i18t('This is your own invitation code — share it with a swimmer instead.')}
              </div>}
          </div>}
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{i18t("Your coaches")}</h2>
            <div className="sub">{i18t("Connections you have approved. Disconnecting removes their access immediately.")}</div>
          </div>
        </div>
        {coaches === null ? <div style={{
        fontSize: 13,
        color: 'var(--text-muted)'
      }}>{i18t("Loading…")}</div> : coaches.length === 0 ? <div style={{
        fontSize: 13,
        color: 'var(--text-muted)'
      }}>{i18t("You are not connected to any coach yet.")}</div> : <div className="alert-list">
            {coaches.map(c => <div key={c.id} className="alert-card" style={{
          ['--ac' as string]: 'var(--blue-400)'
        }}>
                <div className="alert-main">
                  <div className="alert-title">{c.coach_name}</div>
                  <div className="alert-meta">
                    {c.coach_club ? `${c.coach_club} · ` : ''}{i18t("Connected")} {new Date(c.connected_at).toLocaleDateString(localeFor(getLang()))}
                  </div>
                </div>
                <div className="alert-actions">
                  <button className="btn btn-danger btn-sm" type="button" onClick={() => disconnect(c)}>{i18t("Disconnect")}</button>
                </div>
              </div>)}
          </div>}
      </section>

      {!account.canCoach && <section className="card">
          <div className="card-head">
            <div>
              <h2>{i18t("Activate coach access")}</h2>
              <div className="sub">{i18t("If the NILGOON Owner gave you a coach access code, enter it here to unlock the Coach Dashboard on this account.")}</div>
            </div>
          </div>
          <CoachCodeForm initialCode={coachCodeParam ?? ''} onRedeemed={() => {
        if (onAccountChanged) onAccountChanged();
        /* reload so the new role is picked up cleanly and the coach
           dashboard opens without a stale-role redirect race */
        window.location.hash = '#/coach/overview';
        window.location.reload();
      }} note={i18t("Only the NILGOON Owner can create coach access codes. A code works once, expires, and is tied to your account the moment it is accepted.")} />
        </section>}

      <div className="c-notice">
        <IconShield size={16} />
        <span>
          <b>{i18t("Privacy.")}</b>{' '}{i18t("Nothing is shared until you approve a specific code. Your coach can only read your records — never edit or delete them — and only while the connection is active. Your Readiness Score is a monitoring indicator from what you report; it is not a medical diagnosis.")}</span>
      </div>
    </div>;
}
