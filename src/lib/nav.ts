import type { ReactElement } from 'react';
import { IconGrid, IconGauge, IconDumbbell, IconList, IconUser, IconBook, IconUsers } from '../components/icons';

export type Route = 'dashboard' | 'performance' | 'training' | 'history' | 'profile' | 'methodology' | 'coach';

export type NavEntry = {
  key: Route;
  label: string;
  short: string;
  /** Two-word label used by the tablet rail where there is room. */
  compact: string;
  icon: (p: { size?: number }) => ReactElement;
};

/** Single source of navigation truth shared by the desktop, tablet and mobile shells. */
export const NAV: NavEntry[] = [
  { key: 'dashboard', label: 'Dashboard', short: 'Home', compact: 'Home', icon: IconGrid },
  { key: 'performance', label: 'Performance', short: 'Scores', compact: 'Scores', icon: IconGauge },
  { key: 'training', label: 'Training', short: 'Load', compact: 'Load', icon: IconDumbbell },
  { key: 'history', label: 'History', short: 'Log', compact: 'Log', icon: IconList },
  { key: 'profile', label: 'Profile', short: 'Profile', compact: 'You', icon: IconUser },
  { key: 'methodology', label: 'Methodology', short: 'Methods', compact: 'Methods', icon: IconBook },
  { key: 'coach', label: 'Coach', short: 'Coach', compact: 'Coach', icon: IconUsers },
];

export const TITLES: Record<Route, string> = {
  dashboard: 'Dashboard',
  performance: 'Performance',
  training: 'Training load',
  history: 'History',
  profile: 'Swimmer profile',
  methodology: 'Methodology',
  coach: 'Coach connection',
};

/** Shorter headings so a phone header never truncates. */
export const MOBILE_TITLES: Record<Route, string> = {
  dashboard: 'Today',
  performance: 'Scores',
  training: 'Training load',
  history: 'History',
  profile: 'Profile',
  methodology: 'Methods',
  coach: 'Coach',
};

/** Parse the URL hash into a known route, or null when it is absent/unknown. */
export function routeFromHash(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, '').split('?')[0] as Route;
  return NAV.some((n) => n.key === h) ? h : null;
}
