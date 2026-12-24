/* Unit tests for the Training Report v2 category helpers + unchanged load. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'ngtrain');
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
    'src/lib/workoutCategories.ts',
    'src/lib/utils.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const wc = require(`${OUT}/workoutCategories.js`);
const utils = require(`${OUT}/utils.js`);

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

const CATS = [
  'Aerobic / Endurance',
  'Threshold',
  'Sprint / Speed',
  'Technique / Skills',
  'Race Simulation',
  'Recovery',
];

t('first screen has exactly Pool, Gym, Dryland', () => {
  assert.deepEqual(wc.MAIN_TYPES.map((m) => m.type), ['Pool', 'Gym', 'Dryland']);
});
t('Race Simulation and Recovery are not top-level types', () => {
  assert.ok(!wc.MAIN_TYPES.some((m) => /Race|Recovery/i.test(m.type)));
});
t('six swimming categories in exact order', () => {
  assert.deepEqual(wc.SWIM_CATEGORIES.map((c) => c.title), CATS);
});
t('category numbers are 01..06', () => {
  assert.deepEqual(wc.SWIM_CATEGORIES.map((c) => c.num), ['01', '02', '03', '04', '05', '06']);
});
t('exact category descriptions from the spec', () => {
  const descs = Object.fromEntries(wc.SWIM_CATEGORIES.map((c) => [c.title, c.desc]));
  assert.equal(descs['Aerobic / Endurance'], 'Aerobic conditioning and swimming endurance.');
  assert.equal(descs['Threshold'], 'Threshold training and sustained high-intensity swimming.');
  assert.equal(descs['Sprint / Speed'], 'Sprint speed, acceleration, and maximum swimming speed.');
  assert.equal(descs['Technique / Skills'], 'Stroke technique, drills, starts, turns, and swimming efficiency.');
  assert.equal(descs['Race Simulation'], 'Race pace, race preparation, and simulated competition sessions.');
  assert.equal(descs['Recovery'], 'Easy swimming, active recovery, and low-intensity sessions.');
});
t('every category has an icon', () => {
  assert.ok(wc.SWIM_CATEGORIES.every((c) => typeof c.icon === 'string' && c.icon.length > 0));
});
t('isSwimCategory accepts the six and rejects others', () => {
  assert.ok(CATS.every((c) => wc.isSwimCategory(c)));
  assert.equal(wc.isSwimCategory('Butterfly'), false);
  assert.equal(wc.isSwimCategory(null), false);
});

for (const cat of CATS) {
  t(`Pool + ${cat} displays "Pool — ${cat}"`, () => {
    const s = { type: 'Pool', workoutCategory: cat };
    assert.equal(wc.sessionTypeLabel(s), `Pool — ${cat}`);
    assert.equal(wc.trainingFilterValue(s), `Pool:${cat}`);
  });
}

t('old Pool record without category displays "Pool — Uncategorized"', () => {
  const s = { type: 'Pool', workoutCategory: null };
  assert.equal(wc.sessionTypeLabel(s), 'Pool — Uncategorized');
  assert.equal(wc.sessionTypeLabel({ type: 'Pool' }), 'Pool — Uncategorized');
  assert.equal(wc.trainingFilterValue(s), 'Pool:Uncategorized');
  assert.equal(wc.categoryOf(s), null);
  assert.equal(wc.sessionTypeParts(s).uncategorized, true);
});
t('legacy Competition maps to Pool — Race Simulation', () => {
  assert.equal(wc.sessionTypeLabel({ type: 'Competition' }), 'Pool — Race Simulation');
  assert.equal(wc.mainTypeOf({ type: 'Competition' }), 'Pool');
});
t('legacy Recovery maps to Pool — Recovery', () => {
  assert.equal(wc.sessionTypeLabel({ type: 'Recovery' }), 'Pool — Recovery');
});
t('Gym (unclassified) and Dryland display their own labels only', () => {
  // Gym reports now carry classification; legacy Gym rows without one show Unclassified.
  assert.equal(wc.sessionTypeLabel({ type: 'Gym', workoutCategory: null }), 'Gym — Unclassified');
  assert.equal(wc.sessionTypeLabel({ type: 'Dryland' }), 'Dryland');
  assert.equal(wc.categoryOf({ type: 'Gym', workoutCategory: null }), null);
  assert.equal(wc.sessionTypeLabel({ type: 'Gym', workoutCategory: 'Threshold' }), 'Gym — Unclassified');
});

t('filters: Pool includes all Pool sessions, Gym only Gym', () => {
  const rows = [
    { type: 'Pool', workoutCategory: 'Sprint / Speed' },
    { type: 'Pool', workoutCategory: null },
    { type: 'Competition' },
    { type: 'Gym' },
    { type: 'Dryland' },
  ];
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'all')).length, 5);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Pool')).length, 3);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Pool:Sprint / Speed')).length, 1);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Pool:Uncategorized')).length, 1);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Pool:Recovery')).length, 0);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Gym')).length, 1);
  assert.equal(rows.filter((r) => wc.matchesTrainingFilter(r, 'Dryland')).length, 1);
});
t('filter options cover all six categories + Uncategorized + Gym + Dryland', () => {
  const vals = wc.TRAINING_FILTER_OPTIONS.map((o) => o.value);
  for (const c of CATS) assert.ok(vals.includes(`Pool:${c}`), `missing ${c}`);
  assert.ok(vals.includes('Pool:Uncategorized'));
  assert.ok(vals.includes('Gym'));
  assert.ok(vals.includes('Dryland'));
});
t('edit draft helpers map legacy rows onto Pool + category', () => {
  assert.equal(wc.draftTypeForEdit({ type: 'Competition' }), 'Pool');
  assert.equal(wc.draftCategoryForEdit({ type: 'Competition' }), 'Race Simulation');
  assert.equal(wc.draftTypeForEdit({ type: 'Recovery' }), 'Pool');
  assert.equal(wc.draftCategoryForEdit({ type: 'Recovery' }), 'Recovery');
  assert.equal(wc.draftCategoryForEdit({ type: 'Pool', workoutCategory: null }), null);
  assert.equal(wc.draftTypeForEdit({ type: 'Gym' }), 'Gym');
});
t('training load formula is unchanged for every category (duration × RPE)', () => {
  for (const cat of CATS) {
    const s = { type: 'Pool', workoutCategory: cat, durationMin: 60, rpe: 7 };
    assert.equal(utils.sessionLoad(s), 420);
  }
  assert.equal(utils.sessionLoad({ type: 'Gym', durationMin: 45, rpe: 8 }), 360);
  assert.equal(utils.sessionLoad({ type: 'Pool', workoutCategory: null, durationMin: 90, rpe: 5 }), 450);
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
