import type {
  MorningCheck,
  TrainingSession,
  Profile,
  MetricScore,
  ScoreComponent,
  DailyReport,
  Confidence,
  Baseline,
  ISODate,
} from './types';
import {
  clamp,
  round,
  mean,
  computeBaseline,
  baselineSampleCount,
  MIN_BASELINE_SAMPLES,
  statusFor,
  todayISO,
  addDays,
  daysBetween,
  loadOnDate,
  loadBetween,
  sessionLoad,
} from './utils';
import { t } from './i18n/store';

/* =====================================================================
   NILGOON SCORING ENGINE — documented, deterministic, baseline-aware.

   Design rules
   ------------
   1. Subjective items are normalised to 0–100 first (higher = better).
   2. Every score keeps its own `components` list with the weight used,
      so the UI can show exactly how the number was produced.
   3. Missing data is EXCLUDED and the remaining weights renormalise.
      A score is only reported when at least 60% of its intended weight
      is present; otherwise it is `null` → "Insufficient data".
   4. Heart-rate metrics are compared with the athlete's OWN 28-day
      rolling baseline (mean ± SD), never with fixed population cut-offs.
      The baseline window ends the day before the scored day.
   5. Nothing is imputed. No random noise. No synthetic scores.
   ===================================================================== */

const COVERAGE_THRESHOLD = 0.6;

interface Weighted {
  score: number | null;
  weight: number;
  label: string;
  source: string;
  confidence?: Confidence;
}

function combine(parts: Weighted[]): { value: number | null; coverage: number } {
  const present = parts.filter((p) => p.score !== null && Number.isFinite(p.score as number));
  const totalIntent = parts.reduce((a, p) => a + p.weight, 0);
  const coverage = totalIntent === 0 ? 0 : present.reduce((a, p) => a + p.weight, 0) / totalIntent;
  if (coverage < COVERAGE_THRESHOLD) return { value: null, coverage };
  const wsum = present.reduce((a, p) => a + p.weight, 0);
  const value = present.reduce((a, p) => a + (p.score as number) * p.weight, 0) / wsum;
  return { value: clamp(round(value, 1)), coverage };
}

function confidenceFor(coverage: number): Confidence {
  if (coverage < COVERAGE_THRESHOLD) return 'insufficient';
  return coverage >= 0.999 ? 'full' : 'partial';
}

/* ---------------- normalisers (all → 0-100, higher better) ---------------- */

/** 1–10 scale where 10 = worst (fatigue, stress, soreness). */
export const invert10 = (v: number) => clamp(((10 - v) / 9) * 100);

/** 1–10 scale where 10 = best (mood, motivation, wellness). */
export const scale10 = (v: number) => clamp(((v - 1) / 9) * 100);

/** 1–5 scale where 5 = excellent (sleep quality). */
export const scale5 = (v: number) => clamp(((v - 1) / 4) * 100);

/** 1–5 scale where 5 = worst (sleep disturbance, Hooper style). */
export const invert5 = (v: number) => clamp(((5 - v) / 4) * 100);

/* ---------------- 1. SLEEP SCORE ---------------- */

/**
 * Duration component — graded against the athlete's personal sleep need.
 *  · 93%–115% of need ............ 100 (full credit band)
 *  · each hour under the band .... −20 pts
 *  · each hour over the band ..... −12 pts (oversleeping is penalised less)
 * Quality component  : (quality−1)/4 × 100
 * Disturbance comp.  : (5−disturbance)/4 × 100
 * Weights            : 45% duration / 35% quality / 20% disturbance
 */
export function durationComponent(minutes: number, needHours: number): number {
  const hours = minutes / 60;
  const low = needHours * 0.93;
  const high = needHours * 1.15;
  if (hours >= low && hours <= high) return 100;
  if (hours < low) return clamp(100 - (low - hours) * 20);
  return clamp(100 - (hours - high) * 12);
}

