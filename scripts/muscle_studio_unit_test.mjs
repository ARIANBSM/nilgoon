/* Unit tests for the Muscle Selection Studio catalog, stable ids, selection
   rules, legacy compatibility, anatomy coverage, CSV and Persian labels. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'ngmuscles');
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
    'src/lib/muscles.ts',
    'src/lib/muscleAnatomy.ts',
    'src/lib/export.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const M = require(`${OUT}/muscles.js`);
const A = require(`${OUT}/muscleAnatomy.js`);
const E = require(`${OUT}/export.js`);
const S = require(`${OUT}/i18n/store.js`);

let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log('  PASS ', name);
  } catch (e) {
    failures.push(name);
    console.log('  FAIL ', name, '\n        ', e.message);
  }
};

const FRONT_GROUPS = [
  'Pectoralis Major', 'Anterior Deltoid', 'Lateral Deltoid', 'Biceps Brachii', 'Forearms',
  'Rectus Abdominis', 'External Obliques', 'Quadriceps', 'Adductors', 'Calves',
];
const BACK_GROUPS = [
  'Trapezius', 'Posterior Deltoid', 'Rhomboids', 'Latissimus Dorsi', 'Triceps Brachii',
  'Forearms', 'Erector Spinae', 'Gluteus Maximus', 'Hamstrings', 'Calves',
];
const ALL_COARSE = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms',
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'abs', 'obliques', 'lower_back',
];

/* ----------------------------- catalog ------------------------------ */

test('regions expose 28 unique stable ids, not display names', () => {
  const ids = M.MUSCLE_REGIONS.map((m) => m.id);
  assert.equal(ids.length, 28);
  assert.equal(new Set(ids).size, 28);
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9_]*$/);
  assert.equal(M.isMuscleRegionId('Upper Chest'), false);
  assert.equal(M.isMuscleRegionId('pec_clavicular'), true);
  assert.equal(M.isMuscleRegionId(null), false);
});

test('front view lists the 10 required muscle groups in order', () => {
  assert.deepEqual(M.FRONT_MUSCLE_GROUPS.map((id) => M.muscleParentMeta(id).name), FRONT_GROUPS);
  assert.equal(M.musclesForView('front').length, 16);
});

test('back view lists the 10 required muscle groups in order', () => {
  assert.deepEqual(M.BACK_MUSCLE_GROUPS.map((id) => M.muscleParentMeta(id).name), BACK_GROUPS);
  assert.equal(M.musclesForView('back').length, 16);
});

test('forearms and calves are shared between views; total stays 28 regions', () => {
  const shared = M.MUSCLE_REGIONS.filter((m) => m.views.includes('front') && m.views.includes('back'));
  assert.deepEqual(shared.map((m) => m.id), [
    'forearms',
    'calves_gastrocnemius_medial',
    'calves_gastrocnemius_lateral',
    'calves_soleus',
  ]);
  assert.equal(M.musclesForView('front').length + M.musclesForView('back').length - shared.length, 28);
});

test('large muscles are split into individually selectable subdivisions', () => {
  const count = (parentId) => M.MUSCLE_REGIONS.filter((m) => m.parentId === parentId).length;
  assert.equal(count('pectoralis_major'), 2);
  assert.equal(count('rectus_abdominis'), 2);
  assert.equal(count('quadriceps'), 3);
  assert.equal(count('calves'), 3);
  assert.equal(count('trapezius'), 3);
  assert.equal(count('triceps_brachii'), 2);
  assert.equal(count('hamstrings'), 2);
  assert.equal(M.MUSCLE_PARENTS.length, 18);
});

test('every region has a parent, required anatomy fields and a coarse mapping', () => {
  for (const m of M.MUSCLE_REGIONS) {
    assert.ok(M.MUSCLE_PARENTS.some((p) => p.id === m.parentId), `${m.id} parent`);
    assert.ok(['upper_body', 'lower_body', 'core'].includes(m.bodyRegion), `${m.id} bodyRegion`);
    assert.ok(ALL_COARSE.includes(m.coarseGroup), `${m.id} coarseGroup`);
    assert.ok(m.commonName.length > 2, `${m.id} commonName`);
    assert.ok(m.anatomicalName.length > 3, `${m.id} anatomicalName`);
    assert.ok(m.location.length > 10, `${m.id} location`);
    assert.ok(m.views.length > 0, `${m.id} views`);
  }
});

