import type { ISODate, MorningCheck, Profile, Stroke, Level, DailyReport, StatusKey, TrainingSession } from './types';
import { buildDailyReport } from './scoring';
import { addDays, clamp, daysBetween, fmtDuration, fmtShort, mean, round, todayISO } from './utils';
import { t } from './i18n/store';

/* ===========================================================================
   COACH INSIGHTS — pure functions on top of the existing scoring engine.

   Nothing here re-implements or changes the Readiness formula: every
   readiness number comes from buildDailyReport() in lib/scoring.ts. This
   module only:
     · summarises an athlete for the team dashboard,
     · runs documented, configurable monitoring rules against each athlete's
       OWN recent history,
     · aggregates team / group statistics (missing days are excluded, never 0).
   =========================================================================== */

export interface AlertConfig {
  /** Flag when latest readiness is this many points below the athlete's 28-day baseline mean. */
  readinessDrop: number;
  /** Flag when average sleep quality of the last 3 check-ins is this far below the prior baseline (1–5 scale). */
  lowSleepQualityDrop: number;
  /** Flag when average fatigue of the last 3 check-ins is this far above the prior baseline (1–10 scale). */
  fatigueRise: number;
  /** Flag when average stress of the last 3 check-ins is this far above the prior baseline (1–10 scale). */
  stressRise: number;
  /** Flag when the last Morning Check-in is this many days old (or older). */
  missingDays: number;
}

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  readinessDrop: 8,
  lowSleepQualityDrop: 1,
  fatigueRise: 1.5,
  stressRise: 1.5,
  missingDays: 1,
};

export function normalizeAlertConfig(raw: unknown): AlertConfig {
  const r = (raw ?? {}) as Partial<Record<keyof AlertConfig, unknown>>;
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return {
    readinessDrop: num(r.readinessDrop, DEFAULT_ALERT_CONFIG.readinessDrop, 3, 30),
    lowSleepQualityDrop: num(r.lowSleepQualityDrop, DEFAULT_ALERT_CONFIG.lowSleepQualityDrop, 0.5, 3),
    fatigueRise: num(r.fatigueRise, DEFAULT_ALERT_CONFIG.fatigueRise, 0.5, 5),
    stressRise: num(r.stressRise, DEFAULT_ALERT_CONFIG.stressRise, 0.5, 5),
    missingDays: Math.round(num(r.missingDays, DEFAULT_ALERT_CONFIG.missingDays, 1, 14)),
  };
}

export const ALERT_RULE_DOCS: { rule: string; label: string; description: string }[] = [
  {
    rule: 'readiness_drop',
    get label() { return t('Readiness drop'); },
    get description() {
      return t('Latest NILGOON Readiness Score is at least “Readiness drop” points below the athlete’s own 28-day baseline mean. Severe (red) when the drop is twice the threshold or the score is under 45.');
    },
  },
  {
    rule: 'sleep_quality_low',
    get label() { return t('Sleep quality low'); },
    get description() {
      return t('Average sleep quality of the last 3 check-ins is at least “Sleep quality drop” below the prior 28-day average (min. 5 earlier check-ins), or 2 of the last 3 nights were rated 1–2 out of 5.');
    },
  },
  {
    rule: 'fatigue_rising',
    get label() { return t('Fatigue rising'); },
    get description() {
      return t('Average fatigue of the last 3 check-ins is at least “Fatigue rise” points above the prior 28-day average (min. 5 earlier check-ins), or the latest rating is 8/10 or higher.');
    },
  },
  {
    rule: 'stress_rising',
    get label() { return t('Stress rising'); },
    get description() {
      return t('Average stress of the last 3 check-ins is at least “Stress rise” points above the prior 28-day average (min. 5 earlier check-ins), or the latest rating is 8/10 or higher.');
    },
  },
  {
    rule: 'missing_checkin',
    get label() { return t('Missing check-in'); },
    get description() {
      return t('No Morning Check-in for “Missing days” days or more. Always measured against today (local date).');
    },
  },
  {
    rule: 'low_readiness',
    get label() { return t('Low readiness'); },
    get description() {
      return t('Latest NILGOON Readiness Score is below 45/100 (the engine’s “prioritise recovery” band).');
    },
  },
];

