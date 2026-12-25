import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useState } from 'react';
import { redeemCoachAccessCode } from '../lib/roles';

/**
 * Enter a single-use coach access code issued by the NILGOON Owner.
 * The database validates the code and promotes the account to an approved
 * Coach; the UI only reflects the result.
 */
export function CoachCodeForm({
  initialCode = '',
  onRedeemed,
  note,
  align = 'left'
}: {
  initialCode?: string;
  onRedeemed: () => void;
  note?: string;
  align?: 'left' | 'center';
}) {
  useLang();
  const centered = align === 'center';
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!c) {
      setError(i18t('Enter a coach access code.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await redeemCoachAccessCode(c);
      onRedeemed();
    } catch (err) {
      setError(err instanceof Error ? err.message : i18t('Could not activate coach access'));
    } finally {
      setBusy(false);
    }
  };
  return <form onSubmit={submit} noValidate style={{
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    alignItems: centered ? 'center' : 'flex-start',
    width: '100%'
  }}>
      <div style={{
      display: 'flex',
      gap: 8,
      flexWrap: 'wrap',
      justifyContent: centered ? 'center' : 'flex-start'
    }}>
        <input className="c-input" style={{
        width: 210,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        fontFamily: 'ui-monospace, monospace'
      }} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder={i18t("XXXX-XXXX-XXXX")} aria-label={i18t("Coach access code")} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} />
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>
          {busy ? i18t('Activating…') : i18t('Activate')}
        </button>
      </div>
      {error && <div className="auth-banner err" role="alert" style={{
      marginTop: 4,
      maxWidth: 440,
      width: '100%'
    }}>
          {error}
        </div>}
      {note && <div style={{
      fontSize: 11.5,
      color: 'var(--text-muted)',
      maxWidth: 440
    }}>{note}</div>}
    </form>;
}
