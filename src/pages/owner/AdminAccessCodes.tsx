import { useLang } from "../../lib/i18n/react";
import { t as i18t, getLang } from "../../lib/i18n/store";
import { localeFor } from "../../lib/i18n/core";
import { useMemo, useState } from 'react';
import type { AdminCodeRow } from '../../lib/ownerCloud';
import { IconCheck, IconCopy } from '../../components/icons';
type CodeStatus = 'active' | 'used' | 'expired' | 'revoked';
function codeStatus(c: AdminCodeRow, now = Date.now()): CodeStatus {
  if (c.revoked_at) return 'revoked';
  if (c.used_at) return 'used';
  if (new Date(c.expires_at).getTime() <= now) return 'expired';
  return 'active';
}
function codeExpiry(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return i18t('expires in {n} min', { n: Math.max(1, Math.floor(ms / 60000)) });
  if (hours < 48) return i18t('expires in {n} h', { n: hours });
  return i18t('expires in {n} days', { n: Math.floor(hours / 24) });
}

/** Admin access codes: generate single-use codes for the Admin console. */
export function AdminAccessCodes({
  codes,
  onCreate,
  onRevoke,
  toast
}: {
  codes: AdminCodeRow[];
  onCreate: (label: string, days: number) => Promise<AdminCodeRow | null>;
  onRevoke: (id: string) => Promise<void>;
  toast: (msg: string) => void;
}) {
  useLang();
  const [label, setLabel] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<AdminCodeRow | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const sorted = useMemo(() => [...codes].sort((a, b) => b.created_at.localeCompare(a.created_at)), [codes]);
  const active = sorted.filter(c => codeStatus(c) === 'active');
  const past = sorted.filter(c => codeStatus(c) !== 'active');
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(k => k === key ? null : k), 1800);
    } catch {
      toast(i18t('Could not copy — select and copy manually'));
    }
  };
  const generate = async () => {
    setBusy(true);
    const row = await onCreate(label, days);
    setBusy(false);
    if (row) {
      setLatest(row);
      setLabel('');
    }
  };
  return <section className="c-panel">
      <div className="c-panel-head">
        <div>
          <h2>{i18t("Admin access codes")}</h2>
          <div className="sub">{i18t("Generate a single-use code for the read-only Admin console. When someone enters it in NILGOON → Dashboard menu → Admin, their account becomes an Admin automatically. Only you can create these codes.")}</div>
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
          <label className="c-label" htmlFor="admin-code-label">{i18t("Label (optional)")}</label>
          <input id="admin-code-label" className="c-input" value={label} maxLength={60} onChange={e => setLabel(e.target.value)} placeholder={i18t("e.g. Admin — Nika")} />
        </div>
        <div>
          <label className="c-label" htmlFor="admin-code-days">{i18t("Expires after")}</label>
          <select id="admin-code-days" className="c-select" value={days} onChange={e => setDays(Number(e.target.value))}>
            <option value={1}>{i18t("1 day")}</option>
            <option value={3}>{i18t("3 days")}</option>
            <option value={7}>{i18t("7 days")}</option>
            <option value={14}>{i18t("14 days")}</option>
            <option value={30}>{i18t("30 days")}</option>
          </select>
        </div>
        <button className="btn btn-primary" type="button" onClick={generate} disabled={busy}>
          <IconCheck size={15} /> {busy ? i18t('Generating…') : i18t('Generate admin code')}
        </button>
      </div>

      {latest && codeStatus(latest) === 'active' && <div className="c-notice owner-notice" style={{
      marginTop: 14,
      display: 'block'
    }}>
          <div style={{
        fontWeight: 700,
        marginBottom: 8
      }}>{i18t("New admin access code — share it privately")}</div>
          <div className="invite-share">
            <span className="code-chip">
              {latest.code}
              <button type="button" onClick={() => copy(latest.code, 'adm-latest')} aria-label={i18t("Copy admin code")}>
                {copied === 'adm-latest' ? <IconCheck size={15} /> : <IconCopy size={15} />}
              </button>
            </span>
            <span style={{
          fontSize: 12,
          color: 'var(--text-soft)'
        }}>
              {latest.label ? `${latest.label} · ` : ''}
              {codeExpiry(latest.expires_at)}
            </span>
          </div>
          <div style={{
        fontSize: 12,
        color: 'var(--text-muted)',
        marginTop: 8
      }}>{i18t("The person signs in, opens the panels menu → Dashboard → Admin, enters this code, and immediately gets the read-only Admin console. The code works once and never grants Owner.")}</div>
        </div>}

      {active.length > 0 && <div style={{
      marginTop: 14
    }}>
          <label className="c-label">{i18t("Active codes (")}{active.length})</label>
          <div className="alert-list">
            {active.map(c => <div key={c.id} className="alert-card" style={{
          ['--ac' as string]: 'var(--amber-400)'
        }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {c.label || i18t('Admin access code')}
                    <span className="pill none pill-sm">{i18t("Unused")}</span>
                  </div>
                  <div className="alert-meta">{i18t("Created")}{new Date(c.created_at).toLocaleString(localeFor(getLang()))} · {codeExpiry(c.expires_at)}{i18t("· single use")}</div>
                  <div className="invite-share" style={{
              marginTop: 9
            }}>
                    <span className="code-chip">
                      {c.code}
                      <button type="button" onClick={() => copy(c.code, c.id)} aria-label={i18t('Copy admin code {code}', { code: c.code })}>
                        {copied === c.id ? <IconCheck size={15} /> : <IconCopy size={15} />}
                      </button>
                    </span>
                  </div>
                </div>
                <div className="alert-actions">
                  <button className="btn btn-danger btn-sm" type="button" onClick={() => {
              if (window.confirm(i18t('Cancel this admin access code? It will stop working immediately.'))) onRevoke(c.id);
            }}>{i18t("Cancel code")}</button>
                </div>
              </div>)}
          </div>
        </div>}

      {past.length > 0 && <div style={{
      marginTop: 16
    }}>
          <label className="c-label">{i18t("Code history (")}{past.length})</label>
          <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Code")}</th>
                  <th>{i18t("Label")}</th>
                  <th>{i18t("Status")}</th>
                  <th>{i18t("Used by")}</th>
                  <th>{i18t("Created")}</th>
                  <th>{i18t("Expires")}</th>
                </tr>
              </thead>
              <tbody>
                {past.map(c => {
              const st = codeStatus(c);
              return <tr key={c.id} className="no-hover">
                      <td data-label={i18t("Code")}>
                        <code>{c.code}</code>
                      </td>
                      <td data-label={i18t("Label")}>{c.label || '—'}</td>
                      <td data-label={i18t("Status")}>
                        <span className={`pill ${st === 'used' ? 'good' : st === 'revoked' ? 'attention' : 'none'} pill-sm`}>
                          {st === 'used' ? i18t('Used') : st === 'revoked' ? i18t('Cancelled') : i18t('Expired')}
                        </span>
                      </td>
                      <td data-label={i18t("Used by")}>{c.used_by_email || '—'}</td>
                      <td data-label={i18t("Created")}>{c.created_at.slice(0, 10)}</td>
                      <td data-label={i18t("Expires")}>{c.expires_at.slice(0, 10)}</td>
                    </tr>;
            })}
              </tbody>
            </table>
          </div>
        </div>}
      {codes.length === 0 && <div className="c-chart-note" style={{
      marginTop: 12
    }}>{i18t("No admin access codes yet. Generate one above and send it privately.")}</div>}
    </section>;
}