export type Severity = 'watch' | 'attention';
export type HealthKey = 'good' | 'watch' | 'attention' | 'none';

export interface CoachAlert {
  /** Stable identity for review tracking: rule + athlete + detected date. */
  key: string;
  athleteId: string;
  athleteName: string;
  rule: string;
  ruleLabel: string;
  title: string;
  metric: string;
  previousLabel: string;
  previousValue: string;
  latestLabel: string;
  latestValue: string;
  /** ISO date the change refers to (check-in date, or today for missing). */
  detectedOn: ISODate;
  severity: Severity;
}

/* Labels follow the active language at read time (getters). */
export const HEALTH_META: Record<HealthKey, { label: string; short: string; color: string }> = {
  good: { get label() { return t('Normal range'); }, get short() { return t('Normal'); }, color: 'var(--good)' },
  watch: { get label() { return t('Worth monitoring'); }, get short() { return t('Monitor'); }, color: 'var(--moderate)' },
  attention: { get label() { return t('Needs attention'); }, get short() { return t('Attention'); }, color: 'var(--attention)' },
  none: { get label() { return t('No check-in today'); }, get short() { return t('No check-in'); }, color: 'var(--muted)' },
};

export function statusToHealth(s: StatusKey): HealthKey {
  if (s === 'good') return 'good';
  if (s === 'normal' || s === 'moderate') return 'watch';
  if (s === 'attention') return 'attention';
  return 'none';
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function profileFromRoster(r: {
  full_name?: string | null;
  birth_year?: number | null;
  stroke?: string | null;
  level?: string | null;
  weekly_hours?: number | null;
  sleep_need_hours?: number | null;
  club?: string | null;
}): Profile {
  const stroke = (r.stroke ?? 'Freestyle') as Stroke;
  const level = (r.level ?? 'Club') as Level;
  return {
    fullName: r.full_name ?? '',
    birthYear: r.birth_year ?? null,
    stroke,
    level,
    weeklyHours: r.weekly_hours ?? null,
    sleepNeedHours: r.sleep_need_hours && r.sleep_need_hours > 0 ? r.sleep_need_hours : 8,
    club: r.club ?? '',
  };
}

export function ageFromBirthYear(birthYear: number | null | undefined, today = todayISO()): number | null {
  if (!birthYear || !Number.isFinite(birthYear)) return null;
  const y = Number(today.slice(0, 4));
  const age = y - birthYear;
  return age >= 3 && age <= 100 ? age : null;
}

/* ------------------------------------------------------------ alerts */

function priorWindow(checks: MorningCheck[], skipRecent: number, latestDate: ISODate, days = 28): MorningCheck[] {
  const cutoff = addDays(latestDate, -days);
  return checks
    .slice(0, Math.max(0, checks.length - skipRecent))
    .filter((c) => c.date >= cutoff && c.date <= latestDate);
}

export function computeAlerts(args: {
  athleteId: string;
  athleteName: string;
  checks: MorningCheck[];
  report: DailyReport | null;
  today: ISODate;
  config: AlertConfig;
}): CoachAlert[] {
  const { athleteId, athleteName, checks, report, today, config } = args;
  const out: CoachAlert[] = [];
  const sorted = [...checks].sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = sorted[sorted.length - 1] ?? null;

  const push = (
    rule: string,
    severity: Severity,
    title: string,
    metric: string,
    previousLabel: string,
    previousValue: string,
    latestLabel: string,
    latestValue: string,
    detectedOn: ISODate,
  ) => {
    const doc = ALERT_RULE_DOCS.find((d) => d.rule === rule);
    out.push({
      key: `${rule}:${athleteId}:${detectedOn}`,
      athleteId,
      athleteName,
      rule,
      ruleLabel: t(doc?.label ?? rule),
      title: t(title),
      metric: t(metric),
      previousLabel: t(previousLabel),
      previousValue,
      latestLabel: t(latestLabel),
      latestValue,
      detectedOn,
      severity,
    });
  };

  /* 1 — missing check-in (does not need any data) */
  if (!latest) {
    push(
      'missing_checkin',
      'watch',
      t('No Morning Check-ins recorded'),
      t('Morning Check-in'),
      t('Expected'),
      t('Daily'),
      t('Recorded'),
      t('None yet'),
      today,
    );
  } else {
    const missing = daysBetween(latest.date, today);
    if (missing >= config.missingDays) {
      push(
        'missing_checkin',
        missing >= config.missingDays * 2 ? 'attention' : 'watch',
        missing === 1 ? t('No check-in for {n} day', { n: missing }) : t('No check-in for {n} days', { n: missing }),
        'Morning Check-in',
        'Last submission',
        fmtShort(latest.date),
        'Days since',
        missing === 1 ? t('{n} day', { n: missing }) : t('{n} days', { n: missing }),
        today,
      );
    }
  }

  if (!latest || !report) return out;

  /* 2 — readiness below own baseline */
  const readiness = report.readiness.value;
  if (readiness !== null && report.readinessBaseline) {
    const base = report.readinessBaseline;
    const delta = round(readiness - base.mean, 1);
    if (delta <= -config.readinessDrop) {
      push(
        'readiness_drop',
        delta <= -config.readinessDrop * 2 || readiness < 45 ? 'attention' : 'watch',
        delta <= -config.readinessDrop * 2 ? t('Readiness sharply below personal baseline') : t('Readiness below personal baseline'),
        'Readiness Score',
        t('Personal baseline ({n}-day avg)', { n: base.n }),
        `${round(base.mean, 0)}/100`,
        'Latest',
        `${round(readiness, 0)}/100 (${delta > 0 ? '+' : ''}${delta})`,
        latest.date,
      );
    }
  }

  /* 3 — low readiness in absolute terms */
  if (readiness !== null && readiness < 45) {
    push(
      'low_readiness',
      'attention',
      'Readiness in the low band',
      'Readiness Score',
      'Threshold',
      '< 45/100',
      'Latest',
      `${round(readiness, 0)}/100`,
      latest.date,
    );
  }

  /* 4 — sleep quality */
  const recent = sorted.slice(-3);
  const prior = priorWindow(sorted, 3, latest.date);
  if (recent.length) {
    const recentQ = mean(recent.map((c) => c.sleepQuality));
    const poorNights = recent.filter((c) => c.sleepQuality <= 2).length;
    let triggered = false;
    let severity: Severity = 'watch';
    let prevLabel = 'Prior 28-day avg';
    let prevVal = '—';
    if (prior.length >= 5) {
      const priorQ = mean(prior.map((c) => c.sleepQuality));
      const drop = round(priorQ - recentQ, 2);
      prevVal = `${priorQ.toFixed(1)}/5`;
      if (drop >= config.lowSleepQualityDrop) {
        triggered = true;
        severity = drop >= config.lowSleepQualityDrop * 2 || recentQ <= 2 ? 'attention' : 'watch';
      }
    }
    if (!triggered && poorNights >= 2) {
      triggered = true;
      severity = 'attention';
      prevLabel = 'Recent nights';
      prevVal = t('{n} check-ins', { n: recent.length });
    }
    if (triggered) {
      push(
        'sleep_quality_low',
        severity,
        'Sleep quality below usual',
        'Sleep quality',
        prevLabel,
        prevVal,
        t('Last {n} check-ins avg', { n: recent.length }),
        `${recentQ.toFixed(1)}/5${poorNights ? ` · ${t('{n} poor', { n: poorNights })}` : ''}`,
        latest.date,
      );
    }
  }

  /* 5 — fatigue */
  if (recent.length) {
    const recentF = mean(recent.map((c) => c.fatigue));
    let triggered = latest.fatigue >= 8;
    let severity: Severity = triggered ? 'attention' : 'watch';
    let prevVal = '—';
    let prevLabel = 'Prior 28-day avg';
    let detail = t('Last {n} avg {v}/10', { n: recent.length, v: recentF.toFixed(1) });
    if (prior.length >= 5) {
      const priorF = mean(prior.map((c) => c.fatigue));
      prevVal = `${priorF.toFixed(1)}/10`;
      const rise = round(recentF - priorF, 2);
      if (rise >= config.fatigueRise) {
        triggered = true;
        if (rise >= config.fatigueRise * 2 || latest.fatigue >= 8) severity = 'attention';
        detail = t('{avg}/10 (+{rise}) · latest {latest}/10', { avg: recentF.toFixed(1), rise: rise.toFixed(1), latest: latest.fatigue });
      }
    }
    if (triggered) {
      push(
        'fatigue_rising',
        severity,
        latest.fatigue >= 8 ? 'Fatigue rated high' : 'Fatigue rising above usual',
        'Fatigue',
        prevLabel,
        prevVal,
        t('Last {n} check-ins', { n: recent.length }),
        detail,
        latest.date,
      );
    }
  }

  /* 6 — stress */
  if (recent.length) {
    const recentS = mean(recent.map((c) => c.stress));
    let triggered = latest.stress >= 8;
    let severity: Severity = triggered ? 'attention' : 'watch';
    let prevVal = '—';
    let prevLabel = 'Prior 28-day avg';
    let detail = t('Last {n} avg {v}/10', { n: recent.length, v: recentS.toFixed(1) });
    if (prior.length >= 5) {
      const priorS = mean(prior.map((c) => c.stress));
      prevVal = `${priorS.toFixed(1)}/10`;
      const rise = round(recentS - priorS, 2);
      if (rise >= config.stressRise) {
        triggered = true;
        if (rise >= config.stressRise * 2 || latest.stress >= 8) severity = 'attention';
        detail = t('{avg}/10 (+{rise}) · latest {latest}/10', { avg: recentS.toFixed(1), rise: rise.toFixed(1), latest: latest.stress });
      }
    }
    if (triggered) {
      push(
        'stress_rising',
        severity,
        latest.stress >= 8 ? 'Stress rated high' : 'Stress rising above usual',
        'Stress',
        prevLabel,
        prevVal,
        t('Last {n} check-ins', { n: recent.length }),
        detail,
        latest.date,
      );
    }
  }

  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'attention' ? -1 : 1));
}