export function sleepScore(entry: MorningCheck, profile: Profile): MetricScore {
  const parts: Weighted[] = [
    {
      score: durationComponent(entry.sleepDurationMin, profile.sleepNeedHours),
      weight: 0.45,
      label: t('Duration'),
      source: t('{slept} h vs {need} h personal need', { slept: (entry.sleepDurationMin / 60).toFixed(1), need: profile.sleepNeedHours }),
    },
    { score: scale5(entry.sleepQuality), weight: 0.35, label: t('Quality'), source: t('{q}/5 self-rated', { q: entry.sleepQuality }) },
    {
      score: invert5(entry.sleepDisturbance),
      weight: 0.2,
      label: t('Continuity'),
      source: t('{d}/5 disturbance', { d: entry.sleepDisturbance }),
    },
  ];
  const { value, coverage } = combine(parts);
  return {
    key: 'sleep',
    label: t('Sleep'),
    value,
    confidence: confidenceFor(coverage),
    components: parts.map(toComponent),
    formula: t(
      'Sleep = 0.45·duration + 0.35·quality + 0.20·continuity. Duration scores 100 inside 93–115% of personal sleep need, −20 pts per hour below and −12 pts per hour above that band.',
    ),
  };
}

const toComponent = (p: Weighted): ScoreComponent => ({
  label: p.label,
  score: p.score === null ? null : round(p.score, 1),
  weight: p.weight,
  source: t(p.source),
});

/* ---------------- 2. BASELINE-RELATIVE HEART RATE ---------------- */

/**
 * RHR is scored as a z-score against the athlete's own baseline:
 *   z = (today − baseline mean) / baseline SD   (SD floored at 2 bpm)
 *   score = 82 − 27·z, clamped 0–100
 * So an average morning is "normal" (82), a lower-than-usual RHR is
 * rewarded, and a rise of one SD costs 27 points. Population cut-offs
 * such as "60 bpm = good" are deliberately not used: they are wrong for
 * juniors, taper weeks and athletes with naturally high RHR.
 */
export function rhrComponent(rhr: number, baseline: Baseline): { score: number; z: number } {
  const z = (rhr - baseline.mean) / baseline.sd;
  return { score: clamp(82 - 27 * z), z };
}

/**
 * HRV (rMSSD, ms) is scored the same way but inverted:
 *   z = (today − baseline mean) / baseline SD   (SD floored at 1 ms)
 *   score = 82 + 24·z when above baseline, 82 + 30·z when below.
 * Drops are punished slightly harder than rises are rewarded, which is
 * the usual asymmetry in HRV-guided training literature.
 */
export function hrvComponent(hrv: number, baseline: Baseline): { score: number; z: number } {
  const z = (hrv - baseline.mean) / baseline.sd;
  const score = clamp(z >= 0 ? 82 + 24 * z : 82 + 30 * z);
  return { score, z };
}

/* ---------------- 3. FATIGUE & STRESS ---------------- */

/**
 * Fatigue = inverted 1–10 item, then optionally docked for being worse
 * than the athlete's own recent average:
 *   base = (10 − fatigue)/9 × 100
 *   if baseline exists: score = base − min(25, max(0, z)·8)
 * where z = (fatigue − baseline mean)/baseline SD.
 * The same construction is used for stress.
 */
function subjectiveScore(value: number, baseline: Baseline | null): { score: number; penalty: number; z: number | null } {
  const base = invert10(value);
  if (!baseline) return { score: base, penalty: 0, z: null };
  const z = (value - baseline.mean) / baseline.sd;
  const penalty = Math.min(25, Math.max(0, z) * 8);
  return { score: clamp(base - penalty), penalty, z };
}

export function fatigueScore(entry: MorningCheck, baseline: Baseline | null): MetricScore {
  const s = subjectiveScore(entry.fatigue, baseline);
  return {
    key: 'fatigue',
    label: t('Fatigue'),
    value: round(s.score, 1),
    confidence: baseline ? 'full' : 'partial',
    components: [
      { label: t('Perceived fatigue'), score: round(invert10(entry.fatigue), 1), weight: 1, source: `${entry.fatigue}/10` },
      ...(baseline
        ? [
            {
              label: t('Above personal baseline'),
              score: round(-s.penalty, 1),
              weight: 1,
              source: t('{z} SD vs {n}-day baseline', { z: `${s.z! >= 0 ? '+' : ''}${s.z!.toFixed(1)}`, n: baseline.n }),
            },
          ]
        : []),
    ],
    formula: t(
      'Fatigue = (10 − rating)/9 × 100, minus min(25, max(0, z)·8) where z is the deviation from the personal 28-day fatigue baseline.',
    ),
    note: baseline ? undefined : t('No personal fatigue baseline yet — absolute scale only.'),
  };
}

