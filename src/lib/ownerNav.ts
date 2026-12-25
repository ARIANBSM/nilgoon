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
import { t } from './i18n/store';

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
  { page: 'overview', get label() { return t('System Overview'); }, get short() { return t('Overview'); }, icon: IconGrid },
  { page: 'users', get label() { return t('User Management'); }, get short() { return t('Users'); }, icon: IconUsers },
  { page: 'roles', get label() { return t('Role Management'); }, get short() { return t('Roles'); }, icon: IconShield },
  { page: 'coaches', get label() { return t('Coach Management'); }, get short() { return t('Coaches'); }, icon: IconPulse },
  { page: 'admins', get label() { return t('Admin Management'); }, get short() { return t('Admins'); }, icon: IconUser },
  { page: 'audit', get label() { return t('Security & Audit Logs'); }, get short() { return t('Audit'); }, icon: IconNote },
  { page: 'settings', get label() { return t('Platform Settings'); }, get short() { return t('Settings'); }, icon: IconSettings },
];

function titles(map: Record<OwnerPage, string>): Record<OwnerPage, string> {
  const out = {} as Record<OwnerPage, string>;
  (Object.keys(map) as OwnerPage[]).forEach((k) => {
    Object.defineProperty(out, k, { enumerable: true, get: () => t(map[k]) });
  });
  return out;
}

export const OWNER_TITLES: Record<OwnerPage, string> = titles({
  overview: 'Owner control panel',
  users: 'User management',
  roles: 'Role management',
  coaches: 'Coach management',
  admins: 'Admin management',
  audit: 'Security & audit logs',
  settings: 'Platform settings',
});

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