/* ------------------------------------------------------ athlete summary */

export interface AthleteInput {
  id: string;
  name: string;
  connectionId: string;
  connectedAt?: string;
  groupId: string | null;
  groupName?: string;
  roster?: {
    full_name?: string | null;
    birth_year?: number | null;
    stroke?: string | null;
    level?: string | null;
    weekly_hours?: number | null;
    sleep_need_hours?: number | null;
    club?: string | null;
  } | null;
  profile: Profile;
  checks: MorningCheck[];
  sessions: TrainingSession[];
}

export interface AthleteSummary {
  id: string;
  name: string;
  initials: string;
  connectionId: string;
  connectedAt: string | null;
  groupId: string | null;
  groupName: string;
  profile: Profile;
  checks: MorningCheck[];
  sessions: TrainingSession[];
  latestCheck: MorningCheck | null;
  latestDate: ISODate | null;
  report: DailyReport | null;
  readiness: number | null;
  baselineMean: number | null;
  baselineN: number;
  deltaFromBaseline: number | null;
  readinessConfidence: 'full' | 'partial' | 'insufficient' | null;
  checkedInToday: boolean;
  daysSinceCheck: number | null;
  health: HealthKey;
  statusLabel: string;
  alerts: CoachAlert[];
}

export function buildAthleteSummary(input: AthleteInput, today: ISODate, config: AlertConfig): AthleteSummary {
  const checks = [...input.checks].sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = checks[checks.length - 1] ?? null;
  const report = latest ? buildDailyReport(latest.date, checks, input.sessions, input.profile) : null;
  const alerts = computeAlerts({
    athleteId: input.id,
    athleteName: input.name,
    checks,
    report,
    today,
    config,
  });
  const readiness = report?.readiness.value ?? null;
  const baselineMean = report?.readinessBaseline?.mean ?? null;
  const delta = readiness !== null && baselineMean !== null ? round(readiness - baselineMean, 1) : null;
  const checkedInToday = latest?.date === today;
  const statusLabel = report?.readiness.confidence === 'insufficient' ? t('Insufficient data') : '';

  let health: HealthKey;
  if (!checkedInToday) health = 'none';
  else if (alerts.some((a) => a.severity === 'attention')) health = 'attention';
  else if (readiness === null) health = 'watch';
  else if (readiness < 45) health = 'attention';
  else if (alerts.some((a) => a.severity === 'watch') || readiness < 65 || (delta !== null && delta <= -5))
    health = 'watch';
  else health = 'good';

  return {
    id: input.id,
    name: input.name || t('Swimmer'),
    initials: initials(input.name || t('Swimmer')),
    connectionId: input.connectionId,
    connectedAt: input.connectedAt ?? null,
    groupId: input.groupId,
    groupName: input.groupName ?? t('No group'),
    profile: input.profile,
    checks,
    sessions: input.sessions,
    latestCheck: latest,
    latestDate: latest?.date ?? null,
    report,
    readiness,
    baselineMean,
    baselineN: report?.readinessBaseline?.n ?? 0,
    deltaFromBaseline: delta,
    readinessConfidence: report?.readiness.confidence ?? null,
    checkedInToday,
    daysSinceCheck: latest ? daysBetween(latest.date, today) : null,
    health,
    statusLabel,
    alerts,
  };
}

