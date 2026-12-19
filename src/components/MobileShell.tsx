import type { ReactNode } from 'react';
import type { Route } from '../lib/nav';
import { MOBILE_TITLES, NAV, type NavEntry } from '../lib/nav';
import { IconPlus, IconSun, IconMoon, IconSearch } from './icons';
import teamMark from '../assets/nilgoon-mark.png';

/** Phone application shell: sticky app bar + scrolling body + fixed tab bar. */
export function MobileShell({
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
}) {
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
          <button className="m-cta" onClick={onOpenCheck}>
            <IconPlus size={16} />
            {hasToday ? 'Edit' : 'Check-in'}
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
    </div>
  );
}