test('Persian labels exist for every parent, common name, anatomical name and location', () => {
  const english = new Map(M.MUSCLE_REGIONS.map((m) => [m.id, [m.commonName, m.anatomicalName, m.location]]));
  const englishParents = new Map(M.MUSCLE_PARENTS.map((p) => [p.id, p.name]));
  S.setLang('fa');
  try {
    for (const p of M.MUSCLE_PARENTS) {
      assert.match(p.name, /[\u0600-\u06FF]/, `${p.id} parent Persian`);
      assert.notEqual(p.name, englishParents.get(p.id));
    }
    for (const m of M.MUSCLE_REGIONS) {
      const [common, anatomical, location] = english.get(m.id);
      for (const value of [m.commonName, m.anatomicalName, m.location]) {
        assert.match(value, /[\u0600-\u06FF]/, `${m.id} Persian label`);
        assert.doesNotMatch(value, /[۰-۹٠-٩]/, `${m.id} must keep Latin digits`);
      }
      assert.notEqual(m.commonName, common);
      assert.notEqual(m.anatomicalName, anatomical);
      assert.notEqual(m.location, location);
    }
  } finally {
    S.setLang('en');
  }
});

/* --------------------------- normalisation -------------------------- */

test('normalise keeps valid ids only, de-duplicates, orders canonically and fixes missing roles', () => {
  const out = M.normalizeMuscleSelections([
    { id: 'forearms', role: 'secondary' },
    null,
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'not_a_muscle', role: 'primary' },
    { id: 'forearms', role: 'primary' },
    { id: 'biceps_brachii', role: 'boss' },
    'upper chest',
  ]);
  assert.deepEqual(out, [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'biceps_brachii', role: 'primary' },
    { id: 'forearms', role: 'secondary' },
  ]);
  assert.deepEqual(M.normalizeMuscleSelections(null), []);
  assert.deepEqual(M.normalizeMuscleSelections('chest'), []);
});

test('toggle: first selection is primary, later ones default to secondary', () => {
  let sel = M.toggleMuscleSelection([], 'pec_clavicular');
  assert.deepEqual(sel, [{ id: 'pec_clavicular', role: 'primary' }]);
  sel = M.toggleMuscleSelection(sel, 'forearms');
  assert.deepEqual(sel, [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'forearms', role: 'secondary' },
  ]);
  sel = M.toggleMuscleSelection(sel, 'quadriceps_rectus_femoris');
  assert.deepEqual(sel.map((s) => s.role), ['primary', 'secondary', 'secondary']);
  sel = M.toggleMuscleSelection(sel, 'forearms');
  assert.deepEqual(sel.map((s) => s.id), ['pec_clavicular', 'quadriceps_rectus_femoris']);
});

test('toggle again removes a selected region without changing other roles', () => {
  let sel = [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'forearms', role: 'secondary' },
    { id: 'quadriceps_rectus_femoris', role: 'primary' },
  ];
  sel = M.toggleMuscleSelection(sel, 'pec_clavicular');
  assert.deepEqual(sel, [
    { id: 'forearms', role: 'secondary' },
    { id: 'quadriceps_rectus_femoris', role: 'primary' },
  ]);
});

test('roles can be changed at any time, including before selection', () => {
  let sel = [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'forearms', role: 'secondary' },
  ];
  sel = M.setMuscleSelectionRole(sel, 'pec_clavicular', 'secondary');
  assert.equal(sel.find((s) => s.id === 'pec_clavicular').role, 'secondary');
  sel = M.setMuscleSelectionRole(sel, 'pec_clavicular', 'primary');
  assert.equal(sel.find((s) => s.id === 'pec_clavicular').role, 'primary');
  sel = M.setMuscleSelectionRole(sel, 'latissimus_dorsi', 'primary');
  assert.deepEqual(sel.find((s) => s.id === 'latissimus_dorsi'), { id: 'latissimus_dorsi', role: 'primary' });
  assert.equal(sel.length, 3);
});