export function stressScore(entry: MorningCheck, baseline: Baseline | null): MetricScore {
  const s = subjectiveScore(entry.stress, baseline);
  return {
    key: 'stress',
    label: t('Stress'),
    value: round(s.score, 1),
    confidence: baseline ? 'full' : 'partial',
    components: [
      { label: t('Perceived stress'), score: round(invert10(entry.stress), 1), weight: 1, source: `${entry.stress}/10` },
      ...(baseline
        ? [
            {
              label: t('Above personal baseline'),
              score: round(-s.penalty, 1),
              weight: 1,
              source: t('{z} SD vs {n}-day baseline', { z: `${s.z! >= 0 ? '+' : ''}${s.z!.toFixed(1)}`, n: baseline.n }),
            },
          ]
        : []),
    ],
    formula: t('Stress = (10 − rating)/9 × 100, minus min(25, max(0, z)·8) against the personal 28-day stress baseline.'),
    note: baseline ? undefined : t('No personal stress baseline yet — absolute scale only.'),
  };
}

/* ---------------- 4. WELLNESS (Hooper-informed) ---------------- */

/**
 * Wellness mixes the four Hooper-Instruments domains with the three
 * additional psychometric items collected in Morning Check:
 *   Wellness = 0.30·general wellness + 0.20·mood + 0.20·motivation
 *            + 0.20·(inverted soreness) + 0.10·(inverted fatigue)
 * The Hooper Index itself (sleep quality + stress + fatigue + soreness,
 * each 1–7) is reported separately as a raw index for reference.
 */
export function wellnessScore(entry: MorningCheck): MetricScore {
  const parts: Weighted[] = [
    { score: scale10(entry.wellness), weight: 0.3, label: t('General wellness'), source: `${entry.wellness}/10` },
    { score: scale10(entry.mood), weight: 0.2, label: t('Mood'), source: `${entry.mood}/10` },
    { score: scale10(entry.motivation), weight: 0.2, label: t('Motivation'), source: `${entry.motivation}/10` },
    { score: invert10(entry.soreness), weight: 0.2, label: t('Soreness (inverted)'), source: `${entry.soreness}/10` },
    { score: invert10(entry.fatigue), weight: 0.1, label: t('Fatigue (inverted)'), source: `${entry.fatigue}/10` },
  ];
  const { value, coverage } = combine(parts);
  return {
    key: 'wellness',
    label: t('Wellness'),
    value,
    confidence: confidenceFor(coverage),
    components: parts.map(toComponent),
    formula: t(
      'Wellness = 0.30·general wellness + 0.20·mood + 0.20·motivation + 0.20·inverted soreness + 0.10·inverted fatigue (all items normalised to 0–100).',
    ),
  };
}

export function hooperIndex(entry: MorningCheck): number {
  // Rescaled to the original 1–7 Hooper scale so it stays comparable to published data.
  const sleep = 1 + (entry.sleepDisturbance - 1) * 1.5;
  const to7 = (v10: number) => 1 + ((v10 - 1) / 9) * 6;
  return round(sleep + to7(entry.stress) + to7(entry.fatigue) + to7(entry.soreness), 1);
}

/* ---------------- 5. RECOVERY ---------------- */

export interface RecoveryInputs {
  entry: MorningCheck;
  profile: Profile;
  sleep: MetricScore;
  rhrBaseline: Baseline | null;
  hrvBaseline: Baseline | null;
  prevDayLoadRatio: number | null;
  /** Prior eligible readings, so the UI can explain the real gap (never a hardcoded 5). */
  rhrSampleCount?: number;
  hrvSampleCount?: number;
}

/**
 * Recovery blends the available physiological and perceptual signals:
 *   Sleep 30% · Fatigue 20% · Soreness 15% · RHR-vs-baseline 20% · HRV-vs-baseline 15%
 * RHR/HRV weights drop out (and the rest renormalise) when either the
 * baseline or today's measurement is missing. A high prior-day training
 * load ratio (>1.3× chronic average) docks up to 8 points, because
 * residual fatigue is expected the morning after a hard session.
 */
