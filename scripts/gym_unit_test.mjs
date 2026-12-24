/* Unit tests for NILGOON Gym classification helpers + unchanged Training Load. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'nggym');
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
    'src/lib/gymCategories.ts',
    'src/lib/workoutCategories.ts',
    'src/lib/utils.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const gym = require(`${OUT}/gymCategories.js`);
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

/* ------------------------------ metadata ------------------------------ */

t('four body areas in the specified order', () => {
  assert.deepEqual(gym.BODY_REGIONS.map((b) => b.id), ['upper_body', 'lower_body', 'core', 'full_body']);
  assert.deepEqual(gym.BODY_REGIONS.map((b) => b.title), ['Upper Body', 'Lower Body', 'Core', 'Full Body']);
});
t('body area descriptions match the spec', () => {
  const d = Object.fromEntries(gym.BODY_REGIONS.map((b) => [b.id, b.desc]));
  assert.equal(d.upper_body, 'Chest, back, shoulders, and arms.');
  assert.equal(d.lower_body, 'Quadriceps, hamstrings, glutes, and calves.');
  assert.equal(d.core, 'Abdominal muscles, obliques, and trunk stability.');
  assert.equal(d.full_body, 'Training involving the entire body.');
});
t('all body areas have icons', () => {
  assert.ok(gym.BODY_REGIONS.every((b) => typeof b.icon === 'string' && b.icon.length > 0));
});
t('13 specific muscle groups with the exact labels', () => {
  assert.deepEqual(gym.MUSCLE_GROUPS.map((m) => m.label), [
    'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms',
    'Quadriceps', 'Hamstrings', 'Glutes', 'Calves',
    'Abs', 'Obliques', 'Lower Back',
  ]);
  assert.equal(gym.MUSCLE_GROUPS.length, 13);
});
t('six training focuses in order, with icons and descriptions', () => {
  assert.deepEqual(gym.GYM_FOCUSES.map((f) => f.id), [
    'explosive_power', 'strength', 'hypertrophy', 'muscular_endurance', 'circuit_conditioning', 'general_standard',
  ]);
  assert.deepEqual(gym.GYM_FOCUSES.map((f) => f.title), [
    'Explosive / Power', 'Strength', 'Hypertrophy', 'Muscular Endurance', 'Circuit / Conditioning', 'General / Standard',
  ]);
  const d = Object.fromEntries(gym.GYM_FOCUSES.map((f) => [f.id, f.desc]));
  assert.equal(d.explosive_power, 'Explosive strength and power-oriented training.');
  assert.equal(d.strength, 'Focused on developing muscular strength.');
  assert.equal(d.hypertrophy, 'Resistance training focused on muscle growth.');
  assert.equal(d.muscular_endurance, 'Training focused on muscular endurance.');
  assert.equal(d.circuit_conditioning, 'Circuit-based or general physical conditioning.');
  assert.equal(d.general_standard, 'Regular gym training without one specific primary focus.');
  assert.ok(gym.GYM_FOCUSES.every((f) => f.icon));
});

/* ------------------------- selection behaviour ------------------------- */

