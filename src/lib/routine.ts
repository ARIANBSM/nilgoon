import type { ISODate } from './types';
import { t as tr } from './i18n/store';

/* ------------------------------------------------------------------------- */
/* Daily Routine — pure model & helpers (no React / no network)              */
/* ------------------------------------------------------------------------- */

export type RoutineStatus = 'pending' | 'done' | 'missed';

export interface RoutineActivity {
  id: string;
  name: string;
  /** 24-hour "HH:MM" or null when no time is set. */
  time: string | null;
  status: RoutineStatus;
}

export interface RoutineDayRecord {
  date: ISODate;
  activities: RoutineActivity[];
  updatedAt?: string;
}

export interface RoutineTemplate {
  id: string;
  name: string;
  activities: RoutineActivity[];
  updatedAt: string;
}

export type TimeFormat = '12h' | '24h';

export const DEFAULT_SLOT_COUNT = 7;
export const MAX_SLOTS = 50;

let idCounter = 0;

export function newActivityId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  idCounter += 1;
  return `ra-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function blankActivity(): RoutineActivity {
  return { id: newActivityId(), name: '', time: null, status: 'pending' };
}

/** Exactly seven empty slots when a day has no routine yet. */
export function defaultActivities(count: number = DEFAULT_SLOT_COUNT): RoutineActivity[] {
  return Array.from({ length: count }, () => blankActivity());
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function isNamed(a: RoutineActivity): boolean {
  return cleanName(a.name).length > 0;
}

/* ------------------------------------------------------------ time helpers */

export function isValidTime(t: unknown): t is string {
  if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) return false;
  const [h, m] = t.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export interface TimeParts {
  hour12: number; // 1..12
  minute: number; // 0..59
  period: 'AM' | 'PM';
}

export function parseTime(t: string | null | undefined): TimeParts | null {
  if (!isValidTime(t)) return null;
  const [h, m] = t.split(':').map(Number);
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return { hour12, minute: m, period };
}

export function to24(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  const h = Math.max(1, Math.min(12, Math.round(hour12)));
  const m = Math.max(0, Math.min(59, Math.round(minute)));
  const base = h % 12;
  const hh = period === 'PM' ? base + 12 : base;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** "6:00 AM" (12h) or "06:00" (24h). Empty string for no time. */
export function formatTime(t: string | null | undefined, fmt: TimeFormat = '12h'): string {
  const p = parseTime(t);
  if (!p) return '';
  if (fmt === '24h') {
    const [h, m] = (t as string).split(':');
    return `${h}:${m}`;
  }
  return `${p.hour12}:${String(p.minute).padStart(2, '0')} ${tr(p.period)}`;
}

/** Minutes since midnight; -1 for no/invalid time (sorts last). */
export function timeOrder(t: string | null | undefined): number {
  if (!isValidTime(t)) return -1;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Minute options in 5-minute steps, always including an existing odd minute. */
export function minuteOptions(currentMinute?: number | null): number[] {
  const set = new Set<number>();
  for (let m = 0; m < 60; m += 5) set.add(m);
  if (typeof currentMinute === 'number' && currentMinute >= 0 && currentMinute <= 59) set.add(currentMinute);
  return [...set].sort((a, b) => a - b);
}

/* ------------------------------------------------------- progress / status */

export interface RoutineProgress {
  total: number;
  completed: number;
  missed: number;
  pending: number;
  /** total − completed (missed + pending) */
  remaining: number;
  /** Completed / total × 100, rounded. Empty slots never count as completed. */
  percent: number;
  unnamed: number;
}

export function routineProgress(activities: RoutineActivity[]): RoutineProgress {
  const total = activities.length;
  const unnamed = activities.filter((a) => !isNamed(a)).length;
  const completed = activities.filter((a) => isNamed(a) && a.status === 'done').length;
  const missed = activities.filter((a) => isNamed(a) && a.status === 'missed').length;
  const pending = Math.max(0, total - completed - missed);
  return {
    total,
    completed,
    missed,
    pending,
    remaining: Math.max(0, total - completed),
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    unnamed,
  };
}

/** Shared status mutation: clicking the active control again clears it. */
export function toggleStatus(activities: RoutineActivity[], id: string, target: 'done' | 'missed'): RoutineActivity[] {
  return activities.map((a) =>
    a.id === id ? { ...a, status: a.status === target ? 'pending' : target } : a,
  );
}

export function setActivityStatus(activities: RoutineActivity[], id: string, status: RoutineStatus): RoutineActivity[] {
  return activities.map((a) => (a.id === id ? { ...a, status } : a));
}

export function setActivityName(activities: RoutineActivity[], id: string, name: string): RoutineActivity[] {
  const value = cleanName(name);
  return activities.map((a) => (a.id === id ? { ...a, name: value } : a));
}

export function setActivityTime(activities: RoutineActivity[], id: string, time: string | null): RoutineActivity[] {
  return activities.map((a) => (a.id === id ? { ...a, time: isValidTime(time) ? time : null } : a));
}

export function addSlot(activities: RoutineActivity[]): RoutineActivity[] {
  if (activities.length >= MAX_SLOTS) return activities;
  return [...activities, blankActivity()];
}

export function deleteSlot(activities: RoutineActivity[], id: string): RoutineActivity[] {
  return activities.filter((a) => a.id !== id);
}

/* ------------------------------------------------- templates & copying --- */

function freshCopy(list: RoutineActivity[]): RoutineActivity[] {
  return list.map((a) => ({
    id: newActivityId(),
    name: cleanName(a.name),
    time: isValidTime(a.time) ? a.time : null,
    status: 'pending' as const,
  }));
}

/**
 * Save a day's schedule as a reusable template: named activities only, fresh
 * IDs, completion state reset (templates never carry check/X history).
 */
export function templateActivitiesFrom(activities: RoutineActivity[]): RoutineActivity[] {
  return freshCopy(activities.filter(isNamed));
}

/** Apply a template / another day's schedule to a date — always fresh, pending. */
export function applyTemplateActivities(activities: RoutineActivity[]): RoutineActivity[] {
  const copied = freshCopy(activities.filter(isNamed));
  return copied.length > 0 ? copied : defaultActivities();
}

/** Normalise activities loaded from the database (or a template row). */
export function sanitizeActivities(input: unknown): RoutineActivity[] {
  if (!Array.isArray(input)) return defaultActivities();
  const out: RoutineActivity[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const status: RoutineStatus =
      r.status === 'done' || r.status === 'missed' || r.status === 'pending' ? r.status : 'pending';
    out.push({
      id: typeof r.id === 'string' && r.id ? r.id : newActivityId(),
      name: typeof r.name === 'string' ? cleanName(r.name).slice(0, 120) : '',
      time: isValidTime(r.time) ? r.time : null,
      status,
    });
  }
  if (out.length === 0) return defaultActivities();
  if (out.length > MAX_SLOTS) return out.slice(0, MAX_SLOTS);
  return out;
}
