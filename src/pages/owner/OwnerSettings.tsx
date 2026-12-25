import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from "../../lib/i18n/core";
import { useEffect, useState } from 'react';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import { Modal } from '../../components/coach/bits';
import { IconShield } from '../../components/icons';
export function OwnerSettings({
  data,
  actions,
  me
}: {
  data: OwnerData;
  actions: OwnerActions;
  me: string;
}) {
  useLang();
  const s = data.settings;
  const [signups, setSignups] = useState(s.allow_new_signups);
  const [requests, setRequests] = useState(s.allow_coach_requests);
  const [maxDays, setMaxDays] = useState(String(s.invitation_max_days));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setSignups(data.settings.allow_new_signups);
    setRequests(data.settings.allow_coach_requests);
    setMaxDays(String(data.settings.invitation_max_days));
  }, [data.settings]);
  const parsedDays = Number(maxDays);
  const validDays = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 90 && Math.round(parsedDays) === parsedDays;
  const dirty = signups !== s.allow_new_signups || requests !== s.allow_coach_requests || !validDays || parsedDays !== s.invitation_max_days;
  const save = async () => {
    setBusy(true);
    setError(null);
    const err = await actions.saveSettings({
      allow_new_signups: signups,
      allow_coach_requests: requests,
      invitation_max_days: parsedDays
    });
    setBusy(false);
    if (err) setError(err);else setConfirm(false);
  };
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Platform settings")}</h1>
          <p>{i18t("Owner-only switches that are enforced by the database (signup trigger, coach requests and invitation expiry).")}</p>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Access & registration")}</h2>
            <div className="sub">{i18t("Last updated")}{' '}{s.updated_at ? new Date(s.updated_at).toLocaleString(localeFor(getLang())) : '—'}
            </div>
          </div>
        </div>

        <div className="owner-setting">
          <div>
            <div className="t">{i18t("Allow new registrations")}</div>
            <div className="d">{i18t("When off, the signup trigger rejects new accounts and the signup screen shows a “registration closed” notice. Existing accounts are unaffected.")}</div>
          </div>
          <button type="button" role="switch" aria-checked={signups} aria-label={i18t("Allow new registrations")} className={`owner-switch${signups ? ' on' : ''}`} onClick={() => setSignups(v => !v)}>
            <span />
          </button>
        </div>

        <div className="owner-setting">
          <div>
            <div className="t">{i18t("Allow coach access requests at signup")}</div>
            <div className="d">{i18t("When off, new accounts can only register as Athletes; coach roles are assigned exclusively from Role Management. Existing pending requests are kept.")}</div>
          </div>
          <button type="button" role="switch" aria-checked={requests} aria-label={i18t("Allow coach role requests")} className={`owner-switch${requests ? ' on' : ''}`} onClick={() => setRequests(v => !v)}>
            <span />
          </button>
        </div>

        <div className="owner-setting">
          <div>
            <div className="t">{i18t("Maximum invitation validity (days)")}</div>
            <div className="d">{i18t("Coaches cannot create invitation codes valid longer than this. Enforced by a database trigger, so it also applies to direct API calls. Range 1–90.")}</div>
          </div>
          <input className="c-input" style={{
          width: 90
        }} type="number" min={1} max={90} value={maxDays} aria-label={i18t("Maximum invitation validity in days")} onChange={e => setMaxDays(e.target.value)} />
        </div>

        {!validDays && <div className="c-notice warn" style={{
        marginTop: 10
      }}>
            <span>{i18t("Maximum invitation validity must be a whole number between 1 and 90 days.")}</span>
          </div>}

        <div style={{
        display: 'flex',
        gap: 8,
        marginTop: 16,
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
          <button className="btn btn-primary" type="button" disabled={!dirty || !validDays} onClick={() => setConfirm(true)}>{i18t("Save platform settings")}</button>
          {dirty && <span style={{
          fontSize: 12,
          color: 'var(--text-muted)'
        }}>{i18t("Unsaved changes")}</span>}
        </div>
      </section>

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Owner identity & security model")}</h2>
            <div className="sub">{i18t("How ownership is protected — enforced in Postgres, not in the browser")}</div>
          </div>
        </div>
        <div className="kv-grid">
          <div className="kv-row">
            <span className="k">{i18t("Verified Owner")}</span>
            <span className="v">{me}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Owner role source")}</span>
            <span className="v">{i18t("private.owner_bootstrap (server-side migration)")}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Owner accounts allowed")}</span>
            <span className="v">{i18t("Exactly one (unique database index)")}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Owner role changes")}</span>
            <span className="v">{i18t("Blocked by trigger for every API / admin")}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Role assignment")}</span>
            <span className="v">{i18t("Owner-only RPC, checked server-side")}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Suspended accounts")}</span>
            <span className="v">{i18t("Blocked by restrictive RLS on every table")}</span>
          </div>
        </div>
        <div className="c-notice owner-notice" style={{
        marginTop: 12
      }}>
          <IconShield size={16} />
          <span>{i18t("No browser variable, URL parameter, local storage value or request body can grant a role. The client only sends your intent; Postgres verifies")}{' '}<code>{i18t("is_owner()")}</code>{' '}{i18t("on every role, suspension, audit and platform operation. The Supabase service-role key is never present in frontend code.")}</span>
        </div>
      </section>

      {confirm && <Modal title={i18t("Save platform settings?")} sub={i18t("These changes affect every user immediately.")} onClose={() => setConfirm(false)} footer={<>
              <button className="btn btn-ghost" type="button" onClick={() => setConfirm(false)} disabled={busy}>{i18t("Cancel")}</button>
              <div className="spacer" />
              <button className="btn btn-primary" type="button" onClick={save} disabled={busy}>
                {busy ? i18t('Saving…') : i18t('Save changes')}
              </button>
            </>}>
          <div className="kv-grid">
            <div className="kv-row">
              <span className="k">{i18t("New registrations")}</span>
              <span className="v">{signups ? i18t('Allowed') : i18t('Closed')}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Coach requests at signup")}</span>
              <span className="v">{requests ? i18t('Allowed') : i18t('Disabled')}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Max invitation validity")}</span>
              <span className="v">{parsedDays} {i18t("days")}</span>
            </div>
          </div>
          {error && <div className="auth-banner err" role="alert" style={{
        marginTop: 12
      }}>
              {error}
            </div>}
          <div style={{
        height: 8
      }} />
        </Modal>}
    </>;
}
