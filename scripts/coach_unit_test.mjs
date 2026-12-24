/* Unit tests for coach insight/alert/aggregate logic (compiled from src/lib). */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'node_modules', '.tmp', 'ngunit');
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
    '--jsx',
    'react-jsx',
    '--esModuleInterop',
    '--jsxImportSource',
    'react',
    'src/lib/coachInsights.ts',
    'src/lib/coachReports.ts',
    'src/lib/coachNav.ts',
    'src/lib/ownerNav.ts',
    'src/lib/nav.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const insights = require(`${OUT}/lib/coachInsights.js`);
const reports = require(`${OUT}/lib/coachReports.js`);
const scoring = require(`${OUT}/lib/scoring.js`);
const utils = require(`${OUT}/lib/utils.js`);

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

const addDays = utils.addDays;
const today = '2026-03-15';

function mkCheck(date, over = {}) {
  return {
    id: `c-${date}`,
    date,
    sleepTime: '22:30',
    wakeTime: '06:30',
    sleepDurationMin: 480,
    sleepQuality: 4,
    sleepDisturbance: 2,
    rhr: null,
    hrv: null,
    fatigue: 4,
    stress: 3,
    soreness: 3,
    mood: 8,
    motivation: 8,
    wellness: 8,
    notes: '',
    createdAt: `${date}T06:40:00Z`,
    updatedAt: `${date}T06:40:00Z`,
    ...over,
  };
}

/** n days of steady checks ending `endAgo` days before today. */
function series(n = 30, endAgo = 0, over = {}, perDay = () => ({})) {
  const out = [];
  const end = addDays(today, -endAgo);
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(end, -i);
    out.push(mkCheck(d, { ...over, ...perDay(d, i) }));
  }
  return out;
}

const profile = {
  fullName: 'Test',
  birthYear: 2010,
  stroke: 'Freestyle',
  level: 'Club',
  weeklyHours: 10,
  sleepNeedHours: 8,
  club: '',
};

console.log('\n1. Alert engine — baseline-relative rules');
const cfg = insights.DEFAULT_ALERT_CONFIG;

t('no alerts for a healthy, steady swimmer who checked in today', () => {
  const checks = series(30);
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const alerts = insights.computeAlerts({ athleteId: 'a1', athleteName: 'A', checks, report, today, config: cfg });
  assert.deepEqual(alerts, []);
});

t('readiness_drop fires when latest readiness is >= threshold below own baseline', () => {
  const checks = series(25, 1).concat([
    mkCheck(today, { sleepQuality: 1, sleepDisturbance: 5, fatigue: 10, stress: 10, soreness: 9, mood: 2, motivation: 2, wellness: 2 }),
  ]);
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const alerts = insights.computeAlerts({ athleteId: 'a1', athleteName: 'A', checks, report, today, config: cfg });
  const drop = alerts.find((a) => a.rule === 'readiness_drop');
  assert.ok(drop, 'expected readiness_drop alert');
  assert.equal(drop.detectedOn, today);
  assert.ok(drop.previousValue.includes('/100'));
  assert.ok(drop.latestValue.includes('/100'));
  assert.equal(drop.key, `readiness_drop:a1:${today}`);
});

t('readiness_drop is configurable (higher threshold → no alert)', () => {
  const checks = series(25, 1).concat([mkCheck(today, { sleepQuality: 2, fatigue: 8, stress: 7 })]);
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const loose = insights.computeAlerts({ athleteId: 'a1', athleteName: 'A', checks, report, today, config: { ...cfg, readinessDrop: 30 } });
  const strict = insights.computeAlerts({ athleteId: 'a1', athleteName: 'A', checks, report, today, config: cfg });
  assert.equal(loose.some((a) => a.rule === 'readiness_drop'), false);
  assert.equal(strict.some((a) => a.rule === 'readiness_drop'), true);
});