export function recoveryScore(inp: RecoveryInputs): MetricScore {
  const { entry, sleep, rhrBaseline, hrvBaseline, prevDayLoadRatio } = inp;
  const rhrSampleCount = inp.rhrSampleCount ?? 0;
  const hrvSampleCount = inp.hrvSampleCount ?? 0;
  const parts: Weighted[] = [
    { score: sleep.value, weight: 0.3, label: t('Sleep'), source: t('Sleep score') },
    { score: invert10(entry.fatigue), weight: 0.2, label: t('Fatigue'), source: `${entry.fatigue}/10` },
    { score: invert10(entry.soreness), weight: 0.15, label: t('Soreness'), source: `${entry.soreness}/10` },
  ];
  if (rhrBaseline && entry.rhr) {
    const c = rhrComponent(entry.rhr, rhrBaseline);
    parts.push({
      score: c.score,
      weight: 0.2,
      label: t('Resting HR'),
      source: t('{v} bpm, {z} SD vs baseline', { v: entry.rhr, z: `${c.z >= 0 ? '+' : ''}${c.z.toFixed(1)}` }),
    });
  } else {
    parts.push({
      score: null,
      weight: 0.2,
      label: t('Resting HR'),
      source: entry.rhr
        ? t('{v} bpm — {have}/{need} prior readings, not scored yet', { v: entry.rhr, have: rhrSampleCount, need: MIN_BASELINE_SAMPLES })
        : t('Not recorded'),
    });
  }
  if (hrvBaseline && entry.hrv) {
    const c = hrvComponent(entry.hrv, hrvBaseline);
    parts.push({
      score: c.score,
      weight: 0.15,
      label: t('HRV'),
      source: t('{v} ms, {z} SD vs baseline', { v: entry.hrv, z: `${c.z >= 0 ? '+' : ''}${c.z.toFixed(1)}` }),
    });
  } else {
    parts.push({
      score: null,
      weight: 0.15,
      label: t('HRV'),
      source: entry.hrv
        ? t('{v} ms — {have}/{need} prior readings, not scored yet', { v: entry.hrv, have: hrvSampleCount, need: MIN_BASELINE_SAMPLES })
        : t('Not measured'),
    });
  }

  const { value, coverage } = combine(parts);
  let modifier = 0;
  let adjusted = value;
  if (value !== null && prevDayLoadRatio !== null && prevDayLoadRatio > 1.3) {
    modifier = -Math.min(8, (prevDayLoadRatio - 1.3) * 8);
    adjusted = clamp(value + modifier);
  }

  return {
    key: 'recovery',
    label: t('Recovery'),
    value: adjusted === null ? null : round(adjusted, 1),
    confidence: confidenceFor(coverage),
    components: parts.map(toComponent),
    formula: t(
      'Recovery = 0.30·sleep + 0.20·fatigue + 0.15·soreness + 0.20·RHR vs baseline + 0.15·HRV vs baseline, renormalised over available inputs, then adjusted for prior-day training load (max −8 pts).',
    ),
    note:
      modifier < 0
        ? t('Reduced {pts} pts for a hard previous training day.', { pts: round(Math.abs(modifier), 1) })
        : undefined,
  };
}

/* ---------------- 6. READINESS ---------------- */

/**
 * Readiness is a transparency-first composite of the five domain scores:
 *   Readiness = 0.30·Sleep + 0.30·Recovery + 0.15·Fatigue
 *             + 0.10·Stress + 0.15·Wellness
 * then multiplied by a training-load factor derived from yesterday's
 * session load relative to the athlete's chronic daily average:
 *   factor = clamp(1 − 0.04·max(0, ratio − 1), 0.92, 1)
 * Scores are presented as decision support, not clinical measurement.
 */
