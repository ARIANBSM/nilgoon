import { useEffect, useRef } from 'react';
import type { MyAccount } from '../lib/roles';
import {
  IconGrid,
  IconCrown,
  IconUsers,
  IconShield,
  IconChevronRight,
  IconClose,
  IconLock,
} from './icons';
import teamMark from '../assets/nilgoon-mark.png';

type PanelKey = 'dashboard' | 'owner' | 'coach' | 'admin';
type RowState = 'current' | 'ready' | 'locked';

interface PanelRow {
  key: PanelKey;
  label: string;
  sub: string;
  path: string;
  tone: 'blue' | 'violet' | 'cyan' | 'amber';
  state: RowState;
  badge?: string;
}

function buildRows(account: MyAccount, current: PanelKey | null): PanelRow[] {
  const rows: PanelRow[] = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      sub: 'Swimmer app · readiness, routine & training',
      path: '/dashboard',
      tone: 'blue',
      state: current === 'dashboard' ? 'current' : 'ready',
    },
  ];

  if (account.isOwner) {
    rows.push({
      key: 'owner',
      label: 'Owner',
      sub: 'Users, roles, audit & platform settings',
      path: '/owner/overview',
      tone: 'violet',
      state: 'ready',
    });
  }

  if (account.canCoach) {
    rows.push({
      key: 'coach',
      label: 'Coach',
      sub: 'Connected swimmers, check-ins & alerts',
      path: '/coach/overview',
      tone: 'cyan',
      state: 'ready',
    });
  } else if (account.isOwner) {
    rows.push({
      key: 'coach',
      label: 'Coach',
      sub: 'Requires an approved Coach role',
      path: '/coach/overview',
      tone: 'cyan',
      state: 'locked',
      badge: 'Locked',
    });
  }

  if (account.isAdmin || account.isOwner) {
    rows.push({
      key: 'admin',
      label: 'Admin',
      sub: 'Read-only user directory & activity',
      path: '/admin',
      tone: 'amber',
      state: current === 'admin' ? 'current' : 'ready',
    });
  }

  return rows;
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

/** Slide-in panels launcher (Dashboard · Owner · Coach · Admin). */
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
  current: PanelKey | null;
  onNavigate: (path: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const rows = buildRows(account, current);
  const role = account.role;

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      lastFocus.current?.focus?.();
    };
  }, [open, onClose]);

  const pick = (row: PanelRow) => {
    if (row.state === 'locked') return;
    onClose();
    onNavigate(row.path);
  };

  return (
    <div className={`pd-root ${open ? 'open' : ''}`}>
      <div className="pd-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        className="pd-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Panels menu"
        aria-hidden={!open}
      >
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

        <div className="pd-section-label">Switch panel</div>

        <nav className="pd-items" aria-label="Panels">
          {rows.map((row, i) => {
            const Icon =
              row.key === 'dashboard'
                ? IconGrid
                : row.key === 'owner'
                  ? IconCrown
                  : row.key === 'coach'
                    ? IconUsers
                    : IconShield;
            const locked = row.state === 'locked';
            const isCurrent = row.state === 'current';
            return (
              <button
                key={row.key}
                type="button"
                className={`pd-item tone-${row.tone} ${isCurrent ? 'is-current' : ''} ${locked ? 'is-locked' : ''}`}
                style={{ ['--pd-i' as string]: i }}
                onClick={() => pick(row)}
                aria-disabled={locked}
                disabled={locked}
                aria-current={isCurrent ? 'page' : undefined}
              >
                <span className="pd-item-icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <span className="pd-item-copy">
                  <span className="pd-item-title">
                    {row.label}
                    {isCurrent && <span className="pd-chip pd-chip-current">Current</span>}
                    {row.key === 'owner' && !isCurrent && <span className="pd-chip pd-chip-owner">Owner</span>}
                    {row.key === 'admin' && !isCurrent && <span className="pd-chip pd-chip-admin">Admin</span>}
                  </span>
                  <span className="pd-item-sub">{row.sub}</span>
                </span>
                <span className="pd-item-tail" aria-hidden="true">
                  {locked ? <IconLock size={15} /> : <IconChevronRight size={17} />}
                </span>
              </button>
            );
          })}
        </nav>

        {rows.length === 1 && (
          <div className="pd-empty-note">
            No other panels are assigned to this account. Panel access is granted by the platform Owner.
          </div>
        )}

        <div className="pd-foot">
          <IconShield size={13} />
          <span>Panel access is enforced by your account role.</span>
        </div>
      </aside>
    </div>
  );
}