test('removal, role partitions and counts stay exact', () => {
  const sel = [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'biceps_brachii', role: 'secondary' },
    { id: 'forearms', role: 'secondary' },
    { id: 'latissimus_dorsi', role: 'primary' },
  ];
  assert.deepEqual(M.selectionsForRole(sel, 'primary').map((s) => s.id), ['pec_clavicular', 'latissimus_dorsi']);
  assert.deepEqual(M.selectionsForRole(sel, 'secondary').map((s) => s.id), ['biceps_brachii', 'forearms']);
  const removed = M.removeMuscleSelection(sel, 'biceps_brachii');
  assert.equal(removed.length, 3);
  assert.equal(removed.some((s) => s.id === 'biceps_brachii'), false);
  assert.equal(M.hasPrimaryMuscle(removed), true);
  assert.equal(M.hasPrimaryMuscle([{ id: 'forearms', role: 'secondary' }]), false);
});

/* ------------------------ body areas & coarse ----------------------- */

test('specific selections are restricted to the covered body areas', () => {
  const sel = [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'quadriceps_rectus_femoris', role: 'secondary' },
    { id: 'rectus_abdominis_lower', role: 'secondary' },
  ];
  assert.deepEqual(M.normalizeMuscleSelectionsForRegions(['upper_body'], sel), [
    { id: 'pec_clavicular', role: 'primary' },
  ]);
  assert.deepEqual(M.normalizeMuscleSelectionsForRegions(['upper_body', 'lower_body'], sel).map((s) => s.id), [
    'pec_clavicular',
    'quadriceps_rectus_femoris',
  ]);
  assert.equal(M.normalizeMuscleSelectionsForRegions(['full_body'], sel).length, 3);
  assert.deepEqual(M.normalizeMuscleSelectionsForRegions([], sel), []);
});

test('coarse groups are derived from fine selections in canonical order', () => {
  const sel = [
    { id: 'biceps_brachii', role: 'primary' },
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'pec_sternocostal', role: 'secondary' },
    { id: 'adductors', role: 'secondary' },
    { id: 'quadriceps_vastus_lateralis', role: 'secondary' },
    { id: 'rectus_abdominis_upper', role: 'secondary' },
  ];
  assert.deepEqual(M.deriveCoarseMuscleGroups(sel), ['chest', 'biceps', 'quadriceps', 'abs']);
  assert.deepEqual(M.deriveCoarseMuscleGroups([]), []);
});

test('selecting specific muscles merges required body areas without removing existing ones', () => {
  const quad = [{ id: 'quadriceps_rectus_femoris', role: 'primary' }];
  const abs = [{ id: 'rectus_abdominis_upper', role: 'secondary' }];
  assert.deepEqual(M.mergeRequiredBodyRegions([], quad), ['lower_body']);
  assert.deepEqual(M.mergeRequiredBodyRegions(['upper_body'], quad), ['upper_body', 'lower_body']);
  assert.deepEqual(M.mergeRequiredBodyRegions(['upper_body', 'lower_body'], abs), ['full_body']);
  assert.deepEqual(M.mergeRequiredBodyRegions(['full_body'], quad), ['full_body']);
  assert.deepEqual(M.mergeRequiredBodyRegions(['core'], []), ['core']);
  assert.deepEqual(M.requiredBodyRegionsForSelections(quad), ['lower_body']);
});

