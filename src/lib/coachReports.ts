import type { MorningCheck } from './types';
import { download, stamp } from './export';
import { round } from './utils';
import { t } from './i18n/store';
import { localeFor } from './i18n/core';
import { getLang } from './i18n/store';

/* ---------------------------------------------------------------------------
   Exports & printable reports for the coach dashboard.
   Every export records which period and how many records were included, and
   callers only pass records the signed-in coach is authorised to read.
   --------------------------------------------------------------------------- */

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface ExportMeta {
  title: string;
  period: string;
  coverage: string;
  generatedFor: string;
}

export function buildCsv(meta: ExportMeta, header: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [
    `# ${meta.title} — NILGOON coach export`,
    `# ${t('Period')}: ${meta.period}`,
    `# ${t('Coverage')}: ${meta.coverage}`,
    `# ${t('Exported by')}: ${meta.generatedFor} ${t('on')} ${new Date().toISOString()}`,
    header.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ];
  return lines.join('\r\n');
}

export function downloadCsv(filename: string, content: string) {
  download(filename, content, 'text/csv;charset=utf-8');
}

export type CheckMetricKey =
  | 'readiness'
  | 'sleepHours'
  | 'sleepQuality'
  | 'fatigue'
  | 'stress'
  | 'soreness'
  | 'mood'
  | 'motivation'
  | 'wellness'
  | 'rhr'
  | 'hrv'
  | 'notes';

export const CHECK_METRIC_LABELS: { key: CheckMetricKey; label: string }[] = [
  { key: 'readiness', get label() { return t('Readiness score'); } },
  { key: 'sleepHours', get label() { return t('Sleep duration'); } },
  { key: 'sleepQuality', get label() { return t('Sleep quality'); } },
  { key: 'fatigue', get label() { return t('Fatigue'); } },
  { key: 'stress', get label() { return t('Stress'); } },
  { key: 'soreness', get label() { return t('Soreness'); } },
  { key: 'mood', get label() { return t('Mood'); } },
  { key: 'motivation', get label() { return t('Motivation'); } },
  { key: 'wellness', get label() { return t('Wellness'); } },
  { key: 'rhr', get label() { return t('Resting HR'); } },
  { key: 'hrv', get label() { return t('HRV'); } },
  { key: 'notes', get label() { return t('Athlete note'); } },
];

const METRIC_HEADER: Record<CheckMetricKey, string> = {
  readiness: 'readiness_score_0_100',
  sleepHours: 'sleep_hours',
  sleepQuality: 'sleep_quality_1_5',
  fatigue: 'fatigue_1_10',
  stress: 'stress_1_10',
  soreness: 'soreness_1_10',
  mood: 'mood_1_10',
  motivation: 'motivation_1_10',
  wellness: 'wellness_1_10',
  rhr: 'resting_hr_bpm',
  hrv: 'hrv_rmssd_ms',
  notes: 'athlete_note',
};

export function checkValue(
  c: MorningCheck,
  key: CheckMetricKey,
  readinessByDate: Record<string, number | null>,
): string | number | null {
  switch (key) {
    case 'readiness':
      return readinessByDate[c.date] ?? null;
    case 'sleepHours':
      return round(c.sleepDurationMin / 60, 2);
    case 'sleepQuality':
      return c.sleepQuality;
    case 'fatigue':
      return c.fatigue;
    case 'stress':
      return c.stress;
    case 'soreness':
      return c.soreness;
    case 'mood':
      return c.mood;
    case 'motivation':
      return c.motivation;
    case 'wellness':
      return c.wellness;
    case 'rhr':
      return c.rhr;
    case 'hrv':
      return c.hrv;
    case 'notes':
      return c.notes ?? '';
  }
}

/** One swimmer's check-ins with readiness + selected metrics. Nulls stay empty (never 0). */
export function buildSwimmerChecksCsv(args: {
  swimmer: string;
  meta: ExportMeta;
  checks: MorningCheck[];
  readinessByDate: Record<string, number | null>;
  metrics: CheckMetricKey[];
}): string {
  const metrics = args.metrics.length ? args.metrics : (['readiness', 'sleepHours', 'sleepQuality', 'fatigue', 'stress'] as CheckMetricKey[]);
  const header = [
    'swimmer',
    'date',
    'submitted_at',
    ...metrics.map((m) => METRIC_HEADER[m]),
    ...(metrics.some((m) => ['sleepHours', 'sleepQuality', 'fatigue', 'stress'].includes(m))
      ? ['sleep_time', 'wake_time', 'sleep_disturbance_1_5', 'submitted_values_note']
      : []),
  ];
  const rows = [...args.checks]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((c) => [
      args.swimmer,
      c.date,
      c.createdAt,
      ...metrics.map((m) => checkValue(c, m, args.readinessByDate)),
      ...(metrics.some((m) => ['sleepHours', 'sleepQuality', 'fatigue', 'stress'].includes(m))
        ? [
            c.sleepTime,
            c.wakeTime,
            c.sleepDisturbance,
            c.rhr === null && c.hrv === null ? t('rhr/hrv not recorded') : t('rhr/hrv recorded'),
          ]
        : []),
    ]);
  return buildCsv(args.meta, header, rows);
}

