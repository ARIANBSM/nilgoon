import type { MorningCheck, NilgoonData, Profile, Settings, TrainingSession, ISODate } from './types';
import { sleepDurationMinutes } from './utils';

const KEY = 'nilgoon.data.v1';

export const DEFAULT_PROFILE: Profile = {
  fullName: '',
  birthYear: null,
  stroke: 'Freestyle',
  level: 'Club',
  weeklyHours: null,
  sleepNeedHours: 8,
  club: '',
};

export const DEFAULT_SETTINGS: Settings = { theme: 'dark', unitDistance: 'm', uiRev: 2, motion: 'system' };
/* Interface language is kept in its own storage key (nilgoon.lang.v1, see lib/i18n/core.ts),
   so the guest language survives independently and is never lost when records are cleared. */
export const LANGUAGE_STORAGE_KEY = 'nilgoon.lang.v1';

export const EMPTY_DATA: NilgoonData = {
  schema: 1,
  profile: DEFAULT_PROFILE,
  checks: [],
  sessions: [],
  settings: DEFAULT_SETTINGS,
};

const uid = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function loadData(): NilgoonData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(EMPTY_DATA);
    const parsed = JSON.parse(raw) as Partial<NilgoonData>;
    return sanitizeData(parsed);
  } catch {
    return structuredClone(EMPTY_DATA);
  }
}

export function sanitizeData(d: Partial<NilgoonData>): NilgoonData {
  const checks = (Array.isArray(d.checks) ? d.checks : [])
    .filter((c) => c && typeof c.date === 'string')
    .map((c) => ({
      ...c,
      id: c.id || uid(),
      // Duration is derived from the two clock times, never trusted from
      // storage: a stale value from an older build (or an edited time) would
      // otherwise silently feed the sleep score a wrong number.
      sleepDurationMin:
        typeof c.sleepTime === 'string' && typeof c.wakeTime === 'string'
          ? sleepDurationMinutes(c.sleepTime, c.wakeTime)
          : c.sleepDurationMin,
    }));
  const sessions = (Array.isArray(d.sessions) ? d.sessions : [])
    .filter((s) => s && typeof s.date === 'string')
    .map((s) => ({ ...s, id: s.id || uid() }));
  const mergedSettings: Settings = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) };
  // One-time migration: the v2 look is dark-first. Existing users adopt it
  // once, then any later manual toggle back to light is respected.
  if ((d.settings?.uiRev as number | undefined) !== 2) {
    mergedSettings.theme = 'dark';
    mergedSettings.uiRev = 2;
  }
  return {
    schema: 1,
    profile: { ...DEFAULT_PROFILE, ...(d.profile ?? {}) },
    settings: mergedSettings,
    checks: checks.sort((a, b) => (a.date < b.date ? 1 : -1)),
    sessions: sessions.sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

export function saveData(data: NilgoonData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    console.error('NILGOON: unable to persist to localStorage', e);
    return false;
  }
}

export function clearData() {
  localStorage.removeItem(KEY);
}

export type CheckDraft = Omit<MorningCheck, 'id' | 'createdAt' | 'updatedAt' | 'sleepDurationMin'>;

export function normalizeCheck(draft: CheckDraft): CheckDraft & { sleepDurationMin: number } {
  return {
    ...draft,
    sleepDurationMin: sleepDurationMinutes(draft.sleepTime, draft.wakeTime),
    rhr: draft.rhr === null || Number.isNaN(draft.rhr) ? null : draft.rhr,
    hrv: draft.hrv === null || Number.isNaN(draft.hrv) ? null : draft.hrv,
  };
}

export function upsertCheck(data: NilgoonData, draft: CheckDraft, existingId?: string): NilgoonData {
  const now = new Date().toISOString();
  const normalized = normalizeCheck(draft);
  const existing = existingId ? data.checks.find((c) => c.id === existingId) : data.checks.find((c) => c.date === draft.date);
  const next: MorningCheck = existing
    ? { ...existing, ...normalized, id: existing.id, createdAt: existing.createdAt, updatedAt: now }
    : { ...normalized, id: uid(), createdAt: now, updatedAt: now };
  const checks = [next, ...data.checks.filter((c) => c.id !== next.id && c.date !== next.date)].sort((a, b) =>
    a.date < b.date ? 1 : -1,
  );
  return { ...data, checks };
}

export function deleteCheck(data: NilgoonData, id: string): NilgoonData {
  return { ...data, checks: data.checks.filter((c) => c.id !== id) };
}

export function upsertSession(data: NilgoonData, draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string): NilgoonData {
  const existing = id ? data.sessions.find((s) => s.id === id) : undefined;
  const next: TrainingSession = existing
    ? { ...existing, ...draft }
    : { ...draft, id: uid(), createdAt: new Date().toISOString() };
  const sessions = [next, ...data.sessions.filter((s) => s.id !== next.id)].sort((a, b) => (a.date < b.date ? 1 : -1));
  return { ...data, sessions };
}

export function deleteSession(data: NilgoonData, id: string): NilgoonData {
  return { ...data, sessions: data.sessions.filter((s) => s.id !== id) };
}

export function fillLastDays(data: NilgoonData, days: number): NilgoonData {
  // Only used by the "load demo data" helper in Settings — clearly labelled in the UI.
  const now = new Date();
  const checks = [...data.checks];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso: ISODate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (checks.some((c) => c.date === iso)) continue;
    checks.push({
      id: uid(),
      date: iso,
      sleepTime: '22:45',
      wakeTime: '06:30',
      sleepDurationMin: 465,
      sleepQuality: 4,
      sleepDisturbance: 2,
      rhr: 58,
      hrv: null,
      fatigue: 4,
      stress: 3,
      soreness: 3,
      mood: 8,
      motivation: 8,
      wellness: 8,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
  return { ...data, checks: checks.sort((a, b) => (a.date < b.date ? 1 : -1)) };
}

export { uid };