/* ------------------------------------------------------- daily series */

export interface DayPoint {
  date: ISODate;
  hasCheck: boolean;
  readiness: number | null;
  readinessConfidence: 'full' | 'partial' | 'insufficient' | null;
  baseline: number | null;
  sleepScore: number | null;
  recovery: number | null;
  fatigueScore: number | null;
  stressScore: number | null;
  wellnessScore: number | null;
  sleepQuality: number | null;
  sleepDisturbance: number | null;
  sleepHours: number | null;
  sleepDurationMin: number | null;
  fatigue: number | null;
  stress: number | null;
  soreness: number | null;
  mood: number | null;
  motivation: number | null;
  wellness: number | null;
  rhr: number | null;
  hrv: number | null;
}

const EMPTY_DAY = (date: ISODate): DayPoint => ({
  date,
  hasCheck: false,
  readiness: null,
  readinessConfidence: null,
  baseline: null,
  sleepScore: null,
  recovery: null,
  fatigueScore: null,
  stressScore: null,
  wellnessScore: null,
  sleepQuality: null,
  sleepDisturbance: null,
  sleepHours: null,
  sleepDurationMin: null,
  fatigue: null,
  stress: null,
  soreness: null,
  mood: null,
  motivation: null,
  wellness: null,
  rhr: null,
  hrv: null,
});