t('multiple body areas can be selected', () => {
  let sel = gym.toggleBodyRegion([], 'upper_body');
  sel = gym.toggleBodyRegion(sel, 'core');
  assert.deepEqual(sel, ['upper_body', 'core']);
  assert.equal(gym.bodyRegionsLabel(sel), 'Upper Body + Core');
});
t('selecting all three individual areas becomes Full Body', () => {
  assert.deepEqual(gym.normalizeBodyRegions(['upper_body', 'lower_body', 'core']), ['full_body']);
  let sel = gym.toggleBodyRegion(['upper_body', 'lower_body'], 'core');
  assert.deepEqual(sel, ['full_body']);
});
t('Full Body is mutually exclusive with individual areas', () => {
  assert.deepEqual(gym.normalizeBodyRegions(['full_body', 'upper_body']), ['full_body']);
  assert.deepEqual(gym.toggleBodyRegion(['upper_body'], 'full_body'), ['full_body']);
  assert.deepEqual(gym.toggleBodyRegion(['full_body'], 'full_body'), []);
});
t('toggling an individual area off a Full Body selection expands and removes it', () => {
  assert.deepEqual(gym.toggleBodyRegion(['full_body'], 'upper_body'), ['lower_body', 'core']);
});
t('only relevant muscles are offered per body area', () => {
  assert.deepEqual(gym.musclesForRegions(['upper_body']).map((m) => m.label), [
    'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms',
  ]);
  assert.deepEqual(gym.musclesForRegions(['lower_body']).map((m) => m.label), ['Quadriceps', 'Hamstrings', 'Glutes', 'Calves']);
  assert.deepEqual(gym.musclesForRegions(['core']).map((m) => m.label), ['Abs', 'Obliques', 'Lower Back']);
  assert.equal(gym.musclesForRegions(['full_body']).length, 13);
  assert.deepEqual(gym.musclesForRegions(['upper_body', 'core']).map((m) => m.id), [
    'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'lower_back',
  ]);
});
t('muscles not belonging to the chosen body area are dropped', () => {
  assert.deepEqual(gym.normalizeMuscles(['upper_body'], ['chest', 'abs', 'glutes']), ['chest']);
  assert.deepEqual(gym.toggleMuscle(['chest'], 'abs', ['upper_body']), ['chest']);
});
t('specific muscles are optional', () => {
  assert.deepEqual(gym.normalizeMuscles(['upper_body'], []), []);
});

/* ------------------------------ labels -------------------------------- */

t('Gym labels follow "Gym — Body — Focus"', () => {
  const s = { type: 'Gym', bodyRegions: ['upper_body'], trainingFocus: 'strength' };
  assert.equal(gym.gymSessionLabel(s), 'Gym — Upper Body — Strength');
  assert.equal(wc.sessionTypeLabel(s), 'Gym — Upper Body — Strength');
  assert.equal(gym.gymSessionLabel({ type: 'Gym', bodyRegions: ['upper_body', 'core'], trainingFocus: 'explosive_power' }), 'Gym — Upper Body + Core — Explosive / Power');
  assert.equal(gym.gymSessionLabel({ type: 'Gym', bodyRegions: ['full_body'], trainingFocus: 'general_standard' }), 'Gym — Full Body — General / Standard');
  assert.equal(gym.gymSessionLabel({ type: 'Gym', bodyRegions: ['lower_body'], trainingFocus: 'hypertrophy' }), 'Gym — Lower Body — Hypertrophy');
  assert.equal(gym.gymSessionLabel({ type: 'Gym', bodyRegions: ['core'], trainingFocus: 'muscular_endurance' }), 'Gym — Core — Muscular Endurance');
});
t('older Gym records without classification show Unclassified', () => {
  const old = { type: 'Gym' };
  assert.equal(gym.gymSessionLabel(old), 'Gym — Unclassified');
  assert.equal(wc.sessionTypeLabel(old), 'Gym — Unclassified');
  assert.equal(gym.isGymClassified(old), false);
});
t('Pool labels are unchanged', () => {
  assert.equal(wc.sessionTypeLabel({ type: 'Pool', workoutCategory: 'Threshold' }), 'Pool — Threshold');
  assert.equal(wc.sessionTypeLabel({ type: 'Pool', workoutCategory: null }), 'Pool — Uncategorized');
  assert.equal(wc.sessionTypeLabel({ type: 'Dryland' }), 'Dryland');
  assert.equal(wc.sessionTypeLabel({ type: 'Competition' }), 'Pool — Race Simulation');
});

/* ------------------------------ filters ------------------------------- */

