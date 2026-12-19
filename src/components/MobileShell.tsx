import { useState, type ReactNode } from 'react';
import type { Route } from '../lib/nav';
import { MOBILE_TITLES, NAV, type NavEntry } from '../lib/nav';
import { IconSun, IconMoon, IconSearch, IconMenu } from './icons';
import { PanelDrawer } from './PanelDrawer';
import type { MyAccount } from '../lib/roles';
import teamMark from '../assets/nilgoon-mark.png';

/** Phone application shell: sticky app bar + scrolling body + fixed tab bar. */
export function MobileShell({
  route,
  onNavigate,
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
  onOpenCheck?: () => void;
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  return (
    <div className="app-shell-mobile">
      <header className={`m-appbar route-${route}`}>
        <div className="m-appbar-id">
          <div className="m-appbar-mark">
            <img src={teamMark} alt="NILGOON" />
          </div>
          <div className="m-appbar-titles">
            <div className="m-appbar-title">{MOBILE_TITLES[route]}</div>
            <div className="m-appbar-date">{dateLabel}</div>
          </div>
        </div>
        <div className="m-appbar-actions">
          <button className="m-iconbtn" onClick={onOpenSearch} aria-label="Search NILGOON">
            <IconSearch size={17} />
          </button>
          <button className="m-iconbtn" onClick={onToggleTheme} aria-label="Toggle colour theme">
            {theme === 'light' ? <IconMoon size={17} /> : <IconSun size={17} />}
          </button>
          <button
            type="button"
            className="m-iconbtn m-menu-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open panels menu"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
          >
            <IconMenu size={20} />
          </button>
        </div>
      </header>

      <div className="m-body" key={route} data-route={route}>
        {children}
      </div>

      <nav className="m-tabbar" aria-label="Primary">
        {nav.filter((n) => n.key !== 'methodology').map((n) => {
          const Icon = n.icon;
          const active = route === n.key;
          const label = n.key === 'profile' ? 'You' : n.short;
          return (
            <button
              key={n.key}
              className={`m-tab tab-${n.key} ${active ? 'active' : ''}`}
              onClick={() => onNavigate(n.key)}
              aria-current={active ? 'page' : undefined}
              aria-label={n.label}
            >
              <Icon size={21} />
              <span>{label}</span>
              {n.key === 'dashboard' && !hasToday && <span className="m-tab-dot" aria-label="Check-in pending" />}
            </button>
          );
        })}
      </nav>

      <PanelDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        account={account}
        email={email}
        current={route === 'admin' ? 'admin' : route === 'dashboard' ? 'dashboard' : null}
        onNavigate={onOpenPanel}
      />
    </div>
  );
}