export function buildReadiness(a: {
  sleep: MetricScore;
  fatigue: MetricScore;
  stress: MetricScore;
  wellness: MetricScore;
  recovery: MetricScore;
  prevDayLoadRatio: number | null;
}): MetricScore {
  const parts: Weighted[] = [
    { score: a.sleep.value, weight: 0.3, label: t('Sleep'), source: t('Sleep score'), confidence: a.sleep.confidence },
    { score: a.recovery.value, weight: 0.3, label: t('Recovery'), source: t('Recovery score'), confidence: a.recovery.confidence },
    { score: a.fatigue.value, weight: 0.15, label: t('Fatigue'), source: t('Fatigue score'), confidence: a.fatigue.confidence },
    { score: a.stress.value, weight: 0.1, label: t('Stress'), source: t('Stress score'), confidence: a.stress.confidence },
    { score: a.wellness.value, weight: 0.15, label: t('Wellness'), source: t('Wellness score'), confidence: a.wellness.confidence },
  ];
  const { value, coverage } = combine(parts);
  const loadModifier = computeLoadFactor(a.prevDayLoadRatio);
  const adjusted = value !== null ? clamp(value * loadModifier) : null;
  // Confidence can never be better than the weakest input that fed it.
  // rank: insufficient < partial < full — the worst input wins.
  const weakest = parts.reduce<Confidence>((worst, p) => {
    const own: Confidence = p.confidence ?? 'full';
    return rank(own) < rank(worst) ? own : worst;
  }, 'full');
  const selfConf: Confidence = coverage < COVERAGE_THRESHOLD ? 'insufficient' : coverage >= 0.999 ? 'full' : 'partial';
  const confidence: Confidence = rank(weakest) < rank(selfConf) ? weakest : selfConf;
  return {
    key: 'readiness',
    label: t('Overall readiness'),
    value: adjusted === null ? null : round(adjusted, 1),
    confidence,
    components: parts.map(toComponent),
    formula: t(
      'Readiness = 0.30·sleep + 0.30·recovery + 0.15·fatigue + 0.10·stress + 0.15·wellness, scaled by clamp(1 − 0.04·(yesterday load ÷ chronic daily load − 1), 0.92, 1).',
    ),
    note:
      loadModifier < 1
        ? t("Load factor {f} applied from yesterday's session load.", { f: loadModifier.toFixed(3) })
        : undefined,
  };
}

const rank = (c: Confidence) => (c === 'full' ? 2 : c === 'partial' ? 1 : 0);

/** Training-load scaling factor for readiness: at most an 8% reduction. */
export function computeLoadFactor(ratio: number | null): number {
  if (ratio === null || ratio <= 1) return 1;
  return Math.max(0.92, 1 - 0.04 * (ratio - 1));
}

/* ---------------- 7. DAILY REPORT ASSEMBLY ---------------- */

export function buildDailyReport(
  date: ISODate,
  checks: MorningCheck[],
  sessions: TrainingSession[],
  profile: Profile,
): DailyReport {
  const entry = checks.find((c) => c.date === date) ?? null;

  const rhrBaseline = computeBaseline(
    checks.filter((c) => c.rhr !== null).map((c) => ({ date: c.date, value: c.rhr as number })),
    date,
    2,
  );
  const hrvBaseline = computeBaseline(
    checks.filter((c) => c.hrv !== null).map((c) => ({ date: c.date, value: c.hrv as number })),
    date,
    1,
  );
  const fatigueBase = computeBaseline(checks.map((c) => ({ date: c.date, value: c.fatigue })), date, 0.75);
  const stressBase = computeBaseline(checks.map((c) => ({ date: c.date, value: c.stress })), date, 0.75);

  const chronicFrom = addDays(date, -28);
  const chronicSpan = Math.max(7, daysBetween(chronicFrom, date));
  const chronicLoad = loadBetween(sessions, chronicFrom, date) / chronicSpan;
  const yesterdayLoad = loadOnDate(sessions, addDays(date, -1));
  const loadHistoryDays = new Set(sessions.filter((s) => s.date < date && s.date >= chronicFrom).map((s) => s.date)).size;
  const prevDayLoadRatio = loadHistoryDays >= 5 && chronicLoad > 0 ? yesterdayLoad / chronicLoad : null;

  const trainingLoadToday = loadOnDate(sessions, date);
  const trainingLoad7d = loadBetween(sessions, addDays(date, -6), date);
  const trainingLoad28d = loadBetween(sessions, addDays(date, -27), date);
  const acute7 = trainingLoad7d / 7;
  const chronic28 = trainingLoad28d / 28;
  const acuteChronic = chronic28 > 0 && loadHistoryDays >= 5 ? round(acute7 / chronic28, 2) : null;

  if (!entry) {
    const empty: MetricScore = {
      key: 'readiness',
      label: t('Overall readiness'),
      value: null,
      confidence: 'insufficient',
      components: [],
      formula: t('No Morning Check recorded for this day.'),
    };
    return {
      date,
      entry: null,
      scores: [],
      readiness: empty,
      status: 'none',
      headlines: [t('No Morning Check for this day.')],
      rhrBaseline,
      hrvBaseline,
      readinessBaseline: null,
      readinessDelta: null,
      priorDayLoad: yesterdayLoad || null,
      loadModifier: 1,
      loadRatio: prevDayLoadRatio,
      trainingLoadToday,
      trainingLoad7d,
      trainingLoad28d,
      acuteChronic,
    };
  }

  const sleep = sleepScore(entry, profile);
  const fatigue = fatigueScore(entry, fatigueBase);
  const stress = stressScore(entry, stressBase);
  const wellness = wellnessScore(entry);
  // One shared eligibility rule for both the arithmetic and the explanation.
  const rhrSampleCount = baselineSampleCount(
    checks.map((c) => ({ date: c.date, value: c.rhr })),
    date,
  );
  const hrvSampleCount = baselineSampleCount(
    checks.map((c) => ({ date: c.date, value: c.hrv })),
    date,
  );
  const recovery = recoveryScore({
    entry,
    profile,
    sleep,
    rhrBaseline,
    hrvBaseline,
    prevDayLoadRatio,
    rhrSampleCount,
    hrvSampleCount,
  });
  const readiness = buildReadiness({ sleep, fatigue, stress, wellness, recovery, prevDayLoadRatio });

  const readinessBaseline = computeBaseline(
    checks
      .filter((c) => c.date < date)
      .map((c) => ({ date: c.date, value: quickReadiness(c, profile) }))
      .filter((p) => Number.isFinite(p.value)),
    date,
    0,
  );

  const headlines = explain({
    entry,
    sleep,
    fatigue,
    stress,
    wellness,
    recovery,
    readiness,
    rhrBaseline,
    hrvBaseline,
    rhrSampleCount,
    hrvSampleCount,
    loadRatio: prevDayLoadRatio,
    acuteChronic,
  });

  return {
    date,
    entry,
    scores: [sleep, fatigue, recovery, stress, wellness],
    readiness,
    status: statusFor(readiness.value),
    headlines,
    rhrBaseline,
    hrvBaseline,
    readinessBaseline,
    readinessDelta:
      readiness.value !== null && readinessBaseline ? round(readiness.value - readinessBaseline.mean, 1) : null,
    priorDayLoad: yesterdayLoad || null,
    loadModifier: computeLoadFactor(prevDayLoadRatio),
    loadRatio: prevDayLoadRatio,
    trainingLoadToday,
    trainingLoad7d,
    trainingLoad28d,
    acuteChronic,
  };
}

