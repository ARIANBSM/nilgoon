import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MyAccount } from '../lib/roles';
import { redeemAdminAccessCode, redeemCoachAccessCode } from '../lib/roles';
import {
  IconGrid,
  IconCrown,
  IconUsers,
  IconShield,
  IconChevronRight,
  IconChevronDown,
  IconClose,
  IconLock,
} from './icons';
import teamMark from '../assets/nilgoon-mark.png';

type PanelKey = 'owner' | 'coach' | 'admin';
type PanelTone = 'violet' | 'cyan' | 'amber';

interface PanelDef {
  key: PanelKey;
  label: string;
  sub: string;
  path: string;
  tone: PanelTone;
  icon: typeof IconCrown;
  /** Account already holds this role / access. */
  open: boolean;
}

const ROLE_LABEL: Record<MyAccount['role'], string> = {
  athlete: 'Athlete',
  coach: 'Coach',
  admin: 'Admin',
  owner: 'Owner',
};

const ROLE_TONE: Record<MyAccount['role'], string> = {
  athlete: 'blue',
  coach: 'cyan',
  admin: 'amber',
  owner: 'violet',
};

function initials(email: string): string {
  const name = (email.split('@')[0] || 'N').replace(/[^a-zA-Z0-9]/g, '');
  return (name.slice(0, 2) || 'NG').toUpperCase();
}

const CODE_COPY: Record<PanelKey, { title: string; lead: string; placeholder: string }> = {
  owner: {
    title: 'Owner code',
    lead: 'Owner access is reserved for the verified Owner account and cannot be granted by a code. Enter a code only if the Owner gave you one for testing.',
    placeholder: 'Owner code',
  },
  coach: {
    title: 'Coach code',
    lead: 'Enter the single-use Coach code from the platform Owner. It unlocks the Coach dashboard and gives this account the approved Coach role.',
    placeholder: 'XXXX-XXXX-XXXX',
  },
  admin: {
    title: 'Admin code',
    lead: 'Enter the single-use Admin code from the platform Owner. It unlocks the read-only Admin console for this account.',
    placeholder: 'ADM-XXXX-XXXX',
  },
};