t('filter options include every body area and focus', () => {
  const values = new Set(wc.TRAINING_FILTER_OPTIONS.map((o) => o.value));
  for (const r of ['upper_body', 'lower_body', 'core', 'full_body']) assert.ok(values.has(`Gym:region:${r}`), r);
  for (const f of gym.GYM_FOCUSES.map((x) => x.id)) assert.ok(values.has(`Gym:focus:${f}`), f);
  assert.ok(values.has('Gym:unclassified'));
});
t('Gym filters match classifications and unclassified legacy rows', () => {
  const upperCore = { type: 'Gym', bodyRegions: ['upper_body', 'core'], trainingFocus: 'general_standard' };
  const old = { type: 'Gym' };
  const pool = { type: 'Pool', workoutCategory: 'Threshold' };
  assert.equal(wc.matchesTrainingFilter(upperCore, 'Gym:region:upper_body'), true);
  assert.equal(wc.matchesTrainingFilter(upperCore, 'Gym:region:core'), true);
  assert.equal(wc.matchesTrainingFilter(upperCore, 'Gym:region:lower_body'), false);
  assert.equal(wc.matchesTrainingFilter(upperCore, 'Gym:focus:general_standard'), true);
  assert.equal(wc.matchesTrainingFilter(upperCore, 'Gym:focus:strength'), false);
  assert.equal(wc.matchesTrainingFilter(old, 'Gym:unclassified'), true);
  assert.equal(wc.matchesTrainingFilter(old, 'Gym:focus:strength'), false);
  assert.equal(wc.matchesTrainingFilter(old, 'Gym'), true);
  assert.equal(wc.matchesTrainingFilter(pool, 'Gym'), false);
  assert.equal(wc.matchesTrainingFilter(pool, 'Gym:region:core'), false);
  assert.equal(wc.matchesTrainingFilter(pool, 'Pool:Threshold'), true);
});
t('Full Body sessions surface under individual area filters', () => {
  const full = { type: 'Gym', bodyRegions: ['full_body'], trainingFocus: 'strength' };
  assert.equal(wc.matchesTrainingFilter(full, 'Gym:region:full_body'), true);
  assert.equal(wc.matchesTrainingFilter(full, 'Gym:region:core'), true);
});

/* ------------------------ training load unchanged --------------------- */

t('Training Load is still round(duration × RPE)', () => {
  assert.equal(utils.sessionLoad({ durationMin: 75, rpe: 7 }), 525);
  assert.equal(utils.sessionLoad({ durationMin: 45, rpe: 8 }), 360);
});
t('Gym classification does not change Training Load', () => {
  const base = { durationMin: 60, rpe: 7 };
  const explosive = { ...base, type: 'Gym', bodyRegions: ['upper_body'], trainingFocus: 'explosive_power' };
  const general = { ...base, type: 'Gym', bodyRegions: ['full_body'], trainingFocus: 'general_standard' };
  const circuit = { ...base, type: 'Gym', bodyRegions: ['full_body'], trainingFocus: 'circuit_conditioning' };
  assert.equal(utils.sessionLoad(explosive), 420);
  assert.equal(utils.sessionLoad(general), 420);
  assert.equal(utils.sessionLoad(circuit), 420);
});

/* ----------------------------- analytics ------------------------------ */

const sample = [
  { id: '1', date: '2026-12-01', type: 'Gym', durationMin: 60, rpe: 8, distanceM: null, bodyRegions: ['upper_body'], trainingFocus: 'strength', exerciseDetails: [{ name: 'Bench Press', muscle: 'chest', sets: 4, reps: 6, weightKg: 70 }] },
  { id: '2', date: '2026-12-03', type: 'Gym', durationMin: 75, rpe: 7, distanceM: null, bodyRegions: ['upper_body', 'core'], muscleGroups: ['chest', 'abs'], trainingFocus: 'explosive_power', secondaryFocus: 'strength', exerciseDetails: [{ name: 'Bench Press', muscle: 'chest', sets: 5, reps: 5, weightKg: 75 }] },
  { id: '3', date: '2026-12-05', type: 'Gym', durationMin: 50, rpe: 9, distanceM: null, bodyRegions: ['lower_body'], trainingFocus: 'hypertrophy', exerciseDetails: [{ name: 'Back Squat', muscle: 'quadriceps', sets: 4, reps: 8, weightKg: 100 }] },
  { id: '4', date: '2026-12-08', type: 'Gym', durationMin: 45, rpe: 6, distanceM: null, bodyRegions: ['full_body'], trainingFocus: 'general_standard' },
  { id: '5', date: '2026-12-10', type: 'Gym', durationMin: 40, rpe: 5, distanceM: null }, // legacy, unclassified
  { id: '6', date: '2026-12-04', type: 'Pool', workoutCategory: 'Threshold', durationMin: 90, rpe: 8, distanceM: 4000 },
];

