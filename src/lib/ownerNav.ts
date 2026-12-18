import type { ReactElement } from 'react';
import {
  IconGrid,
  IconUsers,
  IconShield,
  IconNote,
  IconSettings,
  IconPulse,
  IconUser,
} from '../components/icons';

export type OwnerPage = 'overview' | 'users' | 'roles' | 'coaches' | 'admins' | 'audit' | 'settings';

export interface OwnerRoute {
  page: OwnerPage;
}

export interface OwnerNavEntry {
  page: OwnerPage;
  label: string;
  short: string;
  icon: (p: { size?: number }) => ReactElement;
}

export const OWNER_NAV: OwnerNavEntry[] = [
  { page: 'overview', label: 'System Overview', short: 'Overview', icon: IconGrid },
  { page: 'users', label: 'User Management', short: 'Users', icon: IconUsers },
  { page: 'roles', label: 'Role Management', short: 'Roles', icon: IconShield },
  { page: 'coaches', label: 'Coach Management', short: 'Coaches', icon: IconPulse },
  { page: 'admins', label: 'Admin Management', short: 'Admins', icon: IconUser },
  { page: 'audit', label: 'Security & Audit Logs', short: 'Audit', icon: IconNote },
  { page: 'settings', label: 'Platform Settings', short: 'Settings', icon: IconSettings },
];

export const OWNER_TITLES: Record<OwnerPage, string> = {
  overview: 'Owner control panel',
  users: 'User management',
  roles: 'Role management',
  coaches: 'Coach management',
  admins: 'Admin management',
  audit: 'Security & audit logs',
  settings: 'Platform settings',
};

const PAGES: OwnerPage[] = OWNER_NAV.map((n) => n.page);

/** Dedicated Owner route: #/owner/<page>. Returns null for everything else. */
export function parseOwnerHash(hash: string): OwnerRoute | null {
  const raw = hash.replace(/^#\/?/, '').split('?')[0];
  const parts = raw.split('/').filter(Boolean);
  if (parts[0] !== 'owner') return null;
  const page = (parts[1] ?? 'overview') as OwnerPage;
  return { page: PAGES.includes(page) ? page : 'overview' };
}

export function ownerHash(page: OwnerPage): string {
  return `/owner/${page}`;
}