/** Slide-in panels launcher: Dashboard → Owner · Coach · Admin (code-gated). */
export function PanelDrawer({
  open,
  onClose,
  account,
  email,
  current,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  account: MyAccount;
  email: string;
  current: 'dashboard' | 'admin' | null;
  onNavigate: (path: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [expanded, setExpanded] = useState(false);
  const [codeTarget, setCodeTarget] = useState<PanelKey | null>(null);
  const [codeValue, setCodeValue] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);

  const role = account.role;

  const panels: PanelDef[] = [
    {
      key: 'owner',
      label: 'Owner',
      sub: 'Users, roles, audit & platform settings',
      path: '/owner/overview',
      tone: 'violet',
      icon: IconCrown,
      open: account.isOwner,
    },
    {
      key: 'coach',
      label: 'Coach',
      sub: 'Connected swimmers, check-ins & alerts',
      path: '/coach/overview',
      tone: 'cyan',
      icon: IconUsers,
      open: account.canCoach,
    },
    {
      key: 'admin',
      label: 'Admin',
      sub: 'Read-only user directory & activity',
      path: '/admin',
      tone: 'amber',
      icon: IconShield,
      open: account.isAdmin || account.isOwner,
    },
  ];

  /* body scroll lock + initial focus while the drawer is open */
  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      lastFocus.current?.focus?.();
      setExpanded(false);
      setCodeTarget(null);
      setCodeValue('');
      setCodeError(null);
      setCodeBusy(false);
    };
  }, [open]);

  /* Escape closes the code dialog first, then the drawer */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || codeBusy) return;
      if (codeTarget) {
        setCodeTarget(null);
        setCodeError(null);
      } else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, codeTarget, codeBusy, onClose]);

  /* focus the code input when the dialog opens */
  useEffect(() => {
    if (!codeTarget) return;
    const t = window.setTimeout(() => codeInputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [codeTarget]);

  const openPanel = (p: PanelDef) => {
    if (p.open) {
      onClose();
      onNavigate(p.path);
      return;
    }
    setCodeError(null);
    setCodeValue('');
    setCodeBusy(false);
    setCodeTarget(p.key);
  };

  const closeCodeDialog = () => {
    if (codeBusy) return;
    setCodeTarget(null);
    setCodeError(null);
  };

  const submitCode = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!codeTarget || codeBusy) return;
    const raw = codeValue.trim();
    if (!raw) {
      setCodeError('Enter the code the Owner gave you.');
      return;
    }
    if (codeTarget === 'owner') {
      setCodeError('Owner access cannot be granted by a code. Only the verified Owner account can open the Owner panel.');
      return;
    }
    setCodeBusy(true);
    setCodeError(null);
    try {
      if (codeTarget === 'coach') await redeemCoachAccessCode(raw);
      else await redeemAdminAccessCode(raw);
      /* Role changed in the database — reload straight into the unlocked
         panel so the app boots with the fresh account role. */
      window.location.hash = codeTarget === 'coach' ? '#/coach/overview' : '#/admin';
      window.location.reload();
    } catch (err) {
      setCodeBusy(false);
      setCodeError(err instanceof Error ? err.message : 'Could not verify the code');
    }
  };

  const activeDef = codeTarget ? panels.find((p) => p.key === codeTarget) : null;
  const ActiveIcon = activeDef?.icon ?? null;

  return (
    <div className={`pd-root ${open ? 'open' : ''}`}>
      <div className="pd-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="pd-drawer" role="dialog" aria-modal="true" aria-label="Panels menu" aria-hidden={!open}>
        <div className="pd-head">
          <div className="pd-brand">
            <span className="pd-brand-mark">
              <img src={teamMark} alt="" />
            </span>
            <span className="pd-brand-copy">
              <span className="pd-brand-name">NILGOON</span>
              <span className="pd-brand-sub">Control Center</span>
            </span>
          </div>
          <button ref={closeRef} type="button" className="pd-close" onClick={onClose} aria-label="Close panels menu">
            <IconClose size={17} />
          </button>
        </div>

        <div className="pd-user">
          <span className={`pd-avatar tone-${ROLE_TONE[role]}`}>{initials(email)}</span>
          <span className="pd-user-copy">
            <span className="pd-user-email" title={email}>
              {email}
            </span>
            <span className="pd-user-meta">
              <span className={`pd-role tone-${ROLE_TONE[role]}`}>{ROLE_LABEL[role]}</span>
              <span className="pd-online">Active</span>
            </span>
          </span>
        </div>

        <div className="pd-section-label">Panels</div>

        {/* Dashboard category — expands to Owner · Coach · Admin */}
        <button
          type="button"
          className={`pd-item pd-dash tone-blue ${current === 'dashboard' ? 'is-current' : ''} ${expanded ? 'is-expanded' : ''}`}
          onClick={() => setExpanded((o) => !o)}
          aria-expanded={expanded}
          aria-controls="pd-panel-list"
        >
          <span className="pd-item-icon" aria-hidden="true">
            <IconGrid size={20} />
          </span>
          <span className="pd-item-copy">
            <span className="pd-item-title">
              Dashboard
              {current === 'dashboard' && <span className="pd-chip pd-chip-current">Current</span>}
            </span>
            <span className="pd-item-sub">
              Swimmer app · {panels.filter((p) => p.open).length}/{panels.length} panels unlocked
            </span>
          </span>
          <span className="pd-item-tail pd-dash-tail" aria-hidden="true">
            <IconChevronDown size={18} />
          </span>
        </button>

        <div id="pd-panel-list" className={`pd-sub ${expanded ? 'open' : ''}`}>
          <div className="pd-sub-inner">
            <div className="pd-sub-content">
              {panels.map((p, i) => {
                const Icon = p.icon;
                return (
                  <button
                    key={p.key}
                    type="button"
                    className={`pd-subitem tone-${p.tone} ${p.open ? '' : 'needs-code'} ${current === p.key ? 'is-current' : ''}`}
                    style={{ ['--pd-i' as string]: i }}
                    onClick={() => openPanel(p)}
                    aria-label={`${p.label} panel${p.open ? '' : ' — code required'}`}
                  >
                    <span className="pd-subitem-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="pd-subitem-copy">
                      <span className="pd-subitem-title">
                        {p.label}
                        {current === p.key && <span className="pd-chip pd-chip-current">Current</span>}
                      </span>
                      <span className="pd-subitem-sub">{p.sub}</span>
                    </span>
                    <span className="pd-subitem-tail" aria-hidden="true">
                      {p.open ? (
                        <IconChevronRight size={16} />
                      ) : (
                        <span className="pd-code-chip">
                          <IconLock size={12} /> Code
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pd-foot">
          <IconShield size={13} />
          <span>Owner · Coach · Admin panels need a single-use code issued by the platform Owner.</span>
        </div>
      </aside>

      {/* Access-code dialog */}
      {codeTarget && activeDef && ActiveIcon && (
        <div
          className="pd-code-root"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeCodeDialog();
          }}
        >
          <div
            className={`pd-code-modal tone-${activeDef.tone}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pd-code-title"
          >
            <div className="pd-code-head">
              <span className="pd-code-icon" aria-hidden="true">
                <ActiveIcon size={20} />
              </span>
              <div className="pd-code-headtext">
                <h3 id="pd-code-title">{CODE_COPY[codeTarget].title}</h3>
                <div className="pd-code-sub">Unlock the {activeDef.label} panel</div>
              </div>
              <button
                type="button"
                className="pd-close"
                onClick={closeCodeDialog}
                aria-label="Close code dialog"
                disabled={codeBusy}
              >
                <IconClose size={16} />
              </button>
            </div>

            <p className="pd-code-lead">{CODE_COPY[codeTarget].lead}</p>

            <form onSubmit={submitCode} noValidate>
              <label className="pd-code-label" htmlFor="pd-code-input">
                Access code
              </label>
              <div className="pd-code-row">
                <input
                  ref={codeInputRef}
                  id="pd-code-input"
                  className="pd-code-input"
                  value={codeValue}
                  onChange={(e) => {
                    setCodeValue(e.target.value.toUpperCase());
                    if (codeError) setCodeError(null);
                  }}
                  placeholder={CODE_COPY[codeTarget].placeholder}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={24}
                  disabled={codeBusy}
                />
                <button type="submit" className="pd-code-submit" disabled={codeBusy || !codeValue.trim()}>
                  {codeBusy ? 'Checking…' : 'Unlock'}
                </button>
              </div>
              {codeError && (
                <div className="pd-code-error" role="alert">
                  {codeError}
                </div>
              )}
            </form>

            <div className="pd-code-note">
              Codes are single-use, expire automatically and are created only by the website Owner. Without a valid
              code this account keeps its current role.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
