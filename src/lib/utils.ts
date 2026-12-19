import type { ISODate, StatusKey, MorningCheck, TrainingSession, Baseline } from './types';

export const clamp = (v: number, min = 0, max = 100) => Math.min(max, Math.max(min, v));
export const round = (v: number, digits = 0) => {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
};

/* ---------------- dates (local time, no UTC shift) ---------------- */

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(): ISODate {
  return toISO(new Date());
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = parseISO(b).getTime() - parseISO(a).getTime();
  return Math.round(ms / 86400000);
}

export function dateRange(endISODate: ISODate, days: number): ISODate[] {
  const out: ISODate[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(addDays(endISODate, -i));
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtShort(iso: ISODate): string {
  const d = parseISO(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function fmtLong(iso: ISODate): string {
  const d = parseISO(iso);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function fmtWeekday(iso: ISODate): string {
  return WEEKDAYS[parseISO(iso).getDay()];
}

export function relativeDay(iso: ISODate, today = todayISO()): string {
  const diff = daysBetween(iso, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  return fmtShort(iso);
}

/* ---------------- sleep ---------------- */

export function sleepDurationMinutes(sleepTime: string, wakeTime: string): number {
  const [sh, sm] = sleepTime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  let mins = wh * 60 + wm - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60; // crossed midnight
  return mins;
}

export function fmtDuration(min: number | null | undefined): string {
  if (min === null || min === undefined || Number.isNaN(min)) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function fmtClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')} ${suffix}`;
}

/* ---------------- stats ---------------- */

export function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function sd(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const MIN_BASELINE_SAMPLES = 5;
export const BASELINE_WINDOW_DAYS = 28;

/**
 * Personal baseline: mean + SD of values strictly BEFORE the reference date,
 * inside a rolling window. Never includes the day being scored, so a value
 * cannot dilute its own comparison.
 */
export function computeBaseline(
  points: { date: ISODate; value: number }[],
  refDate: ISODate,
  sdFloor: number,
  windowDays = BASELINE_WINDOW_DAYS,
  minSamples = MIN_BASELINE_SAMPLES,
): Baseline | null {
  const rows = points
    .filter((p) => p.date < refDate && daysBetween(p.date, refDate) <= windowDays)
    .filter((p) => Number.isFinite(p.value))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (rows.length < minSamples) return null;
  const values = rows.map((r) => r.value);
  const rawSd = sd(values);
  return {
    mean: mean(values),
    sd: Math.max(rawSd, sdFloor),
    n: rows.length,
    from: rows[0].date,
    to: rows[rows.length - 1].date,
    sdFloor,
  };
}

/** Baseline sample count for one metric, using the identical rule as computeBaseline. */
export function baselineSampleCount(
  points: { date: ISODate; value: number | null }[],
  refDate: ISODate,
  windowDays = BASELINE_WINDOW_DAYS,
): number {
  return points.filter(
    (p) =>
      p.date < refDate &&
      daysBetween(p.date, refDate) <= windowDays &&
      p.value !== null &&
      Number.isFinite(p.value),
  ).length;
}

/* ---------------- status ---------------- */

export interface StatusMeta {
  key: StatusKey;
  label: string;
  varName: string;
}

export const STATUS_BANDS = [
  { min: 80, key: 'good' as StatusKey, label: 'Good' },
  { min: 65, key: 'normal' as StatusKey, label: 'Normal' },
  { min: 45, key: 'moderate' as StatusKey, label: 'Moderate' },
  { min: 0, key: 'attention' as StatusKey, label: 'Needs attention' },
];

export function statusFor(score: number | null): StatusKey {
  if (score === null || Number.isNaN(score)) return 'none';
  for (const band of STATUS_BANDS) if (score >= band.min) return band.key;
  return 'attention';
}

export function statusLabel(score: number | null): string {
  if (score === null) return 'Insufficient data';
  const key = statusFor(score);
  return STATUS_BANDS.find((b) => b.key === key)?.label ?? 'Normal';
}

export const STATUS_COLOR: Record<StatusKey, string> = {
  good: 'var(--good)',
  normal: 'var(--normal)',
  moderate: 'var(--moderate)',
  attention: 'var(--attention)',
  none: 'var(--muted)',
};

/* ---------------- training load ---------------- */

export const sessionLoad = (s: TrainingSession) => Math.round(s.durationMin * s.rpe);

export function loadOnDate(sessions: TrainingSession[], date: ISODate): number {
  return sessions.filter((s) => s.date === date).reduce((a, s) => a + sessionLoad(s), 0);
}

export function loadBetween(sessions: TrainingSession[], from: ISODate, to: ISODate): number {
  return sessions
    .filter((s) => s.date >= from && s.date <= to)
    .reduce((a, s) => a + sessionLoad(s), 0);
}

export function checksInRange(checks: MorningCheck[], days: number, end = todayISO()): MorningCheck[] {
  const start = addDays(end, -(days - 1));
  return checks.filter((c) => c.date >= start && c.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1));
}


/* ---------------- morning check edit window ---------------- */

export const CHECK_EDIT_WINDOW_MIN = 10;
const CHECK_EDIT_WINDOW_MS = CHECK_EDIT_WINDOW_MIN * 60 * 1000;

/** True once a submitted check-in is older than the 10-minute edit window. */
export function isCheckLocked(check: { createdAt?: string | null }, now: number = Date.now()): boolean {
  if (!check?.createdAt) return false;
  const created = Date.parse(check.createdAt);
  if (!Number.isFinite(created)) return false;
  return now - created > CHECK_EDIT_WINDOW_MS;
}

/** Minutes left to edit (0 when locked or unknown). */
export function checkEditMinutesLeft(check: { createdAt?: string | null }, now: number = Date.now()): number {
  if (!check?.createdAt) return 0;
  const created = Date.parse(check.createdAt);
  if (!Number.isFinite(created)) return 0;
  return Math.max(0, Math.ceil((created + CHECK_EDIT_WINDOW_MS - now) / 60000));
}
