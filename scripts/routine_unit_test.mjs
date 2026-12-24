/* Unit tests for the Daily Routine model (compiled from src/lib). */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'ngroutine');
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
    'src/lib/routine.ts',
    'src/lib/utils.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const R = require(`${OUT}/routine.js`);
const U = require(`${OUT}/utils.js`);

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

t('first open creates exactly seven empty slots', () => {
  const list = R.defaultActivities();
  assert.equal(list.length, 7);
  assert.equal(R.DEFAULT_SLOT_COUNT, 7);
  assert.ok(list.every((a) => a.name === '' && a.time === null && a.status === 'pending'));
  assert.equal(new Set(list.map((a) => a.id)).size, 7);
});
t('no example activities or times are hardcoded', () => {
  const list = R.defaultActivities();
  assert.ok(list.every((a) => a.name === '' && a.time === null));
});
t('addSlot appends a real new slot (not a duplicate of an existing one)', () => {
  const list = R.defaultActivities();
  list[0] = { ...list[0], name: 'Wake Up', time: '06:00', status: 'done' };
  const next = R.addSlot(list);
  assert.equal(next.length, 8);
  const added = next[7];
  assert.notEqual(added.id, list[0].id);
  assert.equal(added.name, '');
  assert.equal(added.time, null);
  assert.equal(added.status, 'pending');
  assert.equal(next[0].name, 'Wake Up');
  // existing ids untouched
  for (let i = 0; i < 7; i++) assert.equal(next[i].id, list[i].id);
});
t('addSlot stops at the practical cap', () => {
  let list = R.defaultActivities();
  for (let i = 0; i < 100; i++) list = R.addSlot(list);
  assert.equal(list.length, R.MAX_SLOTS);
  assert.equal(list.length, 50);
});
t('deleteSlot removes only the chosen slot', () => {
  const list = R.defaultActivities();
  const target = list[2].id;
  const next = R.deleteSlot(list, target);
  assert.equal(next.length, 6);
  assert.ok(!next.some((a) => a.id === target));
});

t('progress: 5 of 7 completed = 71%', () => {
  let list = R.defaultActivities();
  for (let i = 0; i < 5; i++) list = R.setActivityName(list, list[i].id, `Activity ${i + 1}`);
  for (let i = 0; i < 5; i++) list = R.toggleStatus(list, list[i].id, 'done');
  const p = R.routineProgress(list);
  assert.equal(p.total, 7);
  assert.equal(p.completed, 5);
  assert.equal(p.remaining, 2);
  assert.equal(p.percent, 71);
});
t('empty slots never count as completed', () => {
  let list = R.defaultActivities(); // 7 empty
  list = R.setActivityName(list, list[0].id, 'Swimming Training');
  list = R.setActivityName(list, list[1].id, 'Lunch');
  list = R.toggleStatus(list, list[0].id, 'done');
  list = R.toggleStatus(list, list[1].id, 'missed');
  list = R.toggleStatus(list, list[2].id, 'done'); // unnamed slot checked — must NOT count
  const p = R.routineProgress(list);
  assert.equal(p.total, 7);
  assert.equal(p.completed, 1); // only the named one
  assert.equal(p.missed, 1);
  assert.equal(p.pending, 5); // 7 − 1 completed − 1 missed
  assert.equal(p.percent, 14);
  assert.equal(p.unnamed, 5);
});
t('progress updates immediately with every status change (done → missed → pending)', () => {
  let list = R.defaultActivities();
  list = R.setActivityName(list, list[0].id, 'Gym');
  list = R.toggleStatus(list, list[0].id, 'done');
  assert.equal(R.routineProgress(list).percent, 14);
  list = R.toggleStatus(list, list[0].id, 'missed');
  assert.equal(R.routineProgress(list).completed, 0);
  assert.equal(R.routineProgress(list).missed, 1);
  assert.equal(R.routineProgress(list).percent, 0);
  list = R.toggleStatus(list, list[0].id, 'missed'); // clicking X again clears
  assert.equal(R.routineProgress(list).pending, 7);
  assert.equal(list[0].status, 'pending');
});
t('toggleStatus: clicking an active control resets to pending', () => {
  let list = R.defaultActivities();
  const id = list[0].id;
  list = R.toggleStatus(list, id, 'done');
  assert.equal(list[0].status, 'done');
  list = R.toggleStatus(list, id, 'done');
  assert.equal(list[0].status, 'pending');
  list = R.toggleStatus(list, id, 'missed');
  assert.equal(list[0].status, 'missed');
  list = R.setActivityStatus(list, id, 'pending');
  assert.equal(list[0].status, 'pending');
});
t('no activities → 0% (no NaN)', () => {
  const p = R.routineProgress([]);
  assert.equal(p.percent, 0);
  assert.equal(p.total, 0);
});

t('names: edit, rename, clear; whitespace trimmed, content preserved', () => {
  let list = R.defaultActivities();
  const id = list[0].id;
  list = R.setActivityName(list, id, '  Morning   Preparation  ');
  assert.equal(list[0].name, 'Morning Preparation');
  list = R.setActivityName(list, id, 'Breakfast');
  assert.equal(list[0].name, 'Breakfast');
  list = R.setActivityName(list, id, '   ');
  assert.equal(list[0].name, '');
  assert.equal(list[0].status, 'pending');
});
t('time editing is independent per activity', () => {
  let list = R.defaultActivities();
  list = R.setActivityTime(list, list[0].id, '06:00');
  list = R.setActivityTime(list, list[1].id, '06:30');
  assert.equal(list[0].time, '06:00');
  assert.equal(list[1].time, '06:30');
  assert.equal(list[2].time, null);
  list = R.setActivityTime(list, list[0].id, 'not-a-time');
  assert.equal(list[0].time, null);
  list = R.setActivityTime(list, list[0].id, '18:45');
  assert.equal(list[0].time, '18:45');
});

