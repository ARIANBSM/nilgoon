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
  if (hours < 1) return `expires in ${Math.max(1, Math.floor(ms / 60000))} min`;
  if (hours < 48) return `expires in ${hours} h`;
  return `expires in ${Math.floor(hours / 24)} days`;
}

/** Admin access codes: generate single-use codes for the Admin console. */
export function AdminAccessCodes({
  codes,
  onCreate,
  onRevoke,
  toast,
}: {
  codes: AdminCodeRow[];
  onCreate: (label: string, days: number) => Promise<AdminCodeRow | null>;
  onRevoke: (id: string) => Promise<void>;
  toast: (msg: string) => void;
}) {
  const [label, setLabel] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<AdminCodeRow | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...codes].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [codes],
  );
  const active = sorted.filter((c) => codeStatus(c) === 'active');
  const past = sorted.filter((c) => codeStatus(c) !== 'active');

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((k) => (k === key ? null : k)), 1800);
    } catch {
      toast('Could not copy — select and copy manually');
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

  return (
    <section className="c-panel">
      <div className="c-panel-head">
        <div>
          <h2>Admin access codes</h2>
          <div className="sub">
            Generate a single-use code for the read-only Admin console. When someone enters it in NILGOON → Dashboard
            menu → Admin, their account becomes an Admin automatically. Only you can create these codes.
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
          <label className="c-label" htmlFor="admin-code-label">
            Label (optional)
          </label>
          <input
            id="admin-code-label"
            className="c-input"
            value={label}
            maxLength={60}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Admin — Nika"
          />
        </div>
        <div>
          <label className="c-label" htmlFor="admin-code-days">
            Expires after
          </label>
          <select
            id="admin-code-days"
            className="c-select"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </div>
        <button className="btn btn-primary" type="button" onClick={generate} disabled={busy}>
          <IconCheck size={15} /> {busy ? 'Generating…' : 'Generate admin code'}
        </button>
      </div>

      {latest && codeStatus(latest) === 'active' && (
        <div className="c-notice owner-notice" style={{ marginTop: 14, display: 'block' }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>New admin access code — share it privately</div>
          <div className="invite-share">
            <span className="code-chip">
              {latest.code}
              <button type="button" onClick={() => copy(latest.code, 'adm-latest')} aria-label="Copy admin code">
                {copied === 'adm-latest' ? <IconCheck size={15} /> : <IconCopy size={15} />}
              </button>
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
              {latest.label ? `${latest.label} · ` : ''}
              {codeExpiry(latest.expires_at)}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
            The person signs in, opens the panels menu → Dashboard → Admin, enters this code, and immediately gets the
            read-only Admin console. The code works once and never grants Owner.
          </div>
        </div>
      )}

      {active.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <label className="c-label">Active codes ({active.length})</label>
          <div className="alert-list">
            {active.map((c) => (
              <div key={c.id} className="alert-card" style={{ ['--ac' as string]: 'var(--amber-400)' }}>
                <div className="alert-main">
                  <div className="alert-title">
                    {c.label || 'Admin access code'}
                    <span className="pill none pill-sm">Unused</span>
                  </div>
                  <div className="alert-meta">
                    Created {new Date(c.created_at).toLocaleString()} · {codeExpiry(c.expires_at)} · single use
                  </div>
                  <div className="invite-share" style={{ marginTop: 9 }}>
                    <span className="code-chip">
                      {c.code}
                      <button type="button" onClick={() => copy(c.code, c.id)} aria-label={`Copy admin code ${c.code}`}>
                        {copied === c.id ? <IconCheck size={15} /> : <IconCopy size={15} />}
                      </button>
                    </span>
                  </div>
                </div>
                <div className="alert-actions">
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={() => {
                      if (window.confirm('Cancel this admin access code? It will stop working immediately.'))
                        onRevoke(c.id);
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

      {past.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <label className="c-label">Code history ({past.length})</label>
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
                {past.map((c) => {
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
          No admin access codes yet. Generate one above and send it privately.
        </div>
      )}
    </section>
  );
}
