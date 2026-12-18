import { useState } from 'react';
import type { ReactNode } from 'react';
import type { CoachPage, CoachRoute } from '../../lib/coachNav';
import { COACH_NAV, COACH_TITLES, coachHash } from '../../lib/coachNav';
import { fmtLong, todayISO } from '../../lib/utils';
import { IconMenu, IconClose, IconMoon, IconSun, IconArrowRight, IconPulse } from '../icons';
import teamMark from '../../assets/nilgoon-mark.png';

export function CoachShell({
  route,
  navigate,
  email,
  name,
  roleLabel,
  isAdmin,
  attentionCount,
  theme,
  onToggleTheme,
  onSignOut,
  onOpenSwimmerApp,
  children,
}: {
  route: CoachRoute;
  navigate: (hash: string) => void;
  email: string;
  name: string;
  roleLabel: string;
  isAdmin: boolean;
  attentionCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onOpenSwimmerApp: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const go = (page: CoachPage) => {
    setOpen(false);
    navigate(coachHash(page));
  };
  const items = COACH_NAV.filter((n) => !n.adminOnly || isAdmin);
  const activePage: CoachPage = route.page;

  return (
    <div className="coach-app">
      <aside className={`coach-side${open ? ' open' : ''}`} aria-label="Coach navigation">
        <div className="coach-brand">
          <div className="brand-mark">
            <img src={teamMark} alt="NILGOON team logo" />
          </div>
          <div>
            <div className="brand-name">NILGOON</div>
            <div className="brand-sub">Coach dashboard</div>
          </div>
          <button className="coach-side-close" onClick={() => setOpen(false)} aria-label="Close menu" type="button">
            <IconClose size={18} />
          </button>
        </div>

        <nav className="coach-nav">
          {items.map((n) => {
            const Icon = n.icon;
            return (
              <button
                key={n.page}
                type="button"
                className={`coach-nav-item${activePage === n.page || (n.page === 'swimmers' && activePage === 'athlete') ? ' active' : ''}`}
                onClick={() => go(n.page)}
                aria-current={activePage === n.page ? 'page' : undefined}
              >
                <Icon size={18} />
                <span>{n.label}</span>
                {n.page === 'attention' && attentionCount > 0 && (
                  <span className="coach-nav-badge" aria-label={`${attentionCount} swimmers needing attention`}>
                    {attentionCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="coach-side-foot">
          <div className="coach-account">
            <div className="coach-account-name">{name || email}</div>
            <div className="coach-account-email" title={email}>
              {email}
            </div>
            <div className="coach-role-chip">{roleLabel}</div>
          </div>
          <button className="coach-side-btn" type="button" onClick={onOpenSwimmerApp}>
            <IconPulse size={16} />
            My swimmer app
            <IconArrowRight size={14} />
          </button>
          <div className="coach-side-row">
            <button className="coach-side-btn" type="button" onClick={onToggleTheme}>
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
              {theme === 'light' ? 'Dark theme' : 'Light theme'}
            </button>
            <button className="coach-side-btn danger" type="button" onClick={onSignOut}>
              Log out
            </button>
          </div>
        </div>
      </aside>

      {open && <div className="coach-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="coach-main">
        <header className="coach-top">
          <button className="coach-burger" type="button" onClick={() => setOpen(true)} aria-label="Open menu">
            <IconMenu size={20} />
          </button>
          <div className="coach-top-titles">
            <div className="coach-top-title">{COACH_TITLES[activePage]}</div>
            <div className="coach-top-sub">{fmtLong(todayISO())}</div>
          </div>
          <div className="coach-top-right">
            <span className="coach-top-tag">Coach workspace</span>
          </div>
        </header>
        <main className="coach-page" id="coach-main">
          {children}
        </main>
      </div>
    </div>
  );
}