t('time format: 12-hour and 24-hour labels', () => {
  assert.equal(R.to24(6, 0, 'AM'), '06:00');
  assert.equal(R.to24(6, 30, 'AM'), '06:30');
  assert.equal(R.to24(12, 0, 'AM'), '00:00');
  assert.equal(R.to24(12, 0, 'PM'), '12:00');
  assert.equal(R.to24(2, 0, 'PM'), '14:00');
  assert.equal(R.formatTime('06:00', '12h'), '6:00 AM');
  assert.equal(R.formatTime('06:30', '12h'), '6:30 AM');
  assert.equal(R.formatTime('14:00', '12h'), '2:00 PM');
  assert.equal(R.formatTime('00:15', '12h'), '12:15 AM');
  assert.equal(R.formatTime('12:00', '12h'), '12:00 PM');
  assert.equal(R.formatTime('18:45', '24h'), '18:45');
  assert.equal(R.formatTime('06:00', '24h'), '06:00');
  assert.equal(R.formatTime(null, '12h'), '');
  const p = R.parseTime('18:45');
  assert.deepEqual(p, { hour12: 6, minute: 45, period: 'PM' });
  assert.equal(R.parseTime('25:00'), null);
  assert.equal(R.isValidTime('23:59'), true);
  assert.equal(R.isValidTime('24:00'), false);
});
t('minute options cover 5-minute steps and preserve an odd existing minute', () => {
  const normal = R.minuteOptions(0);
  assert.equal(normal.length, 12);
  assert.ok(normal.includes(0) && normal.includes(55));
  const odd = R.minuteOptions(7);
  assert.ok(odd.includes(7));
  assert.equal(odd.length, 13);
});
t('timeOrder sorts by 24h time', () => {
  assert.ok(R.timeOrder('06:00') < R.timeOrder('18:00'));
  assert.equal(R.timeOrder(null), -1);
});

t('saving a template: named activities only, fresh IDs, completion reset', () => {
  let list = R.defaultActivities();
  list = R.setActivityName(list, list[0].id, 'Wake Up');
  list = R.setActivityTime(list, list[0].id, '06:00');
  list = R.toggleStatus(list, list[0].id, 'done');
  list = R.setActivityName(list, list[1].id, 'Swimming Training');
  list = R.setActivityTime(list, list[1].id, '08:00');
  list = R.toggleStatus(list, list[1].id, 'missed');
  const tpl = R.templateActivitiesFrom(list);
  assert.equal(tpl.length, 2); // unnamed slots dropped
  assert.deepEqual(tpl.map((a) => a.name), ['Wake Up', 'Swimming Training']);
  assert.deepEqual(tpl.map((a) => a.time), ['06:00', '08:00']);
  assert.ok(tpl.every((a) => a.status === 'pending'));
  assert.ok(tpl.every((a) => a.id !== list[0].id && a.id !== list[1].id));
});
t('applying a template produces an independent copy (no shared IDs, pending status)', () => {
  let list = R.defaultActivities();
  list = R.setActivityName(list, list[0].id, 'Breakfast');
  list = R.setActivityTime(list, list[0].id, '06:30');
  list = R.toggleStatus(list, list[0].id, 'done');
  const applied = R.applyTemplateActivities(list);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].name, 'Breakfast');
  assert.equal(applied[0].time, '06:30');
  assert.equal(applied[0].status, 'pending');
  assert.notEqual(applied[0].id, list[0].id);
  // empty template falls back to seven blank slots
  assert.equal(R.applyTemplateActivities([]).length, 7);
  assert.equal(R.applyTemplateActivities(R.defaultActivities()).length, 7);
});
t('sanitizeActivities repairs loaded data and falls back to seven slots', () => {
  assert.equal(R.sanitizeActivities(null).length, 7);
  assert.equal(R.sanitizeActivities([]).length, 7);
  const rows = R.sanitizeActivities([
    { id: 'a', name: '  Wake Up ', time: '06:00', status: 'done' },
    { name: 'No id', time: 'bad', status: 'weird' },
    'garbage',
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Wake Up');
  assert.equal(rows[0].status, 'done');
  assert.ok(rows[1].id);
  assert.equal(rows[1].time, null);
  assert.equal(rows[1].status, 'pending');
  const many = R.sanitizeActivities(Array.from({ length: 80 }, (_, i) => ({ name: `A${i}` })));
  assert.equal(many.length, R.MAX_SLOTS);
});

t('check-in edit window: editable before 10 minutes, locked after', () => {
  const created = '2026-12-19T10:00:00.000Z';
  const t0 = Date.parse(created);
  const check = { createdAt: created };
  assert.equal(U.CHECK_EDIT_WINDOW_MIN, 10);
  assert.equal(U.isCheckLocked(check, t0 + 5 * 60000), false);
  assert.equal(U.isCheckLocked(check, t0 + 10 * 60000), false); // exactly at 10:00 still editable
  assert.equal(U.isCheckLocked(check, t0 + 10 * 60000 + 1), true);
  assert.equal(U.isCheckLocked(check, t0 + 11 * 60000), true);
  assert.equal(U.isCheckLocked({ createdAt: null }, t0), false);
  assert.equal(U.checkEditMinutesLeft(check, t0 + 60000), 9);
  assert.equal(U.checkEditMinutesLeft(check, t0 + 11 * 60000), 0);
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
