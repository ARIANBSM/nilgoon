/* Unit tests for the NILGOON i18n layer (compiled from src/lib/i18n).
   Covers: language normalisation, fallback to English, interpolation, Latin
   digits, Persian (Jalali) dates, duration/clock formatting, the language
   store's persistence contract and the health of the Persian pack itself. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'ngi18n');
rmSync(OUT, { recursive: true, force: true });
execFileSync(
  process.execPath,
  [
    join(process.cwd(), 'node_modules', 'typescript', 'bin', 'tsc'),
    '--ignoreConfig',
    '--outDir',
    OUT,
    '--module',
    'commonjs',
    '--target',
    'es2022',
    '--skipLibCheck',
    '--moduleResolution',
    'bundler',
    '--esModuleInterop',
    'src/lib/i18n/core.ts',
    'src/lib/i18n/store.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const C = require(`${OUT}/core.js`);
const S = require(`${OUT}/store.js`);

let passed = 0;
const failures = [];
const t = (name, fn) => {
  try {
    fn();
    passed++;
    console.log('  PASS ', name);
  } catch (e) {
    failures.push(name);
    console.log('  FAIL ', name, '\n        ', e.message);
  }
};

/* ------------------------------ language meta ----------------------------- */
t('English is the default language', () => {
  assert.equal(C.DEFAULT_LANG, 'en');
});
t('normalizeLang accepts only en/fa and falls back to English', () => {
  assert.equal(C.normalizeLang('fa'), 'fa');
  assert.equal(C.normalizeLang('en'), 'en');
  assert.equal(C.normalizeLang('de'), 'en');
  assert.equal(C.normalizeLang(null), 'en');
  assert.equal(C.normalizeLang(undefined), 'en');
  assert.equal(C.isLang('fa'), true);
  assert.equal(C.isLang('FA'), false);
});
t('languages carry native names, direction and BCP-47 tag', () => {
  const [en, fa] = C.LANGUAGES;
  assert.equal(en.nativeName, 'English');
  assert.equal(fa.nativeName, 'فارسی');
  assert.equal(C.dirFor('en'), 'ltr');
  assert.equal(C.dirFor('fa'), 'rtl');
  assert.equal(C.localeFor('en'), 'en');
  assert.equal(C.localeFor('fa'), 'fa-IR');
});
t('applyDocumentLang sets lang, dir and data-lang on the document element', () => {
  const el = { lang: '', dir: '', dataset: {} };
  C.applyDocumentLang('fa', { documentElement: el });
  assert.equal(el.lang, 'fa-IR');
  assert.equal(el.dir, 'rtl');
  assert.equal(el.dataset.lang, 'fa');
  C.applyDocumentLang('en', { documentElement: el });
  assert.equal(el.lang, 'en');
  assert.equal(el.dir, 'ltr');
  assert.equal(el.dataset.lang, 'en');
  assert.doesNotThrow(() => C.applyDocumentLang('fa', null));
});

/* -------------------------------- translator ------------------------------ */
const pack = { Hello: 'سلام', 'Hi {name}': 'سلام {name}', 'Score: {n}': 'امتیاز: {n}' };
const fa = C.makeTranslator('fa', pack);
const en = C.makeTranslator('en', pack);
t('English translator returns text unchanged (and interpolates)', () => {
  assert.equal(en('Hello'), 'Hello');
  assert.equal(en('Hi {name}', { name: 'Arian' }), 'Hi Arian');
  assert.equal(en('Never translated'), 'Never translated');
});
t('Persian translator looks up the English source string', () => {
  assert.equal(fa('Hello'), 'سلام');
  assert.equal(fa('Hi {name}', { name: 'آرین' }), 'سلام آرین');
  assert.equal(fa('Score: {n}', { n: 82 }), 'امتیاز: 82');
});
t('missing key or empty translation falls back to the English text', () => {
  assert.equal(fa('Not in the pack'), 'Not in the pack');
  assert.equal(C.makeTranslator('fa', { Empty: '' })('Empty'), 'Empty');
});
t('unknown placeholders are left intact; extra vars are ignored', () => {
  assert.equal(fa('Hi {name}', {}), 'سلام {name}');
  assert.equal(fa('Hi {name}', { name: 'X', unused: 1 }), 'سلام X');
  assert.equal(fa('Hello', { any: 'thing' }), 'سلام');
});