/** Per-day metrics for one athlete. Dates without a check-in stay null (gaps). */
export function athleteDaySeries(
  checks: MorningCheck[],
  sessions: TrainingSession[],
  profile: Profile,
  dates: ISODate[],
): DayPoint[] {
  const byDate = new Map(checks.map((c) => [c.date, c]));
  return dates.map((d) => {
    const c = byDate.get(d);
    if (!c) return EMPTY_DAY(d);
    const r = buildDailyReport(d, checks, sessions, profile);
    const score = (k: string) => r.scores.find((s) => s.key === k)?.value ?? null;
    return {
      date: d,
      hasCheck: true,
      readiness: r.readiness.value,
      readinessConfidence: r.readiness.confidence,
      baseline: r.readinessBaseline ? round(r.readinessBaseline.mean, 1) : null,
      sleepScore: score('sleep'),
      recovery: score('recovery'),
      fatigueScore: score('fatigue'),
      stressScore: score('stress'),
      wellnessScore: score('wellness'),
      sleepQuality: c.sleepQuality,
      sleepDisturbance: c.sleepDisturbance,
      sleepHours: round(c.sleepDurationMin / 60, 2),
      sleepDurationMin: c.sleepDurationMin,
      fatigue: c.fatigue,
      stress: c.stress,
      soreness: c.soreness,
      mood: c.mood,
      motivation: c.motivation,
      wellness: c.wellness,
      rhr: c.rhr,
      hrv: c.hrv,
    };
  });
}

