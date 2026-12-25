import type { ReactElement } from 'react';
import {
  IconGrid,
  IconUsers,
  IconAlert,
  IconChart,
  IconList,
  IconInvite,
  IconNote,
  IconSettings,
} from '../components/icons';
import { t } from './i18n/store';

export type CoachPage =
  | 'overview'
  | 'swimmers'
  | 'athlete'
  | 'attention'
  | 'analytics'
  | 'groups'
  | 'invitations'
  | 'notes'
  | 'settings';

export interface CoachRoute {
  page: CoachPage;
  athleteId?: string;
}

export interface CoachNavEntry {
  page: CoachPage;
  label: string;
  short: string;
  icon: (p: { size?: number }) => ReactElement;
}

export const COACH_NAV: CoachNavEntry[] = [
  { page: 'overview', get label() { return t('Overview'); }, get short() { return t('Overview'); }, icon: IconGrid },
  { page: 'swimmers', get label() { return t('My Swimmers'); }, get short() { return t('Swimmers'); }, icon: IconUsers },
  { page: 'attention', get label() { return t('Attention Required'); }, get short() { return t('Attention'); }, icon: IconAlert },
  { page: 'analytics', get label() { return t('Analytics'); }, get short() { return t('Analytics'); }, icon: IconChart },
  { page: 'groups', get label() { return t('Training Groups'); }, get short() { return t('Groups'); }, icon: IconList },
  { page: 'invitations', get label() { return t('Invitations'); }, get short() { return t('Invites'); }, icon: IconInvite },
  { page: 'notes', get label() { return t('Notes'); }, get short() { return t('Notes'); }, icon: IconNote },
  { page: 'settings', get label() { return t('Settings'); }, get short() { return t('Settings'); }, icon: IconSettings },
];

function titles(map: Record<CoachPage, string>): Record<CoachPage, string> {
  const out = {} as Record<CoachPage, string>;
  (Object.keys(map) as CoachPage[]).forEach((k) => {
    Object.defineProperty(out, k, { enumerable: true, get: () => t(map[k]) });
  });
  return out;
}

export const COACH_TITLES: Record<CoachPage, string> = titles({
  overview: 'Team overview',
  swimmers: 'My swimmers',
  athlete: 'Swimmer profile',
  attention: 'Attention required',
  analytics: 'Team analytics',
  groups: 'Training groups',
  invitations: 'Invitations',
  notes: 'Coach notes',
  settings: 'Settings',
});

const PAGES: CoachPage[] = COACH_NAV.map((n) => n.page);

/** Parse `#/coach/<page>[/<athleteId>]`. Returns null for non-coach hashes. */
export function parseCoachHash(hash: string): CoachRoute | null {
  const raw = hash.replace(/^#\/?/, '').split('?')[0];
  const parts = raw.split('/').filter(Boolean);
  if (parts[0] !== 'coach' || parts.length < 2) return null;
  const page = parts[1] as CoachPage;
  if (!PAGES.includes(page)) return { page: 'overview' };
  if (page === 'swimmers' && parts[2]) return { page: 'athlete', athleteId: decodeURIComponent(parts[2]) };
  if (page === 'athlete' && parts[2]) return { page: 'athlete', athleteId: decodeURIComponent(parts[2]) };
  return { page };
}

export function coachHash(page: CoachPage, athleteId?: string): string {
  if (page === 'athlete' && athleteId) return `/coach/swimmers/${encodeURIComponent(athleteId)}`;
  return `/coach/${page}`;
}