t('missing_checkin fires with day count and escalates after 2× threshold', () => {
  const checks = series(10, 1);
  const report = scoring.buildDailyReport(checks[checks.length - 1].date, checks, [], profile);
  const a1 = insights.computeAlerts({ athleteId: 'a', athleteName: 'A', checks, report, today, config: cfg });
  const m1 = a1.find((a) => a.rule === 'missing_checkin');
  assert.ok(m1);
  assert.equal(m1.severity, 'watch');
  assert.equal(m1.latestValue, '1 day');

  const checks3 = series(10, 3);
  const report3 = scoring.buildDailyReport(checks3[checks3.length - 1].date, checks3, [], profile);
  const a3 = insights.computeAlerts({ athleteId: 'a', athleteName: 'A', checks: checks3, report: report3, today, config: cfg });
  const m3 = a3.find((a) => a.rule === 'missing_checkin');
  assert.equal(m3.severity, 'attention');
  assert.equal(m3.latestValue, '3 days');
  assert.equal(m3.key, `missing_checkin:a:${today}`);
});

t('swimmer with zero check-ins gets a missing_checkin watch alert, not a fake score', () => {
  const alerts = insights.computeAlerts({ athleteId: 'z', athleteName: 'Z', checks: [], report: null, today, config: cfg });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].rule, 'missing_checkin');
  assert.equal(alerts[0].detectedOn, today);
});

t('sleep_quality_low fires when last 3 nights average ≥1 below prior baseline', () => {
  const low = () => ({ sleepQuality: 2 });
  const checks = series(20).concat([series(3, 0, {}, low)[0], series(3, 0, {}, low)[1], series(3, 0, {}, low)[2]]);
  // last three dates = today, yesterday, -2 (series(3,0) ends today)
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const alerts = insights.computeAlerts({ athleteId: 's', athleteName: 'S', checks, report, today, config: cfg });
  assert.ok(alerts.some((a) => a.rule === 'sleep_quality_low'));
});

t('sleep_quality_low fires on 2 of last 3 poor nights even without a baseline', () => {
  const checks = [
    mkCheck(addDays(today, -2), { sleepQuality: 2 }),
    mkCheck(addDays(today, -1), { sleepQuality: 3 }),
    mkCheck(today, { sleepQuality: 2 }),
  ];
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const alerts = insights.computeAlerts({ athleteId: 's', athleteName: 'S', checks, report, today, config: cfg });
  assert.ok(alerts.some((a) => a.rule === 'sleep_quality_low' && a.severity === 'attention'));
});

t('fatigue_rising fires for a rise vs baseline and for a single very high rating', () => {
  const rising = series(20).concat([
    mkCheck(addDays(today, -2), { fatigue: 7 }),
    mkCheck(addDays(today, -1), { fatigue: 7 }),
    mkCheck(today, { fatigue: 7 }),
  ]);
  const r1 = scoring.buildDailyReport(today, rising, [], profile);
  assert.ok(insights.computeAlerts({ athleteId: 'f', athleteName: 'F', checks: rising, report: r1, today, config: cfg }).some((a) => a.rule === 'fatigue_rising'));

  const spike = [mkCheck(addDays(today, -2)), mkCheck(addDays(today, -1)), mkCheck(today, { fatigue: 9 })];
  const r2 = scoring.buildDailyReport(today, spike, [], profile);
  const a2 = insights.computeAlerts({ athleteId: 'f', athleteName: 'F', checks: spike, report: r2, today, config: cfg }).find((a) => a.rule === 'fatigue_rising');
  assert.ok(a2);
  assert.equal(a2.severity, 'attention');
});

t('stress_rising fires when stress climbs vs the prior 28 days', () => {
  const checks = series(20).concat([
    mkCheck(addDays(today, -2), { stress: 7 }),
    mkCheck(addDays(today, -1), { stress: 7 }),
    mkCheck(today, { stress: 7 }),
  ]);
  const report = scoring.buildDailyReport(today, checks, [], profile);
  assert.ok(insights.computeAlerts({ athleteId: 's', athleteName: 'S', checks, report, today, config: cfg }).some((a) => a.rule === 'stress_rising'));
});

t('low_readiness fires under 45 and is "attention"', () => {
  const checks = series(5, 0, { sleepQuality: 1, sleepDisturbance: 5, fatigue: 10, stress: 10, soreness: 10, mood: 1, motivation: 1, wellness: 1 });
  const report = scoring.buildDailyReport(today, checks, [], profile);
  const a = insights.computeAlerts({ athleteId: 'l', athleteName: 'L', checks, report, today, config: cfg }).find((x) => x.rule === 'low_readiness');
  assert.ok(a);
  assert.equal(a.severity, 'attention');
});

