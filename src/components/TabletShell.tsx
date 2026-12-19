import { useState, type ReactNode } from 'react';
import type { Route } from '../lib/nav';
import { NAV, TITLES, type NavEntry } from '../lib/nav';
import { IconPlus, IconSun, IconMoon, IconSearch, IconMenu } from './icons';
import { PanelDrawer } from './PanelDrawer';
import type { MyAccount } from '../lib/roles';
import teamMark from '../assets/nilgoon-mark.png';

/** Tablet shell: icon rail on the left, roomier content column on the right. */
export function TabletShell({
  route,
  onNavigate,
  onOpenCheck,
  hasToday,
  theme,
  onToggleTheme,
  onOpenSearch,
  children,
  dateLabel,
  nav = NAV,
  account,
  email,
  onOpenPanel,
}: {
  route: Route;
  nav?: NavEntry[];
  onNavigate: (r: Route) => void;
  onOpenCheck: () => void;
  hasToday: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  children: ReactNode;
  dateLabel: string;
  account: MyAccount;
  email: string;
  onOpenPanel: (path: string) => void;
}) {
  const [panelsOpen, setPanelsOpen] = useState(false);
  return (
    <div className="app-shell-tablet">
      <aside className="t-rail">
        <div className="t-rail-mark">
          <img src={teamMark} alt="NILGOON" />
        </div>
        {nav.map((n) => {
          const Icon = n.icon;
          const active = route === n.key;
          return (
            <button
              key={n.key}
              className={`t-rail-item ${active ? 'active' : ''}`}
              onClick={() => onNavigate(n.key)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} />
              <span>{n.compact}</span>
              {n.key === 'dashboard' && !hasToday && <span className="t-rail-dot" aria-label="Check-in pending" />}
            </button>
          );
        })}
      </aside>

      <div className="t-main">
        <header className="t-appbar">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="topbar-title">{TITLES[route]}</div>
            <div className="topbar-date">{dateLabel}</div>
          </div>
          <button className="icon-btn" onClick={onOpenSearch} aria-label="Search NILGOON">
            <IconSearch size={16} />
          </button>
          <button className="icon-btn" onClick={onToggleTheme} aria-label="Toggle colour theme">
            {theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn m-menu-btn"
            onClick={() => setPanelsOpen(true)}
            aria-label="Open panels menu"
            aria-haspopup="dialog"
            aria-expanded={panelsOpen}
            title="Panels menu"
          >
            <IconMenu size={18} />
          </button>
          {!hasToday && (
            <button className="btn btn-primary btn-sm" onClick={onOpenCheck}>
              <IconPlus size={15} />
              Morning Check
            </button>
          )}
        </header>
        <div className="t-body" key={route}>
          {children}
        </div>
      </div>
      <PanelDrawer
        open={panelsOpen}
        onClose={() => setPanelsOpen(false)}
        account={account}
        email={email}
        current={route === 'admin' ? 'admin' : route === 'dashboard' ? 'dashboard' : null}
        onNavigate={onOpenPanel}
      />
    </div>
  );
}