/** Lightweight readiness used only to build the readiness trend baseline. */
function quickReadiness(c: MorningCheck, profile: Profile): number {
  const sleep = sleepScore(c, profile);
  const wellness = wellnessScore(c);
  const parts = [sleep.value, wellness.value, invert10(c.fatigue), invert10(c.stress), invert10(c.soreness)];
  const vals = parts.filter((v): v is number => v !== null);
  if (vals.length < 4) return NaN;
  return mean(vals);
}

/* ---------------- 8. NATURAL-LANGUAGE EXPLANATIONS ---------------- */

function explain(a: {
  entry: MorningCheck;
  sleep: MetricScore;
  fatigue: MetricScore;
  stress: MetricScore;
  wellness: MetricScore;
  recovery: MetricScore;
  readiness: MetricScore;
  rhrBaseline: Baseline | null;
  hrvBaseline: Baseline | null;
  rhrSampleCount?: number | null;
  hrvSampleCount?: number | null;
  loadRatio: number | null;
  acuteChronic: number | null;
}): string[] {
  const out: string[] = [];
  const { entry } = a;

  const hours = entry.sleepDurationMin / 60;
  out.push(
    t('Slept {hours} h with {quality}/5 quality — sleep score {score}.', { hours: hours.toFixed(1), quality: entry.sleepQuality, score: fmt(a.sleep.value) }),
  );

  if (a.rhrBaseline && entry.rhr) {
    const z = (entry.rhr - a.rhrBaseline.mean) / a.rhrBaseline.sd;
    const dir = Math.abs(z) < 0.5 ? 'in line with' : z > 0 ? 'above' : 'below';
    out.push(
      t('Resting HR {rhr} bpm is {dir} your {n}-day baseline ({mean} bpm, {z} SD).', { rhr: entry.rhr, dir: t(dir), n: a.rhrBaseline.n, mean: round(a.rhrBaseline.mean, 0), z: `${z >= 0 ? '+' : ''}${z.toFixed(1)}` }),
    );
  } else if (entry.rhr) {
    // Never invent a fixed "5" here: report the samples that actually count
    // toward this metric's baseline, which excludes today and null readings.
    const have = a.rhrSampleCount ?? 0;
    out.push(
      t("Resting HR recorded ({rhr} bpm) — {have}/{need} prior days with a reading, so it is excluded from today's recovery score until the baseline is ready.", { rhr: entry.rhr, have, need: MIN_BASELINE_SAMPLES }),
    );
  }

  if (a.hrvBaseline && entry.hrv) {
    const z = (entry.hrv - a.hrvBaseline.mean) / a.hrvBaseline.sd;
    out.push(
      t('HRV {hrv} ms is {dir} your baseline ({mean} ms, {z} SD).', { hrv: entry.hrv, dir: t(Math.abs(z) < 0.5 ? 'near' : z > 0 ? 'above' : 'below'), mean: round(a.hrvBaseline.mean, 0), z: `${z >= 0 ? '+' : ''}${z.toFixed(1)}` }),
    );
  }

  if (entry.fatigue >= 7)
    out.push(t('Fatigue is high ({v}/10) — favour technique or lower-volume work today.', { v: entry.fatigue }));
  if (entry.soreness >= 7) out.push(t('Muscle soreness is elevated ({v}/10).', { v: entry.soreness }));
  if (entry.stress >= 7) out.push(t('Stress load is elevated ({v}/10); sleep and recovery may run behind.', { v: entry.stress }));

  if (a.loadRatio !== null && a.loadRatio > 1.3)
    out.push(t("Yesterday's training load was {r}× your chronic daily average — residual fatigue is expected.", { r: a.loadRatio.toFixed(1) }));

  if (a.acuteChronic !== null && a.acuteChronic > 1.5)
    out.push(t('7-day load is {r}× the 28-day average (high strain — monitor carefully).', { r: a.acuteChronic.toFixed(2) }));
  if (a.acuteChronic !== null && a.acuteChronic < 0.8)
    out.push(t('7-day load is {r}× the 28-day average (detraining or taper phase).', { r: a.acuteChronic.toFixed(2) }));

  out.push(t('Overall readiness {score} — {verdict}.', { score: fmt(a.readiness.value), verdict: a.readiness.value === null ? t('add a fuller check-in to score this day') : t(readinessVerdict(a.readiness.value)) }));
  return out;
}