test('legacy coarse groups upgrade to representative fine selections', () => {
  assert.deepEqual(Object.keys(M.LEGACY_REGION_MAP).sort(), [...ALL_COARSE].sort());
  for (const [coarse, regionId] of Object.entries(M.LEGACY_REGION_MAP)) {
    assert.equal(M.muscleRegionMeta(regionId).coarseGroup, coarse, `${coarse} maps back to itself`);
    assert.equal(M.isMuscleRegionId(regionId), true);
  }
  const upgraded = M.resolveMuscleSelections(null, ['chest', 'shoulders', 'lower_back', 'glutes', 'nope']);
  assert.deepEqual(upgraded, [
    { id: 'pec_sternocostal', role: 'primary' },
    { id: 'deltoid_lateral', role: 'primary' },
    { id: 'erector_spinae', role: 'primary' },
    { id: 'gluteus_maximus', role: 'primary' },
  ]);
  assert.deepEqual(M.deriveCoarseMuscleGroups(upgraded), ['chest', 'shoulders', 'glutes', 'lower_back']);
  assert.deepEqual(M.deriveCoarseMuscleGroups(M.selectionsFromLegacyGroups(ALL_COARSE)), ALL_COARSE);
});

test('fine data always wins over legacy coarse groups; empty rows stay empty', () => {
  const fine = [{ id: 'biceps_brachii', role: 'secondary' }];
  assert.deepEqual(M.resolveMuscleSelections(fine, ['chest', 'back']), fine);
  assert.deepEqual(M.resolveMuscleSelections(undefined, []), []);
  assert.deepEqual(M.resolveMuscleSelections([], []), []);
  assert.deepEqual(M.resolveMuscleSelections([{ id: 'bogus', role: 'primary' }], ['chest']), [
    { id: 'pec_sternocostal', role: 'primary' },
  ]);
});

test('session classification resolves, restricts and derives coarse groups together', () => {
  const out = M.resolveSessionMuscleClassification(
    ['upper_body'],
    [{ id: 'pec_clavicular', role: 'primary' }, { id: 'biceps_brachii', role: 'secondary' }, { id: 'quadriceps_rectus_femoris', role: 'primary' }],
    [],
  );
  assert.deepEqual(out.muscleSelections, [
    { id: 'pec_clavicular', role: 'primary' },
    { id: 'biceps_brachii', role: 'secondary' },
  ]);
  assert.deepEqual(out.muscleGroups, ['chest', 'biceps']);
  const legacy = M.resolveSessionMuscleClassification(['lower_body'], undefined, ['hamstrings', 'calves']);
  // Canonical region order follows the catalog (calves regions precede hamstrings).
  assert.deepEqual(legacy.muscleSelections.map((s) => s.id), ['calves_gastrocnemius_medial', 'hamstrings_biceps_femoris']);
  assert.deepEqual(legacy.muscleGroups, ['hamstrings', 'calves']);
  assert.deepEqual(M.resolveSessionMuscleClassification([], undefined, ['chest']).muscleSelections, []);
});

test('schema-cache detection recognises only the missing muscle_selections column', () => {
  assert.equal(M.isMissingMuscleSelectionsColumn("Could not find the 'muscle_selections' column of 'training_sessions' in the schema cache"), true);
  assert.equal(M.isMissingMuscleSelectionsColumn({ message: 'column training_sessions.muscle_selections does not exist' }), true);
  assert.equal(M.isMissingMuscleSelectionsColumn({ message: 'permission denied for table training_sessions' }), false);
  assert.equal(M.isMissingMuscleSelectionsColumn({ message: 'duplicate key value violates unique constraint' }), false);
  assert.equal(M.isMissingMuscleSelectionsColumn(null), false);
});

/* ------------------------------- CSV --------------------------------- */