t('normalizeAlertConfig clamps and fills defaults', () => {
  const c = insights.normalizeAlertConfig({ readinessDrop: 999, missingDays: 0, fatigueRise: 'abc' });
  assert.equal(c.readinessDrop, 30);
  assert.equal(c.missingDays, 1);
  assert.equal(c.fatigueRise, 1.5);
  assert.deepEqual(insights.normalizeAlertConfig(undefined), cfg);
});

console.log('\n2. Athlete summary & status colours');
t('summary marks gray (none) when there is no check-in today, even with old scores', () => {
  const checks = series(10, 2);
  const s = insights.buildAthleteSummary(
    { id: 'x', name: 'X Swimmer', connectionId: 'c', groupId: null, profile, checks, sessions: [] },
    today,
    cfg,
  );
  assert.equal(s.checkedInToday, false);
  assert.equal(s.health, 'none');
  assert.equal(s.daysSinceCheck, 2);
  assert.ok(s.readiness !== null, 'latest score still reported');
  assert.ok(s.alerts.some((a) => a.rule === 'missing_checkin'));
});

t('summary marks attention when checked in but readiness is in the low band', () => {
  const checks = series(5, 0, { sleepQuality: 1, sleepDisturbance: 5, fatigue: 10, stress: 10, soreness: 10, mood: 1, motivation: 1, wellness: 1 });
  const s = insights.buildAthleteSummary(
    { id: 'x', name: 'X', connectionId: 'c', groupId: null, profile, checks, sessions: [] },
    today,
    cfg,
  );
  assert.equal(s.checkedInToday, true);
  assert.equal(s.health, 'attention');
});

t('summary is green for a steady, well-recovered swimmer', () => {
  const checks = series(30);
  const s = insights.buildAthleteSummary(
    { id: 'x', name: 'X', connectionId: 'c', groupId: null, profile, checks, sessions: [] },
    today,
    cfg,
  );
  assert.equal(s.health, 'good');
  assert.ok(s.readiness >= 65, `expected a good-band score, got ${s.readiness}`);
  assert.ok(s.baselineMean !== null);
});

t('initials and age helpers', () => {
  assert.equal(insights.initials('Arian Bastam'), 'AB');
  assert.equal(insights.initials('Arian'), 'AR');
  assert.equal(insights.ageFromBirthYear(2010, '2026-03-15'), 16);
  assert.equal(insights.ageFromBirthYear(null, '2026-03-15'), null);
});

console.log('\n3. Series & gaps');
t('athleteDaySeries leaves missing days as null (no interpolation)', () => {
  const checks = [mkCheck(addDays(today, -3)), mkCheck(today)];
  const dates = [addDays(today, -3), addDays(today, -2), addDays(today, -1), today];
  const ser = insights.athleteDaySeries(checks, [], profile, dates);
  assert.equal(ser[0].hasCheck, true);
  assert.ok(ser[0].readiness !== null);
  assert.equal(ser[1].hasCheck, false);
  assert.equal(ser[2].readiness, null);
  assert.equal(ser[2].fatigue, null);
  assert.equal(ser[3].hasCheck, true);
});

t('athleteDaySeries preserves rhr null vs real value', () => {
  const checks = [mkCheck(addDays(today, -1), { rhr: 50, hrv: null }), mkCheck(today, { rhr: null, hrv: 70 })];
  const ser = insights.athleteDaySeries(checks, [], profile, [addDays(today, -1), today]);
  assert.equal(ser[0].rhr, 50);
  assert.equal(ser[0].hrv, null);
  assert.equal(ser[1].rhr, null);
  assert.equal(ser[1].hrv, 70);
});

console.log('\n4. Team aggregates');
t('teamStats excludes missing check-ins from the average (never counts them as 0)', () => {
  const todayChecks = series(30);
  const oldChecks = series(30, 2);
  const a = insights.buildAthleteSummary({ id: 'a', name: 'A', connectionId: 'ca', groupId: null, profile, checks: todayChecks, sessions: [] }, today, cfg);
  const b = insights.buildAthleteSummary({ id: 'b', name: 'B', connectionId: 'cb', groupId: null, profile, checks: oldChecks, sessions: [] }, today, cfg);
  const stats = insights.teamStats([a, b]);
  assert.equal(stats.total, 2);
  assert.equal(stats.checkedInToday, 1);
  assert.equal(stats.missingToday, 1);
  assert.equal(stats.readinessContributors, 1);
  assert.equal(stats.avgReadinessToday, a.readiness);
});