/* ------------------------------------------------------ team aggregates */

export interface TeamStats {
  total: number;
  checkedInToday: number;
  missingToday: number;
  avgReadinessToday: number | null;
  readinessContributors: number;
  attention: number;
  watch: number;
  good: number;
  noCheck: number;
}

export function teamStats(summaries: AthleteSummary[]): TeamStats {
  const total = summaries.length;
  const checked = summaries.filter((s) => s.checkedInToday);
  const scores = checked.map((s) => s.readiness).filter((v): v is number => v !== null);
  return {
    total,
    checkedInToday: checked.length,
    missingToday: total - checked.length,
    avgReadinessToday: scores.length ? round(mean(scores), 1) : null,
    readinessContributors: scores.length,
    attention: summaries.filter((s) => s.health === 'attention').length,
    watch: summaries.filter((s) => s.health === 'watch').length,
    good: summaries.filter((s) => s.health === 'good').length,
    noCheck: summaries.filter((s) => s.health === 'none').length,
  };
}

export interface TeamDay {
  date: ISODate;
  submitted: number;
  total: number;
  completion: number | null;
  avgReadiness: number | null;
  readinessN: number;
  avgSleepQuality: number | null;
  sleepQualityN: number;
  avgSleepHours: number | null;
  avgFatigue: number | null;
  avgStress: number | null;
}

/** Daily team aggregates. Missing check-ins are excluded from each average
 *  and reported through the contributor count (N), never counted as zero. */
export function teamDailySeries(
  athletes: { checks: MorningCheck[]; sessions: TrainingSession[]; profile: Profile }[],
  dates: ISODate[],
): TeamDay[] {
  const total = athletes.length;
  const checkMaps = athletes.map((a) => new Map(a.checks.map((c) => [c.date, c])));
  return dates.map((d) => {
    const rScores: number[] = [];
    const quality: number[] = [];
    const hours: number[] = [];
    const fatigue: number[] = [];
    const stress: number[] = [];
    athletes.forEach((a, i) => {
      const c = checkMaps[i].get(d);
      if (!c) return;
      quality.push(c.sleepQuality);
      hours.push(c.sleepDurationMin / 60);
      fatigue.push(c.fatigue);
      stress.push(c.stress);
      const r = buildDailyReport(d, a.checks, a.sessions, a.profile);
      if (r.readiness.value !== null) rScores.push(r.readiness.value);
    });
    const submitted = quality.length;
    return {
      date: d,
      submitted,
      total,
      completion: total ? submitted / total : null,
      avgReadiness: rScores.length ? round(mean(rScores), 1) : null,
      readinessN: rScores.length,
      avgSleepQuality: quality.length ? round(mean(quality), 2) : null,
      sleepQualityN: quality.length,
      avgSleepHours: hours.length ? round(mean(hours), 2) : null,
      avgFatigue: fatigue.length ? round(mean(fatigue), 2) : null,
      avgStress: stress.length ? round(mean(stress), 2) : null,
    };
  });
}

export interface WeekRow {
  weekStart: ISODate;
  days: number;
  checkIns: number;
  expected: number;
  completion: number | null;
  avgReadiness: number | null;
  readinessN: number;
  avgSleepQuality: number | null;
  avgSleepHours: number | null;
  avgFatigue: number | null;
  avgStress: number | null;
}