test('CSV carries stable muscle ids and roles without storing display names', () => {
  const csv = E.sessionsCsv([
    {
      id: 's1',
      date: '2026-12-25',
      type: 'Gym',
      durationMin: 60,
      rpe: 7,
      distanceM: null,
      bodyRegions: ['upper_body'],
      muscleGroups: ['chest', 'biceps'],
      muscleSelections: [
        { id: 'pec_clavicular', role: 'primary' },
        { id: 'biceps_brachii', role: 'secondary' },
      ],
      trainingFocus: 'hypertrophy',
      createdAt: '2026-12-25T10:00:00.000Z',
    },
    {
      id: 's2',
      date: '2026-12-24',
      type: 'Pool',
      workoutCategory: 'Threshold',
      durationMin: 75,
      rpe: 7,
      distanceM: 4000,
      createdAt: '2026-12-24T10:00:00.000Z',
    },
  ]);
  const [header, ...dataRows] = csv.split('\r\n');
  const columns = header.split(',');
  const index = columns.indexOf('muscle_selections');
  assert.ok(index >= 0, 'muscle_selections column exists');
  assert.equal(columns[index - 1], 'muscle_groups');
  const cells = dataRows.map((r) => r.split(','));
  const gymCells = cells.find((c) => c[1] === 'Gym');
  const poolCells = cells.find((c) => c[1] === 'Pool');
  assert.ok(gymCells && poolCells, 'both sessions exported');
  assert.equal(gymCells[index - 1], 'chest|biceps');
  assert.equal(gymCells[index], 'pec_clavicular:primary|biceps_brachii:secondary');
  assert.equal(poolCells[index], '');
});

test('CSV serialisation is language independent', () => {
  const sel = [{ id: 'forearms', role: 'primary' }];
  S.setLang('fa');
  try {
    assert.equal(M.muscleSelectionsCsv(sel), 'forearms:primary');
    assert.equal(M.muscleRegionMeta('forearms').commonName, 'ساعد');
  } finally {
    S.setLang('en');
  }
  assert.equal(M.muscleSelectionsCsv(sel), 'forearms:primary');
});

/* ------------------------------ anatomy ------------------------------- */

test('the SVG anatomy covers every region exactly once in every view it belongs to', () => {
  const allIds = M.MUSCLE_REGIONS.map((m) => m.id);
  const seen = new Set();
  for (const view of ['front', 'back']) {
    const shapes = A.ANATOMY_VIEWS[view].muscles;
    const shapeIds = shapes.map((s) => s.id);
    assert.equal(new Set(shapeIds).size, shapeIds.length, `${view} has no duplicate region`);
    assert.deepEqual(shapeIds.slice().sort(), M.musclesForView(view).map((m) => m.id).sort(), `${view} exact coverage`);
    for (const id of shapeIds) seen.add(id);
  }
  assert.deepEqual([...seen].sort(), [...allIds].sort());
  for (const meta of M.MUSCLE_REGIONS) {
    for (const view of meta.views) {
      assert.ok(A.ANATOMY_VIEWS[view].muscles.some((s) => s.id === meta.id), `${meta.id} in ${view}`);
    }
  }
});

test('every anatomy region is a non-empty original path with a valid marker and optional detail', () => {
  for (const view of ['front', 'back']) {
    const anatomy = A.ANATOMY_VIEWS[view];
    assert.ok(anatomy.centerSilhouette.length >= 3, `${view} body underlay`);
    assert.ok(anatomy.pairedSilhouette.length >= 2, `${view} paired arms/legs`);
    let curveCount = 0;
    for (const shape of anatomy.muscles) {
      assert.match(shape.d, /^M\s/, `${shape.id} starts with moveto`);
      assert.ok(shape.d.length > 30, `${shape.id} path has real geometry`);
      assert.doesNotMatch(shape.d, /NaN|undefined/, `${shape.id} path is clean`);
      curveCount += (shape.d.match(/[CcSsQq]/g) ?? []).length;
      if (shape.detail) assert.match(shape.detail, /^M\s/, `${shape.id} detail path`);
      assert.ok(shape.marker.x > 20 && shape.marker.x < 210, `${shape.id} left marker x`);
      assert.ok(shape.marker.y > 20 && shape.marker.y < 740, `${shape.id} marker y`);
    }
    assert.ok(curveCount > 40, `${view} uses detailed curved anatomy (${curveCount} curves)`);
  }
  for (const d of [...A.ANATOMY_VIEWS.front.pairedSilhouette, ...A.ANATOMY_VIEWS.back.pairedSilhouette]) {
    assert.match(d, /^M\s/);
    assert.ok(d.length > 50);
  }
  assert.ok(A.ANATOMY_VIEWBOX.split(' ').length === 4);
  assert.equal(A.ANATOMY_CENTER_X, 210);
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('Failed:', failures.join('; '));
  process.exit(1);
}
