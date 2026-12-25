import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useEffect, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AlertConfig } from '../../lib/coachInsights';
import { ALERT_RULE_DOCS, DEFAULT_ALERT_CONFIG, normalizeAlertConfig } from '../../lib/coachInsights';
import type { MyAccount } from '../../lib/roles';
import { listAudit, type AuditRow } from '../../lib/roles';
import { SectionHead } from '../../components/coach/bits';
const COACH_STATUS_LABEL: Record<string, string> = {
  none: 'Not requested',
  pending: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected'
};
const FIELDS: {
  key: keyof AlertConfig;
  label: string;
  hint: string;
  step: number;
  min: number;
  max: number;
}[] = [{
  key: 'readinessDrop',
  label: 'Readiness drop',
  hint: 'points below personal 28-day baseline',
  step: 1,
  min: 3,
  max: 30
}, {
  key: 'lowSleepQualityDrop',
  label: 'Sleep quality drop',
  hint: 'on the 1–5 scale vs prior 28 days',
  step: 0.5,
  min: 0.5,
  max: 3
}, {
  key: 'fatigueRise',
  label: 'Fatigue rise',
  hint: '1–10 points above prior 28 days',
  step: 0.5,
  min: 0.5,
  max: 5
}, {
  key: 'stressRise',
  label: 'Stress rise',
  hint: '1–10 points above prior 28 days',
  step: 0.5,
  min: 0.5,
  max: 5
}, {
  key: 'missingDays',
  label: 'Missing check-in after',
  hint: 'whole days without a submission',
  step: 1,
  min: 1,
  max: 14
}];
export function Settings({
  data,
  actions,
  account,
  email,
  name,
  theme,
  onToggleTheme,
  onOpenSwimmerApp,
  onSignOut
}: {
  data: CoachDataset;
  actions: CoachActions;
  account: MyAccount;
  email: string;
  name: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSwimmerApp: () => void;
  onSignOut: () => void;
}) {
  useLang();
  const [cfg, setCfg] = useState<AlertConfig>(data.alertConfig);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<AuditRow[] | null>(null);
  useEffect(() => {
    setCfg(data.alertConfig);
  }, [data.alertConfig]);
  useEffect(() => {
    listAudit(25).then(setAudit).catch(() => setAudit([]));
  }, [data.loadedAt]);
  const dirty = JSON.stringify(cfg) !== JSON.stringify(data.alertConfig);
  const save = async () => {
    setBusy(true);
    await actions.saveConfig(normalizeAlertConfig(cfg));
    setBusy(false);
  };
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Settings")}</h1>
          <p>{i18t("Monitoring thresholds, account access and privacy for your coach workspace.")}</p>
        </div>
      </div>

      <section className="c-panel">
        <SectionHead title={i18t("Alert thresholds")} sub={i18t("Rules compare each swimmer with their own recent history. Changes apply to the whole dashboard immediately and are saved to your account.")} />
        <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
        gap: 12
      }}>
          {FIELDS.map(f => <div key={f.key}>
              <label className="c-label" htmlFor={`cfg-${f.key}`}>
                {i18t(f.label)}
              </label>
              <input id={`cfg-${f.key}`} className="c-input" type="number" step={f.step} min={f.min} max={f.max} value={cfg[f.key]} onChange={e => setCfg({
            ...cfg,
            [f.key]: Number(e.target.value)
          })} />
              <div className="c-chart-note" style={{
            padding: '4px 0 0'
          }}>
                {i18t(f.hint)}
              </div>
            </div>)}
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        marginTop: 14,
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
          <button className="btn btn-primary" type="button" onClick={save} disabled={busy || !dirty}>
            {busy ? i18t('Saving…') : i18t('Save thresholds')}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => setCfg(DEFAULT_ALERT_CONFIG)} disabled={JSON.stringify(cfg) === JSON.stringify(DEFAULT_ALERT_CONFIG)}>{i18t("Reset to defaults")}</button>
          {dirty && <span style={{
          fontSize: 12,
          color: 'var(--text-muted)'
        }}>{i18t("Unsaved changes")}</span>}
        </div>

        <h4 style={{
        margin: '20px 0 8px'
      }}>{i18t("Rule reference")}</h4>
        <div className="alert-list">
          {ALERT_RULE_DOCS.map(r => <div key={r.rule} className="kv-row" style={{
          alignItems: 'flex-start'
        }}>
              <span className="k" style={{
            minWidth: 150
          }}>
                {i18t(r.label)}
              </span>
              <span style={{
            fontSize: 12.5,
            color: 'var(--text-soft)',
            textAlign: 'end',
            flex: 1
          }}>{i18t(r.description)}</span>
            </div>)}
        </div>
        <div className="c-notice" style={{
        marginTop: 12
      }}>
          <span>{i18t("Alerts are monitoring prompts derived from self-reported check-ins. They are not medical advice, injury-risk predictions, or a judgement that an athlete is safe to train.")}</span>
        </div>
      </section>

      <section className="c-panel">
        <SectionHead title={i18t("Account & access")} sub={i18t("Your role is assigned by the platform, not by yourself.")} />
        <div className="kv-grid">
          <div className="kv-row">
            <span className="k">{i18t("Name")}</span>
            <span className="v">{name || '—'}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Email")}</span>
            <span className="v">{email}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Role")}</span>
            <span className="v">{account.role === 'admin' ? i18t('Administrator') : i18t('Coach')}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Verification")}</span>
            <span className="v">{account.isAdmin ? i18t('Administrator (approved)') : account.coachStatus === 'approved' ? i18t('Approved coach') : i18t(COACH_STATUS_LABEL[account.coachStatus] ?? account.coachStatus)}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Connected swimmers")}</span>
            <span className="v">{actions.summaries.length}</span>
          </div>
          <div className="kv-row">
            <span className="k">{i18t("Theme")}</span>
            <span className="v">
              <button className="btn btn-ghost btn-sm" type="button" onClick={onToggleTheme}>{i18t("Switch to")}{' '}{theme === 'dark' ? 'light' : 'dark'}
              </button>
            </span>
          </div>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        marginTop: 12,
        flexWrap: 'wrap'
      }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onOpenSwimmerApp}>{i18t("Open my swimmer app")}</button>
          <button className="btn btn-danger btn-sm" type="button" onClick={onSignOut}>{i18t("Log out")}</button>
        </div>
      </section>

      <section className="c-panel">
        <SectionHead title={i18t("Privacy & data sharing")} sub={i18t("How NILGOON protects the athletes connected to you")} />
        <div className="alert-list">
          <div className="c-notice">
            <span>{i18t("You can see a swimmer’s Morning Check-ins, Readiness Scores and training sessions only while your connection is active. Access is enforced inside the database: revoking a connection removes it on the next request, even outside this app.")}</span>
          </div>
          <div className="c-notice">
            <span>{i18t("You cannot edit or delete athlete submissions. Coach notes are private to you (visible to platform administrators only for support). Athletes can disconnect from you at any time; every connection and review event is recorded in the audit log.")}</span>
          </div>
          <div className="c-notice warn">
            <span>{i18t("NILGOON Readiness Scores and alerts are decision-support indicators built from self-reported data. They are not diagnoses and do not replace medical assessment. For athletes under 18, share information only with appropriate consent.")}</span>
          </div>
        </div>
      </section>

      <section className="c-panel">
        <SectionHead title={i18t("Your recent activity")} sub={i18t("Audit log entries for your account (latest 25)")} />
        {audit === null ? <div className="c-chart-note">{i18t("Loading…")}</div> : audit.length === 0 ? <div className="c-empty" style={{
        padding: 20
      }}>{i18t("No activity recorded yet.")}</div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("When")}</th>
                  <th>{i18t("Action")}</th>
                  <th>{i18t("Target")}</th>
                </tr>
              </thead>
              <tbody>
                {audit.map(a => <tr key={a.id} className="no-hover">
                    <td data-label={i18t("When")}>{new Date(a.created_at).toLocaleString()}</td>
                    <td data-label={i18t("Action")}>
                      <code>{a.action}</code>
                    </td>
                    <td data-label={i18t("Target")}>
                      {a.target_type ?? '—'} {a.target_id ? `· ${a.target_id.slice(0, 8)}…` : ''}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
      </section>
    </>;
}
