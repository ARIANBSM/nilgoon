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
  IconShield,
} from '../components/icons';

export type CoachPage =
  | 'overview'
  | 'swimmers'
  | 'athlete'
  | 'attention'
  | 'analytics'
  | 'groups'
  | 'invitations'
  | 'notes'
  | 'settings'
  | 'admin';

export interface CoachRoute {
  page: CoachPage;
  athleteId?: string;
}

export interface CoachNavEntry {
  page: CoachPage;
  label: string;
  short: string;
  icon: (p: { size?: number }) => ReactElement;
  adminOnly?: boolean;
}

export const COACH_NAV: CoachNavEntry[] = [
  { page: 'overview', label: 'Overview', short: 'Overview', icon: IconGrid },
  { page: 'swimmers', label: 'My Swimmers', short: 'Swimmers', icon: IconUsers },
  { page: 'attention', label: 'Attention Required', short: 'Attention', icon: IconAlert },
  { page: 'analytics', label: 'Analytics', short: 'Analytics', icon: IconChart },
  { page: 'groups', label: 'Training Groups', short: 'Groups', icon: IconList },
  { page: 'invitations', label: 'Invitations', short: 'Invites', icon: IconInvite },
  { page: 'notes', label: 'Notes', short: 'Notes', icon: IconNote },
  { page: 'settings', label: 'Settings', short: 'Settings', icon: IconSettings },
  { page: 'admin', label: 'Admin & Approvals', short: 'Admin', icon: IconShield, adminOnly: true },
];

export const COACH_TITLES: Record<CoachPage, string> = {
  overview: 'Team overview',
  swimmers: 'My swimmers',
  athlete: 'Swimmer profile',
  attention: 'Attention required',
  analytics: 'Team analytics',
  groups: 'Training groups',
  invitations: 'Invitations',
  notes: 'Coach notes',
  settings: 'Settings',
  admin: 'Admin & approvals',
};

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