t('teamStats avg is null when nobody checked in today', () => {
  const oldChecks = series(10, 3);
  const a = insights.buildAthleteSummary({ id: 'a', name: 'A', connectionId: 'ca', groupId: null, profile, checks: oldChecks, sessions: [] }, today, cfg);
  const stats = insights.teamStats([a]);
  assert.equal(stats.avgReadinessToday, null);
  assert.equal(stats.readinessContributors, 0);
});

t('teamDailySeries reports contributor counts and completion per day', () => {
  const athleteA = { checks: series(5), sessions: [], profile };
  const athleteB = { checks: series(4, 2), sessions: [], profile };
  const dates = [addDays(today, -6), addDays(today, -5), addDays(today, -4), addDays(today, -3), addDays(today, -2), addDays(today, -1), today];
  const rows = insights.teamDailySeries([athleteA, athleteB], dates);
  assert.equal(rows.length, 7);
  assert.equal(rows[6].submitted, 1);
  assert.equal(rows[6].total, 2);
  assert.equal(rows[6].completion, 0.5);
  assert.equal(rows[6].readinessN, 1);
  assert.equal(rows[0].submitted, 0); // nobody submitted 6 days ago
  assert.equal(rows[0].avgReadiness, null);
  assert.equal(rows[0].completion, 0);
  assert.equal(rows[1].submitted, 1); // athlete B only, 5 days ago
  assert.equal(rows[1].completion, 0.5);
  assert.equal(rows[1].avgReadiness, 78.7);
});

t('weeklyRollup aggregates 7-day buckets with expected counts', () => {
  const athleteA = { checks: series(14), sessions: [], profile };
  const dates = [];
  for (let i = 13; i >= 0; i--) dates.push(addDays(today, -i));
  const daily = insights.teamDailySeries([athleteA], dates);
  const weeks = insights.weeklyRollup(daily, [addDays(today, -13), addDays(today, -6)]);
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].checkIns, 7);
  assert.equal(weeks[0].expected, 7);
  assert.equal(weeks[0].completion, 1);
  assert.ok(weeks[0].avgReadiness !== null);
});

t('groupSummary separates group members and reports contributors', () => {
  const a = insights.buildAthleteSummary({ id: 'a', name: 'A', connectionId: 'ca', groupId: 'g1', groupName: 'Elite', profile, checks: series(10), sessions: [] }, today, cfg);
  const b = insights.buildAthleteSummary({ id: 'b', name: 'B', connectionId: 'cb', groupId: null, groupName: 'No group', profile, checks: series(10), sessions: [] }, today, cfg);
  const g = insights.groupSummary([a, b], 'g1', 'Elite', today);
  assert.equal(g.swimmers, 1);
  assert.equal(g.checkedInToday, 1);
  assert.equal(g.readinessN, 1);
  assert.equal(g.attention, 0);
  assert.equal(g.avg7dReadiness !== null, true);
  const none = insights.groupSummary([a, b], null, 'No group', today);
  assert.equal(none.swimmers, 1);
});

console.log('\n5. CSV export');
t('CSV includes metadata header, keeps missing values blank (never 0)', () => {
  const checks = [mkCheck('2026-03-14', { rhr: null, hrv: null }), mkCheck('2026-03-15', { rhr: 52, hrv: 68 })];
  const csv = reports.buildSwimmerChecksCsv({
    swimmer: 'Test Swimmer',
    meta: { title: 'T', period: '2026-03-14 → 2026-03-15', coverage: '2 check-ins', generatedFor: 'coach' },
    checks,
    readinessByDate: { '2026-03-14': 78.2, '2026-03-15': null },
    metrics: ['readiness', 'sleepQuality', 'rhr', 'hrv'],
  });
  const lines = csv.split('\r\n');
  assert.ok(lines[0].startsWith('# '));
  assert.ok(lines.some((l) => l.includes('Period: 2026-03-14 → 2026-03-15')));
  assert.ok(lines.some((l) => l.includes('Coverage: 2 check-ins')));
  const header = lines.find((l) => l.startsWith('swimmer,date,'));
  assert.ok(header.includes('readiness_score_0_100'));
  const row1 = lines.find((l) => l.startsWith('Test Swimmer,2026-03-14'));
  const cells = row1.split(',');
  assert.equal(cells[5], ''); // rhr blank, not 0
  assert.equal(cells[6], ''); // hrv blank
  const row2 = lines.find((l) => l.startsWith('Test Swimmer,2026-03-15'));
  assert.equal(row2.split(',')[5], '52'); // rhr recorded on day 2
});