/** Group daily aggregates into ISO-style 7-day buckets starting on weekStart. */
export function weeklyRollup(days: TeamDay[], weekStarts: ISODate[]): WeekRow[] {
  return weekStarts.map((ws) => {
    const end = addDays(ws, 6);
    const chunk = days.filter((d) => d.date >= ws && d.date <= end);
    const rPts = chunk.filter((d) => d.avgReadiness !== null);
    const qPts = chunk.filter((d) => d.avgSleepQuality !== null);
    const hPts = chunk.filter((d) => d.avgSleepHours !== null);
    const fPts = chunk.filter((d) => d.avgFatigue !== null);
    const sPts = chunk.filter((d) => d.avgStress !== null);
    const checkIns = chunk.reduce((a, d) => a + d.submitted, 0);
    const expected = chunk.reduce((a, d) => a + d.total, 0);
    return {
      weekStart: ws,
      days: chunk.length,
      checkIns,
      expected,
      completion: expected ? checkIns / expected : null,
      avgReadiness: rPts.length ? round(mean(rPts.map((d) => d.avgReadiness as number)), 1) : null,
      readinessN: rPts.reduce((a, d) => a + d.readinessN, 0),
      avgSleepQuality: qPts.length ? round(mean(qPts.map((d) => d.avgSleepQuality as number)), 2) : null,
      avgSleepHours: hPts.length ? round(mean(hPts.map((d) => d.avgSleepHours as number)), 2) : null,
      avgFatigue: fPts.length ? round(mean(fPts.map((d) => d.avgFatigue as number)), 2) : null,
      avgStress: sPts.length ? round(mean(sPts.map((d) => d.avgStress as number)), 2) : null,
    };
  });
}

export interface GroupSummary {
  groupId: string | null;
  name: string;
  swimmers: number;
  checkedInToday: number;
  avgReadiness: number | null;
  readinessN: number;
  avg7dReadiness: number | null;
  completion7d: number | null;
  avgSleepQuality7d: number | null;
  avgFatigue7d: number | null;
  avgStress7d: number | null;
  attention: number;
}

export function groupSummary(
  summaries: AthleteSummary[],
  groupId: string | null,
  name: string,
  today: ISODate,
): GroupSummary {
  const members = summaries.filter((s) => (groupId === null ? !s.groupId : s.groupId === groupId));
  const from = addDays(today, -6);
  const scores: number[] = [];
  const weekScores: number[] = [];
  const quality: number[] = [];
  const fatigue: number[] = [];
  const stress: number[] = [];
  let expected = 0;
  let submitted = 0;
  for (const m of members) {
    if (m.checkedInToday && m.readiness !== null) scores.push(m.readiness);
    const week = m.checks.filter((c) => c.date >= from && c.date <= today);
    expected += 7;
    submitted += new Set(week.map((c) => c.date)).size;
    for (const c of week) {
      quality.push(c.sleepQuality);
      fatigue.push(c.fatigue);
      stress.push(c.stress);
      const r = buildDailyReport(c.date, m.checks, m.sessions, m.profile);
      if (r.readiness.value !== null) weekScores.push(r.readiness.value);
    }
  }
  return {
    groupId,
    name,
    swimmers: members.length,
    checkedInToday: members.filter((m) => m.checkedInToday).length,
    avgReadiness: scores.length ? round(mean(scores), 1) : null,
    readinessN: scores.length,
    avg7dReadiness: weekScores.length ? round(mean(weekScores), 1) : null,
    completion7d: expected ? submitted / expected : null,
    avgSleepQuality7d: quality.length ? round(mean(quality), 2) : null,
    avgFatigue7d: fatigue.length ? round(mean(fatigue), 2) : null,
    avgStress7d: stress.length ? round(mean(stress), 2) : null,
    attention: members.filter((m) => m.health === 'attention').length,
  };
}

/* ---------------------------------------------------------- formatting */

export function fmtScore(v: number | null | undefined): string {
  return v === null || v === undefined || Number.isNaN(v) ? '—' : `${round(v, 0)}`;
}

export function fmtDelta(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const r = round(v, 1);
  return `${r > 0 ? '+' : ''}${r}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${fmtShort(date)} ${time}`;
}

export function fmtHoursText(min: number | null | undefined): string {
  if (min === null || min === undefined) return t('Not recorded');
  return t('{dur} ({h} h)', { dur: fmtDuration(min), h: (min / 60).toFixed(1) });
}

export { clamp };
