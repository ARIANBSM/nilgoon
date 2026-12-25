/* ===========================================================================
   NILGOON i18n core — framework-free so plain Node unit tests can import it.

   · English is the default language and its strings are the translation keys,
     so the English interface stays exactly as written before i18n existed.
   · Persian lives in its own file (fa.ts). Adding a language = adding one file
     with the same key shape and registering it in LANGUAGES.
   · Interface text must never be hard-coded in components: use t('English text')
     or the <T> component, which re-renders instantly when the language changes.
   =========================================================================== */

export type Lang = 'en' | 'fa';
export type Direction = 'ltr' | 'rtl';

export const LANGUAGES: { code: Lang; nativeName: string; englishName: string; dir: Direction; tag: string }[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr', tag: 'en' },
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian', dir: 'rtl', tag: 'fa-IR' },
];

export const DEFAULT_LANG: Lang = 'en';
/** Guest preference (and an instant cache for signed-in users). */
export const LANG_STORAGE_KEY = 'nilgoon.lang.v1';

export function isLang(v: unknown): v is Lang {
  return v === 'en' || v === 'fa';
}

export function normalizeLang(v: unknown): Lang {
  return isLang(v) ? v : DEFAULT_LANG;
}

export function langMeta(lang: Lang) {
  return LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
}

export function dirFor(lang: Lang): Direction {
  return langMeta(lang).dir;
}

/** BCP-47 tag used for number and date formatting. */
export function localeFor(lang: Lang): string {
  return langMeta(lang).tag;
}

/* ------------------------------- slider fill ------------------------------ */

/**
 * CSS gradient angle for a horizontal bar that fills from the reading start edge:
 *   English (LTR) → 90deg  (blue runs left → right)
 *   Persian (RTL) → 270deg (blue runs right → left)
 * The native range thumb and pointer/keyboard value mapping follow `dir`
 * themselves; this keeps the painted fill and the thumb on the same side.
 */
export function fillGradientAngle(lang: Lang): '90deg' | '270deg' {
  return dirFor(lang) === 'rtl' ? '270deg' : '90deg';
}

/**
 * Filled share (0–100) of a range slider, measured from the language's start
 * edge (left in English, right in Persian). The value itself is never inverted:
 * Persian mode still shows the same number, just anchored to the right.
 */
export function rangeFillPercent(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  const pct = ((value - min) / (max - min)) * 100;
  if (!Number.isFinite(pct)) return 0;
  return Math.min(100, Math.max(0, pct));
}

/* ----------------------------- translators ------------------------------ */

/** Values interpolated into {name} placeholders. */
export type TVars = Record<string, string | number>;

export type Translator = (text: string, vars?: TVars) => string;

function interpolate(template: string, vars?: TVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}

/**
 * Build a translator for one language. `pack` maps an English source string
 * to its translation; a missing key falls back to the English text, so the
 * interface never shows a raw key or breaks.
 */
export function makeTranslator(lang: Lang, pack: Record<string, string>): Translator {
  if (lang === 'en') return (text, vars) => interpolate(text, vars);
  return (text, vars) => {
    const hit = pack[text];
    return interpolate(hit !== undefined && hit !== '' ? hit : text, vars);
  };
}

/** True when the text contains Persian/Arabic letters. */
export function hasPersian(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/* --------------------------- numbers and dates --------------------------- */

/** Latin digits are the standard for sports data in Persian interfaces too. */
const EN_DIGITS = '0123456789';

export function formatNumber(value: number, lang: Lang, opts?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(localeFor(lang), { numberingSystem: 'latn', ...opts }).format(value);
  } catch {
    return String(value);
  }
}

/** Replace any Persian/Arabic-Indic digits with Latin digits. */
export function toLatinDigits(s: string): string {
  return s
    .replace(/[\u06F0-\u06F9]/g, (d) => EN_DIGITS[d.charCodeAt(0) - 0x06f0])
    .replace(/[\u0660-\u0669]/g, (d) => EN_DIGITS[d.charCodeAt(0) - 0x0660]);
}

export const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const FA_WEEKDAYS_SHORT = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];

export const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const FA_MONTHS = [
  'ژانویه',
  'فوریه',
  'مارس',
  'آوریل',
  'مه',
  'ژوئن',
  'ژوئیه',
  'اوت',
  'سپتامبر',
  'اکتبر',
  'نوامبر',
  'دسامبر',
];

/**
 * Persian calendar (Jalali) month names, indexed 0 = Farvardin … 11 = Esfand.
 * Gregorian dates are converted so Persian readers see the calendar they use
 * every day, with Latin digits (the NILGOON convention for sports data).
 */
export const FA_JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