t('team CSV includes authorisation-safe columns and status labels', () => {
  const csv = reports.buildTeamCsv(
    { title: 'Team', period: 'today', coverage: '1 swimmer', generatedFor: 'coach' },
    [{ name: 'A', group: 'Elite', score: 81.4, baseline: 79, delta: 2.4, status: 'Normal range', lastCheck: '2026-03-15', daysSince: 0, checkedToday: true }],
  );
  assert.ok(csv.includes('swimmer,group,latest_readiness_0_100'));
  assert.ok(csv.includes('A,Elite,81.4,79,2.4,Normal range,2026-03-15,0,yes'));
});

console.log('\n6. Routes & nav helpers');
t('coach hash parsing', () => {
  const nav = require(`${OUT}/lib/coachNav.js`);
  assert.deepEqual(nav.parseCoachHash('#/coach/overview'), { page: 'overview' });
  assert.deepEqual(nav.parseCoachHash('#/coach/swimmers/abc-123'), { page: 'athlete', athleteId: 'abc-123' });
  assert.deepEqual(nav.parseCoachHash('#/coach/attention'), { page: 'attention' });
  assert.equal(nav.parseCoachHash('#/dashboard'), null);
  assert.equal(nav.parseCoachHash('#/coach'), null); // swimmer-side Coach connect page
  assert.equal(nav.parseCoachHash('#/coach?invite=ABCDE-FGHIJ'), null);
  assert.equal(nav.coachHash('athlete', 'id-1'), '/coach/swimmers/id-1');
});

t('owner routes are a separate, non-tab namespace', () => {
  const owner = require(`${OUT}/lib/ownerNav.js`);
  assert.deepEqual(owner.parseOwnerHash('#/owner/overview'), { page: 'overview' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/users'), { page: 'users' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/roles'), { page: 'roles' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/coaches'), { page: 'coaches' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/admins'), { page: 'admins' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/audit'), { page: 'audit' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/settings'), { page: 'settings' });
  assert.deepEqual(owner.parseOwnerHash('#/owner'), { page: 'overview' });
  assert.deepEqual(owner.parseOwnerHash('#/owner/unknown'), { page: 'overview' });
  assert.equal(owner.parseOwnerHash('#/dashboard'), null);
  assert.equal(owner.parseOwnerHash('#/coach/overview'), null);
  assert.equal(owner.hash === undefined ? owner.ownerHash('audit') : owner.ownerHash('audit'), '/owner/audit');
});

t('role-based swimmer navigation hides coach/admin entries from athletes', () => {
  const nav = require(`${OUT}/lib/nav.js`);
  const keys = (list) => list.map((n) => n.key);
  const athleteNav = nav.navFor(false);
  assert.ok(keys(athleteNav).includes('dashboard'));
  assert.ok(!keys(athleteNav).includes('coach'));
  assert.ok(!keys(athleteNav).includes('owner'));
  assert.ok(!keys(athleteNav).includes('admin'));
  assert.ok(!keys(nav.NAV).includes('connect')); // coach-connection page is not a public tab
  const adminNav = nav.navFor(true);
  assert.ok(keys(adminNav).includes('admin'));
  assert.ok(!keys(adminNav).includes('owner'));
  assert.equal(nav.routeFromHash('#/connect?invite=ABC'), 'connect');
  assert.equal(nav.routeFromHash('#/coach'), null);
  assert.equal(nav.routeFromHash('#/coach/overview'), null);
  assert.equal(nav.routeFromHash('#/admin'), 'admin');
  assert.equal(nav.routeFromHash('#/owner'), null);
  assert.equal(nav.routeFromHash('#/dashboard'), 'dashboard');
});

t('scoring engine untouched — boundary checks still hold', () => {
  const s = utils.sleepDurationMinutes('22:30', '06:30');
  assert.equal(s, 480);
  assert.equal(utils.sleepDurationMinutes('01:00', '08:00'), 420);
  const empty = scoring.buildDailyReport(today, [], [], profile);
  assert.equal(empty.readiness.value, null);
  assert.equal(empty.status, 'none');
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('FAILED:', failures);
  process.exit(1);
}