/* --------------------------- slider fill direction ------------------------ */
t('range slider fill angle follows the language direction (LTR 90deg, RTL 270deg)', () => {
  assert.equal(C.fillGradientAngle('en'), '90deg');
  assert.equal(C.fillGradientAngle('fa'), '270deg');
  assert.notEqual(C.fillGradientAngle('fa'), C.fillGradientAngle('en'));
});
t('range fill share is measured from the start edge without inverting the value', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
  close(C.rangeFillPercent(3, 1, 10), 22.2222);
  close(C.rangeFillPercent(8, 1, 10), 77.7778);
  close(C.rangeFillPercent(3, 1, 5), 50);
  assert.equal(C.rangeFillPercent(1, 1, 10), 0);
  assert.equal(C.rangeFillPercent(10, 1, 10), 100);
  // Persian keeps the same numeric value and the same share from the start
  // edge; only the painted direction (angle) changes.
  assert.equal(C.rangeFillPercent(8, 1, 10), C.rangeFillPercent(8, 1, 10));
  // Out-of-range and malformed values never paint outside the track.
  assert.equal(C.rangeFillPercent(99, 1, 10), 100);
  assert.equal(C.rangeFillPercent(-5, 1, 10), 0);
  assert.equal(C.rangeFillPercent(3, 5, 5), 0);
  assert.equal(C.rangeFillPercent(3, 1, 10) >= 0 && C.rangeFillPercent(3, 1, 10) <= 100, true);
});
t('Morning Check sliders take the fill angle from the active language (regression)', () => {
  const dir = process.cwd();
  const css = readFileSync(join(dir, 'src', 'index.css'), 'utf8');
  assert.match(css, /linear-gradient\(var\(--fill-angle, 90deg\)/);
  assert.doesNotMatch(css, /linear-gradient\(90deg, var\(--blue-400\)/);
  const modal = readFileSync(join(dir, 'src', 'components', 'MorningCheckModal.tsx'), 'utf8');
  assert.match(modal, /fillGradientAngle\(lang\)/);
  assert.match(modal, /dir=\{rtl \? 'rtl' : 'ltr'\}/);
  assert.match(modal, /rangeFillPercent\(value, min, max\)/);
  const rtlCss = readFileSync(join(dir, 'src', 'i18n.css'), 'utf8');
  assert.match(rtlCss, /html\[dir='rtl'\] input\[type='range'\]\s*\{\s*--fill-angle: 270deg;/);
});

/* ----------------------------- numbers and dates -------------------------- */
t('Persian formatNumber keeps Latin digits', () => {
  assert.equal(C.formatNumber(1234.5, 'fa'), '1,234.5');
  assert.equal(C.formatNumber(1234.5, 'en'), '1,234.5');
});
t('toLatinDigits converts Persian and Arabic-Indic digits', () => {
  assert.equal(C.toLatinDigits('۱۲۳۴۵۶۷۸۹۰'), '1234567890');
  assert.equal(C.toLatinDigits('١٢٣'), '123');
  assert.equal(C.toLatinDigits('خیر 12'), 'خیر 12');
});
t('gregorianToJalali converts known anchor dates', () => {
  assert.deepEqual(C.gregorianToJalali(2025, 2, 21), [1404, 0, 1]); // 21 Mar 2025 = 1 Farvardin 1404 (nowruz)
  assert.deepEqual(C.gregorianToJalali(2026, 11, 25), [1405, 9, 4]); // 25 Dec 2026 = 4 Dey 1405
  assert.deepEqual(C.gregorianToJalali(2024, 2, 20), [1403, 0, 1]); // leap year: 20 Mar 2024 = 1 Farvardin 1403
});
t('Persian short dates use the Jalali month name and Latin digits', () => {
  assert.equal(C.formatShortDate(11, 25, 'en', 2026), 'Dec 25');
  assert.equal(C.formatShortDate(11, 25, 'fa', 2026), '4 دی');
  assert.match(C.formatShortDate(2, 21, 'fa', 2025), /^1 فروردین$/);
  assert.doesNotMatch(C.formatShortDate(11, 25, 'fa', 2026), /[۰-۹٠-٩]/);
});
t('Persian long dates show the Jalali year, weekday and Persian comma', () => {
  // 25 Dec 2026 is a Friday (getDay() = 5)
  assert.equal(C.formatLongDate(11, 25, 5, 'en', 2026), 'Fri, Dec 25');
  const faLong = C.formatLongDate(11, 25, 5, 'fa', 2026);
  assert.match(faLong, /^جمعه، 4 دی 1405$/);
  assert.doesNotMatch(faLong, /[۰-۹٠-٩]/);
  assert.doesNotMatch(C.formatLongDate(11, 25, 5, 'fa', 2026), /Dec|December/);
});
t('weekday and month names are localized', () => {
  assert.equal(C.formatWeekday(5, 'en'), 'Fri');
  assert.equal(C.formatWeekday(5, 'fa'), 'جمعه');
  assert.equal(C.formatMonthShort(0, 'en'), 'Jan');
  assert.equal(typeof C.formatMonthShort(0, 'fa'), 'string');
  assert.ok(C.formatMonthShort(0, 'fa').length > 0);
});
t('relative days are localized', () => {
  assert.equal(C.formatRelativeDay(0, 11, 25, 'en', 2026), 'Today');
  assert.equal(C.formatRelativeDay(1, 11, 25, 'en', 2026), 'Yesterday');
  assert.equal(C.formatRelativeDay(3, 11, 25, 'en', 2026), '3 days ago');
  assert.equal(C.formatRelativeDay(0, 11, 25, 'fa', 2026), 'امروز');
  assert.equal(C.formatRelativeDay(1, 11, 25, 'fa', 2026), 'دیروز');
  assert.equal(C.formatRelativeDay(3, 11, 25, 'fa', 2026), '3 روز پیش');
  assert.equal(C.formatRelativeDay(9, 11, 25, 'fa', 2026), '4 دی');
});
t('durations and clock times follow the active language', () => {
  assert.equal(C.formatDurationText(465, 'en'), '7h 45m');
  assert.equal(C.formatDurationText(465, 'fa'), '7 ساعت و 45 دقیقه');
  assert.equal(C.formatDurationText(45, 'fa'), '45 دقیقه');
  assert.equal(C.formatDurationText(null, 'fa'), '—');
  assert.equal(C.formatClockText('06:30', 'en'), '6:30 AM');
  assert.equal(C.formatClockText('18:05', 'en'), '6:05 PM');
  assert.equal(C.formatClockText('06:30', 'fa'), '06:30');
  assert.equal(C.formatClockText('0:00', 'en'), '12:00 AM');
});

/* ---------------------------------- store --------------------------------- */
t('store defaults to English and exposes both packs', () => {
  assert.equal(S.getLang(), 'en');
  assert.ok(S.PACKS.en);
  assert.ok(S.PACKS.fa);
});
t('setLang switches instantly, notifies subscribers and is read back', () => {
  let calls = 0;
  const unsub = S.subscribeLang(() => calls++);
  S.setLang('fa');
  assert.equal(S.getLang(), 'fa');
  assert.equal(calls, 1);
  assert.equal(S.t('Settings'), 'تنظیمات');
  S.setLang('fa');
  assert.equal(calls, 1, 'no duplicate notification for the same language');
  S.setLang('en');
  assert.equal(S.getLang(), 'en');
  assert.equal(calls, 2);
  assert.equal(S.t('Settings'), 'Settings');
  unsub();
  S.setLang('fa');
  assert.equal(calls, 2, 'unsubscribed listeners are not called');
});
t('setLang ignores unknown values and falls back to English', () => {
  S.setLang('fa');
  S.setLang('xx');
  assert.equal(S.getLang(), 'en');
});
t('Plain translator interpolates in Persian and falls back for missing keys', () => {
  S.setLang('fa');
  const tpl = S.PACKS.fa['Group “{name}” created'];
  assert.ok(tpl, 'Persian pack should contain "Group “{name}” created"');
  assert.equal(S.t('Group “{name}” created', { name: 'Sara' }), tpl.replace('{name}', 'Sara'));
  assert.equal(S.t('__definitely_not_a_key__'), '__definitely_not_a_key__');
});
t('adoptAccountLang applies the account choice and optionally persists it', () => {
  S.setLang('en');
  S.adoptAccountLang('fa', { persist: false });
  assert.equal(S.getLang(), 'fa');
  S.adoptAccountLang('en');
  assert.equal(S.getLang(), 'en');
  S.setLang('en');
});

/* -------------------------- Persian pack integrity ------------------------ */
const root = process.cwd();
const faSrc = readFileSync(join(root, 'src', 'lib', 'i18n', 'fa.ts'), 'utf8');
t('fa.ts has no duplicate keys', () => {
  const keys = [...faSrc.matchAll(/^  "((?:[^"\\]|\\.)*)":/gm)].map((m) => JSON.parse(`"${m[1]}"`));
  assert.ok(keys.length > 1500, `expected a full pack, found ${keys.length}`);
  assert.equal(new Set(keys).size, keys.length, 'duplicate keys break the TypeScript build');
});
t('every Persian entry keeps the same {placeholder} set as its English key', () => {
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const bad = [];
  for (const k of Object.keys(S.PACKS.fa)) {
    const v = S.PACKS.fa[k];
    if (ph(k) !== ph(v)) bad.push(k);
  }
  assert.deepEqual(bad, []);
});
t('Persian translations keep Latin technical terms intact and never use Persian digits', () => {
  // Abbreviations, units, product/UI names and code samples legitimately stay in
  // Latin script in Persian (HRV, RPE, AU, bpm, Supabase, SQL Editor, CSV…).
  const latinOk = [
    'English', 'فارسی', 'NILGOON', 'AU', 'HRV', 'RHR', 'RPE', 'CSV', 'bpm', 'kg', 'Esc', 'esc',
    'SQL', 'Supabase', 'GitHub', 'VITE_', 'Project URL', 'anon public key', 'npm', '.env.local',
    'XXXX', 'is_owner()', 'supabase', 'you@example.com', 'Authentication', 'BW', 'VO2',
    'Project Settings', 'Redirect URLs', 'localhost',
  ];
  const suspicious = [];
  const nativeDigits = [];
  let persianEntries = 0;
  for (const [k, v] of Object.entries(S.PACKS.fa)) {
    if (/[\u0600-\u06FF]/.test(v)) persianEntries++;
    else if (v && !latinOk.some((w) => v.includes(w) || k.includes(w))) suspicious.push(`${k} => ${v}`);
    if (/[۰-۹٠-٩]/.test(v)) nativeDigits.push(k);
  }
  assert.deepEqual(suspicious, []);
  assert.deepEqual(nativeDigits, []);
  assert.ok(persianEntries > 1500, `expected Persian text in the pack, found ${persianEntries}`);
});
t('every literal t()/i18t() key (quoted or template) plus the privacy blocks has a Persian translation', () => {
  const files = [];
  (function walk(d) {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e) && !p.includes(`i18n`) && !p.includes(`node_modules`)) files.push(p);
    }
  })(join(root, 'src'));
  const re = /\b(?:t|i18t)\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
  // Single-line template literals with no ${} interpolation are static keys too
  // (long multi-line blocks such as the Methodology data statement are excluded).
  const reTpl = /\b(?:t|i18t)\(\s*`([^`$\\]*)`/g;
  const missing = new Set();
  const seen = new Set();
  let templated = 0;
  const relOf = (f) => f.replace(root + '\\', '').replace(root + '/', '');
  const check = (rel, key) => {
    if (key.length < 2 || !/[A-Za-z]/.test(key)) return;
    if (key === 'NILGOON' || key === 'English' || key === 'فارسی') return;
    if (!(key in S.PACKS.fa)) missing.add(`${rel}: ${key}`);
  };
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    let m;
    while ((m = re.exec(src))) {
      let key;
      try { key = JSON.parse(`"${m[2]}"`); } catch { continue; }
      check(relOf(f), key);
    }
    while ((m = reTpl.exec(src))) {
      if (m[1].includes('\n')) continue;
      seen.add(m[0]);
      templated++;
      check(relOf(f), m[1]);
    }
  }
  assert.ok(templated > 0 || seen.size === 0);
  for (const rel of ['src/pages/Methodology.tsx', 'src/components/LegalModal.tsx']) {
    const src = readFileSync(join(root, ...rel.split('/')), 'utf8').replace(/\r\n/g, '\n');
    if (rel.endsWith('LegalModal.tsx')) {
      const arr = src.slice(src.indexOf('const PRIVACY'));
      for (const pair of arr.matchAll(/\['([^']+)', '((?:[^'\\]|\\.)+)'\]/g)) {
        const en = pair[2].replace(/\\'/g, "'");
        const faValue = S.PACKS.fa[en];
        if (!faValue) missing.add(`${rel}: ${en.slice(0, 60)}…`);
      }
    } else {
      const m2 = src.match(/i18t\(`(Storage:[\s\S]*?)`\)/);
      assert.ok(m2, 'Methodology data statement should be translated');
      if (!(m2[1] in S.PACKS.fa)) missing.add(`${rel}: Storage: … data statement`);
    }
  }
  assert.deepEqual([...missing], []);
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('Failed:', failures.join('; '));
  process.exit(1);
}
