import type { ReactElement } from 'react';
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
export const NAV: NavEntry[] = [
  { key: 'dashboard', label: 'Dashboard', short: 'Home', compact: 'Home', icon: IconGrid },
  { key: 'performance', label: 'Performance', short: 'Scores', compact: 'Scores', icon: IconGauge },
  { key: 'training', label: 'Training', short: 'Load', compact: 'Load', icon: IconDumbbell },
  { key: 'history', label: 'History', short: 'Log', compact: 'Log', icon: IconList },
  { key: 'routine', label: 'Daily Routine', short: 'Daily Routine', compact: 'Routine', icon: IconNotebookPen },
  { key: 'profile', label: 'Profile', short: 'Profile', compact: 'You', icon: IconUser },
  { key: 'methodology', label: 'Methodology', short: 'Methods', compact: 'Methods', icon: IconBook },
];

const ADMIN_ENTRY: NavEntry = { key: 'admin', label: 'Admin console', short: 'Admin', compact: 'Admin', icon: IconShield };

/** Role-based navigation: only active Admins get the read-only admin console. */
export function navFor(isAdmin: boolean): NavEntry[] {
  return isAdmin ? [...NAV, ADMIN_ENTRY] : NAV;
}

const ROUTES: Route[] = [...NAV.map((n) => n.key), 'connect', 'admin'];

export const TITLES: Record<Route, string> = {
  dashboard: 'Dashboard',
  performance: 'Performance',
  training: 'Training load',
  history: 'History',
  routine: 'Daily Routine',
  profile: 'Swimmer profile',
  methodology: 'Methodology',
  connect: 'Coach connection',
  admin: 'Admin console',
};

/** Shorter headings so a phone header never truncates. */
export const MOBILE_TITLES: Record<Route, string> = {
  dashboard: 'Today',
  performance: 'Scores',
  training: 'Training load',
  history: 'History',
  routine: 'Daily Routine',
  profile: 'Profile',
  methodology: 'Methods',
  connect: 'Coach',
  admin: 'Admin',
};

/** Parse the URL hash into a known swimmer-shell route, or null. */
export function routeFromHash(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, '').split('?')[0] as Route;
  return ROUTES.includes(h) ? h : null;
}