t('gymStats counts only Gym sessions and keeps totals honest', () => {
  const s = gym.gymStats(sample);
  assert.equal(s.sessions, 5);
  assert.equal(s.totalMinutes, 270);
  assert.equal(s.avgDuration, 54);
  assert.equal(s.avgRpe, 7);
  assert.equal(s.unclassified, 1);
  assert.equal(s.classified, 4);
});
t('body-area distribution counts each selected area', () => {
  const s = gym.gymStats(sample);
  const map = Object.fromEntries(s.byRegion.map((r) => [r.key, r.sessions]));
  assert.equal(map.upper_body, 2);
  assert.equal(map.core, 1);
  assert.equal(map.lower_body, 1);
  assert.equal(map.full_body, 1);
});
t('focus distribution covers all focuses plus Unclassified', () => {
  const s = gym.gymStats(sample);
  const map = Object.fromEntries(s.byFocus.map((r) => [r.key, r.sessions]));
  assert.equal(map.strength, 1);
  assert.equal(map.explosive_power, 1);
  assert.equal(map.hypertrophy, 1);
  assert.equal(map.general_standard, 1);
  assert.equal(map.unclassified, 1);
  assert.equal(map.muscular_endurance, undefined);
});
t('muscle distribution only uses provided muscle groups', () => {
  const s = gym.gymStats(sample);
  const map = Object.fromEntries(s.byMuscle.map((r) => [r.key, r.sessions]));
  assert.equal(map.chest, 1);
  assert.equal(map.abs, 1);
});
t('weekly / monthly activity count Gym sessions only', () => {
  const weeks = gym.gymWeeklyActivity(sample, '2026-12-01', '2026-12-14');
  assert.ok(weeks.length >= 2);
  assert.equal(weeks.reduce((a, w) => a + w.sessions, 0), 5);
  const months = gym.gymMonthlyActivity(sample, '2026-12-01', '2026-12-31');
  assert.equal(months.length, 1);
  assert.equal(months[0].sessions, 5);
  assert.equal(months[0].minutes, 270);
});
t('RPE trend is chronological and Gym-only', () => {
  const trend = gym.gymRpeTrend(sample);
  assert.deepEqual(trend.map((p) => p.date), ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-08', '2026-12-10']);
  assert.ok(trend.every((p) => p.value >= 1 && p.value <= 10));
});
t('exercise history aggregates sessions and progression', () => {
  const hist = gym.exerciseHistory(sample);
  const bench = hist.find((e) => e.name === 'Bench Press');
  assert.ok(bench);
  assert.equal(bench.sessions, 2);
  assert.equal(bench.totalSets, 9);
  assert.equal(bench.bestWeightKg, 75);
  const prog = gym.exerciseProgression(sample, 'Bench Press');
  assert.deepEqual(prog.map((p) => p.value), [70, 75]);
});
t('derived counts fall back to exercise details without overwriting explicit totals', () => {
  const s = { exerciseDetails: [{ name: 'Row', sets: 4 }], exerciseCount: null, workingSets: null };
  assert.equal(gym.derivedExerciseCount(s), 1);
  assert.equal(gym.derivedWorkingSets(s), 4);
  assert.equal(gym.derivedWorkingSets({ ...s, workingSets: 12 }), 12);
});
t('unclassified legacy sessions are never invented into categories', () => {
  const s = gym.gymStats(sample);
  assert.equal(s.byFocus.find((r) => r.key === 'unclassified')?.sessions, 1);
  assert.equal(s.byRegion.reduce((a, r) => a + r.sessions, 0), 5); // upper 2 + core 1 + lower 1 + full 1
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('FAILED:', failures);
  process.exit(1);
}