/** Team roster snapshot for export. */
export function buildTeamCsv(
  meta: ExportMeta,
  rows: {
    name: string;
    group: string;
    score: number | null;
    baseline: number | null;
    delta: number | null;
    status: string;
    lastCheck: string;
    daysSince: number | null;
    checkedToday: boolean;
  }[],
): string {
  const header = [
    'swimmer',
    'group',
    'latest_readiness_0_100',
    'readiness_baseline_28d',
    'delta_vs_baseline',
    'status',
    'last_checkin_date',
    'days_since_checkin',
    'checked_in_today',
  ];
  return buildCsv(
    meta,
    header,
    rows.map((r) => [
      r.name,
      r.group,
      r.score,
      r.baseline,
      r.delta,
      r.status,
      r.lastCheck,
      r.daysSince,
      r.checkedToday ? t('yes') : t('no'),
    ]),
  );
}

/* ---------------------------------------------------------- printing */

const PRINT_CSS = `
  *{box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#16223a;margin:28px;font-size:12px;line-height:1.45}
  html[dir='rtl'] body{font-family:'Vazirmatn Variable',Tahoma,sans-serif;line-height:1.75}
  h1{font-size:20px;margin:0 0 4px}
  h2{font-size:14px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1.5px solid #2f7df6}
  .meta{color:#5d6d88;font-size:11px;margin-bottom:14px}
  .meta b{color:#16223a}
  .cards{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}
  .kpi{border:1px solid #dbe4f0;border-radius:8px;padding:8px 12px;min-width:120px}
  .kpi .k{font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;color:#5d6d88}
  .kpi .v{font-size:18px;font-weight:700;margin-top:2px}
  table{width:100%;border-collapse:collapse;margin-top:6px;font-size:10.5px}
  th{text-align:start;text-transform:uppercase;font-size:9px;letter-spacing:.04em;color:#5d6d88;border-bottom:1.5px solid #c9d5e5;padding:5px 5px}
  td{padding:5px;border-bottom:1px solid #e6edf6;vertical-align:top}
  tr{page-break-inside:avoid}
  .pill{display:inline-block;padding:1px 6px;border-radius:99px;font-size:9px;font-weight:700;text-transform:uppercase}
  .good{background:#e3f6ef;color:#0f7a55}.watch{background:#fdf3d8;color:#8a6400}.attention{background:#fde4df;color:#b3301c}.none{background:#eef2f7;color:#5d6d88}
  p.note{color:#5d6d88;font-size:10px;margin-top:14px}
  @media print{body{margin:12mm} @page{margin:12mm}}
`;

export function printableMeta(meta: ExportMeta): string {
  return `<div class="meta"><b>${t('Period')}:</b> ${esc(meta.period)} &nbsp;·&nbsp; <b>${t('Coverage')}:</b> ${esc(meta.coverage)}<br/><b>${t('Exported by')}:</b> ${esc(meta.generatedFor)} &nbsp;·&nbsp; <b>${t('Generated')}:</b> ${esc(new Date().toLocaleString(localeFor(getLang())))}</div>`;
}

export function printHtml(title: string, bodyHtml: string) {
  const existing = document.getElementById('ng-print-frame');
  if (existing) existing.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'ng-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(
    `<!doctype html><html lang="${getLang() === 'fa' ? 'fa-IR' : 'en'}" dir="${getLang() === 'fa' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${bodyHtml}<p class="note">${esc(t('NILGOON readiness scores are relative monitoring indicators, not medical diagnoses or a guarantee of training safety. Generated from athlete-submitted Morning Check-ins.'))}</p></body></html>`,
  );
  doc.close();
  let printed = false;
  const go = () => {
    if (printed) return;
    printed = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      /* printing unavailable */
    }
  };
  iframe.onload = go;
  window.setTimeout(go, 400);
}

export function exportFilename(prefix: string, extra?: string): string {
  return `nilgoon-${prefix}${extra ? `-${extra}` : ''}-${stamp()}.csv`;
}
