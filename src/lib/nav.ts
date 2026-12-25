import type { ReactElement } from 'react';
import { t } from './i18n/store';
import { IconGrid, IconGauge, IconDumbbell, IconList, IconUser, IconBook, IconShield, IconNotebookPen } from '../components/icons';

/**
 * Routes inside the swimmer application shell.
 * NOTE: the Coach Dashboard is intentionally NOT a swimmer tab. It lives at
 * #/coach/* and is only rendered for accounts the Owner has made Coach.
 * `connect` is the swimmer-side coach-connection screen (reached from Profile
 * or an invitation link, never a public tab).
 */
export type Route = 'dashboard' | 'performance' | 'training' | 'history' | 'routine' | 'profile' | 'methodology' | 'connect' | 'admin';

export type NavEntry = {
  key: Route;
  label: string;
  short: string;
  /** Two-word label used by the tablet rail where there is room. */
  compact: string;
  icon: (p: { size?: number }) => ReactElement;
};

/** Default swimmer navigation — identical for every account. */
/* Labels are getters so they follow the active language at read time. */
function entry(key: Route, label: string, short: string, compact: string, icon: NavEntry['icon']): NavEntry {
  return {
    key,
    icon,
    get label() { return t(label); },
    get short() { return t(short); },
    get compact() { return t(compact); },
  };
}

export const NAV: NavEntry[] = [
  entry('dashboard', 'Dashboard', 'Home', 'Home', IconGrid),
  entry('performance', 'Performance', 'Scores', 'Scores', IconGauge),
  entry('training', 'Training', 'Load', 'Load', IconDumbbell),
  entry('history', 'History', 'Log', 'Log', IconList),
  entry('routine', 'Daily Routine', 'Daily Routine', 'Routine', IconNotebookPen),
  entry('profile', 'Profile', 'Profile', 'You', IconUser),
  entry('methodology', 'Methodology', 'Methods', 'Methods', IconBook),
];

const ADMIN_ENTRY: NavEntry = entry('admin', 'Admin console', 'Admin', 'Admin', IconShield);

/** Role-based navigation: only active Admins get the read-only admin console. */
export function navFor(isAdmin: boolean): NavEntry[] {
  return isAdmin ? [...NAV, ADMIN_ENTRY] : NAV;
}

const ROUTES: Route[] = [...NAV.map((n) => n.key), 'connect', 'admin'];

function titles(map: Record<Route, string>): Record<Route, string> {
  const out = {} as Record<Route, string>;
  (Object.keys(map) as Route[]).forEach((k) => {
    Object.defineProperty(out, k, { enumerable: true, get: () => t(map[k]) });
  });
  return out;
}

export const TITLES: Record<Route, string> = titles({
  dashboard: 'Dashboard',
  performance: 'Performance',
  training: 'Training load',
  history: 'History',
  routine: 'Daily Routine',
  profile: 'Swimmer profile',
  methodology: 'Methodology',
  connect: 'Coach connection',
  admin: 'Admin console',
});

/** Shorter headings so a phone header never truncates. */
export const MOBILE_TITLES: Record<Route, string> = titles({
  dashboard: 'Today',
  performance: 'Scores',
  training: 'Training load',
  history: 'History',
  routine: 'Daily Routine',
  profile: 'Profile',
  methodology: 'Methods',
  connect: 'Coach',
  admin: 'Admin',
});

/** Parse the URL hash into a known swimmer-shell route, or null. */
export function routeFromHash(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, '').split('?')[0] as Route;
  return ROUTES.includes(h) ? h : null;
}