function fmt(v: number | null) {
  return v === null ? t('unavailable') : `${round(v, 0)}/100`;
}

export function readinessVerdict(v: number): string {
  if (v >= 80) return 'primed for a full session';
  if (v >= 65) return 'ready for planned training';
  if (v >= 45) return 'train with reduced intensity';
  return 'prioritise recovery today';
}

/* ---------------- 9. TREND HELPERS ---------------- */

export function readinessSeries(
  checks: MorningCheck[],
  sessions: TrainingSession[],
  profile: Profile,
  dates: ISODate[],
) {
  return dates.map((d) => {
    const r = buildDailyReport(d, checks, sessions, profile);
    return {
      date: d,
      value: r.readiness.value,
      sleep: r.entry ? (r.scores.find((s) => s.key === 'sleep')?.value ?? null) : null,
      recovery: r.entry ? (r.scores.find((s) => s.key === 'recovery')?.value ?? null) : null,
      fatigue: r.entry ? (r.scores.find((s) => s.key === 'fatigue')?.value ?? null) : null,
      stress: r.entry ? (r.scores.find((s) => s.key === 'stress')?.value ?? null) : null,
      wellness: r.entry ? (r.scores.find((s) => s.key === 'wellness')?.value ?? null) : null,
      sleepQuality: r.entry?.sleepQuality ?? null,
      sleepHours: r.entry ? r.entry.sleepDurationMin / 60 : null,
      rhr: r.entry?.rhr ?? null,
      hrv: r.entry?.hrv ?? null,
    };
  });
}

export function weeklyLoadSeries(sessions: TrainingSession[], dates: ISODate[]) {
  const weeks: { label: string; load: number; sessions: number }[] = [];
  for (let i = 0; i < dates.length; i += 7) {
    const chunk = dates.slice(i, i + 7);
    const load = chunk.reduce((a, d) => a + loadOnDate(sessions, d), 0);
    const count = sessions.filter((s) => chunk.includes(s.date)).length;
    weeks.push({ label: chunk[0], load, sessions: count });
  }
  return weeks;
}

export function totalLoad(sessions: TrainingSession[], from: ISODate, to: ISODate) {
  return sessions.filter((s) => s.date >= from && s.date <= to).reduce((a, s) => a + sessionLoad(s), 0);
}

export const today = todayISO;