/** Persian week starts on Saturday; JS getDay() is 0 = Sunday. */
export const FA_WEEKDAYS_JALALI = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

/** Gregorian (y, m0, d) → Jalali [year, month0, day]. Pure arithmetic, no Intl needed. */
export function gregorianToJalali(gy: number, gm0: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let gy2 = gm0 >= 2 ? gy + 1 : gy;
  let days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm0];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  if (days < 186) {
    const jm = Math.floor(days / 31);
    return [jy, jm, 1 + (days % 31)];
  }
  const jm = 6 + Math.floor((days - 186) / 30);
  return [jy, jm, 1 + ((days - 186) % 30)];
}

/**
 * Short date in the active language:
 *   English  → "Dec 24"
 *   Persian  → "24 آذر" (Jalali calendar, Latin digits)
 */
export function formatShortDate(m: number, d: number, lang: Lang, year?: number): string {
  if (lang === 'fa') {
    const gy = year ?? new Date().getFullYear();
    const [, jm, jd] = gregorianToJalali(gy, m, d);
    return `${jd} ${FA_JALALI_MONTHS[jm] ?? ''}`.trim();
  }
  return `${EN_MONTHS_SHORT[m] ?? ''} ${d}`.trim();
}

/**
 * Long date:
 *   English  → "Thu, Dec 24"
 *   Persian  → "پنجشنبه، 3 دی 1405" (Jalali calendar, Latin digits)
 */
export function formatLongDate(m: number, d: number, weekday: number, lang: Lang, year?: number): string {
  if (lang === 'fa') {
    const gy = year ?? new Date().getFullYear();
    const [jy, jm, jd] = gregorianToJalali(gy, m, d);
    const wd = FA_WEEKDAYS_JALALI[(weekday + 1) % 7] ?? '';
    return `${wd}، ${jd} ${FA_JALALI_MONTHS[jm] ?? ''} ${jy}`.trim();
  }
  return `${EN_WEEKDAYS_SHORT[weekday] ?? ''}, ${EN_MONTHS_SHORT[m] ?? ''} ${d}`.trim();
}

/** Weekday name only. */
export function formatWeekday(weekday: number, lang: Lang): string {
  if (lang === 'fa') return FA_WEEKDAYS_JALALI[(weekday + 1) % 7] ?? '';
  return EN_WEEKDAYS_SHORT[weekday] ?? '';
}

/** Month name only (used by charts). */
export function formatMonthShort(m: number, lang: Lang): string {
  if (lang === 'fa') {
    const [, jm] = gregorianToJalali(new Date().getFullYear(), m, 15);
    return FA_JALALI_MONTHS[jm] ?? '';
  }
  return EN_MONTHS_SHORT[m] ?? '';
}

/** "Today" / "Yesterday" / "3 days ago" / short date. */
export function formatRelativeDay(diffDays: number, m: number, d: number, lang: Lang, year?: number): string {
  if (diffDays === 0) return lang === 'fa' ? 'امروز' : 'Today';
  if (diffDays === 1) return lang === 'fa' ? 'دیروز' : 'Yesterday';
  if (diffDays > 1 && diffDays < 7) return lang === 'fa' ? `${diffDays} روز پیش` : `${diffDays} days ago`;
  return formatShortDate(m, d, lang, year);
}

/** Duration like "7h 45m" / "۷ ساعت و ۴۵ دقیقه" (Latin digits). */
export function formatDurationText(min: number | null | undefined, lang: Lang): string {
  if (min === null || min === undefined || Number.isNaN(min)) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (lang === 'fa') {
    if (h <= 0) return `${m} دقیقه`;
    return `${h} ساعت و ${String(m).padStart(2, '0')} دقیقه`;
  }
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Clock time: 12-hour "6:30 AM" for English, 24-hour "06:30" for Persian. */
export function formatClockText(hhmm: string, lang: Lang): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (lang === 'fa') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')} ${suffix}`;
}

/* --------------------------- DOM side effects --------------------------- */

/** Apply language + direction to <html> (lang, dir, data-lang). Safe in Node. */
export function applyDocumentLang(lang: Lang, doc?: { documentElement?: { lang: string; dir: string; dataset: Record<string, string | undefined> } } | null): void {
  const el = doc?.documentElement;
  if (!el) return;
  const meta = langMeta(lang);
  el.lang = meta.tag;
  el.dir = meta.dir;
  el.dataset.lang = lang;
}

export function readStoredLang(): Lang {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_LANG;
    return normalizeLang(localStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return DEFAULT_LANG;
  }
}

export function writeStoredLang(lang: Lang): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* storage unavailable (private mode) — the in-memory choice still applies */
  }
}

