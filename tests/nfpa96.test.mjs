import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addCalendarMonths, classifyDueDate, generateRouteSchedule, getExhaustInspectionMonths,
  inspectLocation, summarizeReadiness,
} from '../src/index.js';

const location = {
  id: 'north', name: 'North kitchen', route: 'City',
  cookingVolume: 'wok', lastExhaustInspection: '2024-01-31', lastSuppressionInspection: '2023-10-31',
};

test('cooking categories and aliases map to 1, 3, 6, and 12 calendar months', () => {
  for (const [months, terms] of [
    [1, ['solid-fuel', ' Solid Fuel ']],
    [3, ['high-volume', '24h', '24-hour', 'charbroiling', 'wok']],
    [6, ['moderate_volume']],
    [12, ['low-volume', 'churches', 'church', 'seasonal']],
  ]) {
    for (const term of terms) assert.equal(getExhaustInspectionMonths(term), months);
  }
  assert.throws(() => getExhaustInspectionMonths('unknown'), RangeError);
});

test('Gregorian month arithmetic handles century rules, clamping and year boundaries', () => {
  for (const [date, months, due] of [
    ['2024-01-31', 1, '2024-02-29'],
    ['2025-01-31', 1, '2025-02-28'],
    ['2024-02-29', 12, '2025-02-28'],
    ['1900-01-31', 1, '1900-02-28'],
    ['2000-01-31', 1, '2000-02-29'],
    ['2024-08-31', 6, '2025-02-28'],
    ['2025-03-31', -1, '2025-02-28'],
    ['0001-01-01', 0, '0001-01-01'],
  ]) assert.equal(addCalendarMonths(date, months), due);
  for (const invalid of ['2023-02-29', '2024-04-31', '2024-13-01', '2024-01-01T13:00Z', '0000-01-01']) {
    assert.throws(() => addCalendarMonths(invalid, 1), RangeError);
  }
  assert.throws(() => addCalendarMonths('9999-12-01', 1), RangeError);
  assert.throws(() => addCalendarMonths('0001-01-01', -1), RangeError);
  assert.throws(() => addCalendarMonths('2024-01-31', 1.5), RangeError);
});

test('due today and the exact warning-window edge are included', () => {
  const policy = { asOf: '2024-03-10', dueSoonDays: 2 };
  for (const [due, status, daysUntilDue] of [
    ['2024-03-09', 'overdue', -1],
    ['2024-03-10', 'due-soon', 0],
    ['2024-03-12', 'due-soon', 2],
    ['2024-03-13', 'current', 3],
    [null, 'missing', null],
  ]) assert.deepEqual(classifyDueDate(due, policy), { status, daysUntilDue });
  assert.equal(classifyDueDate('2024-03-11', { ...policy, dueSoonDays: 0 }).status, 'current');
  assert.throws(() => classifyDueDate(null, { ...policy, dueSoonDays: -1 }), RangeError);
});

test('suppression cadence stays six months across every cooking class', () => {
  for (const cookingVolume of ['solid fuel', 'wok', 'moderate volume', 'seasonal']) {
    const { tracks } = inspectLocation({ ...location, cookingVolume }, { asOf: '2024-02-15' });
    assert.deepEqual(tracks.map((track) => track.kind), ['exhaust', 'suppression']);
    assert.equal(tracks[0].intervalMonths, getExhaustInspectionMonths(cookingVolume));
    assert.equal(tracks[1].intervalMonths, 6);
    assert.equal(tracks[1].dueDate, '2024-04-30');
    assert.equal(tracks[1].status, 'current');
  }
  assert.throws(() => inspectLocation(location, { asOf: '2024-01-30' }), /after asOf/);
});

test('readiness counts tracks and locations with current, missing and overdue records', () => {
  const asOf = '2024-05-01';
  const ready = { ...location, id: 'ready', lastExhaustInspection: asOf, lastSuppressionInspection: asOf };
  const dueSoon = { ...ready, id: 'soon', lastExhaustInspection: '2024-02-10' };
  const missing = { id: 'missing', cookingVolume: 'church' };
  const report = summarizeReadiness([location, ready, missing, dueSoon], { asOf });
  assert.equal(report.ready, false);
  assert.equal(report.readyLocationCount, 2);
  assert.deepEqual(report.trackCounts, { current: 3, 'due-soon': 1, overdue: 2, missing: 2 });
  assert.deepEqual(report.locations.map((item) => item.status), ['overdue', 'current', 'missing', 'due-soon']);
  assert.equal(summarizeReadiness([ready, dueSoon], { asOf }).ready, true);
  assert.equal(summarizeReadiness([], { asOf }).ready, false);
  assert.throws(() => summarizeReadiness([ready, { ...ready, id: ' ready ' }], { asOf }), /unique/);
});

test('route groups sort by date and route, bundle tasks and keep original overdue deadlines', () => {
  const asOf = '2024-05-01';
  const plan = generateRouteSchedule([
    { id: 'new', name: 'New kitchen', route: 'West', cookingVolume: 'seasonal', lastSuppressionInspection: '2024-03-01' },
    location,
    { ...location, id: 'east', route: 'City', lastExhaustInspection: '2024-04-01', lastSuppressionInspection: '2023-11-01' },
  ], { asOf, through: '2024-08-01' });

  assert.deepEqual(plan.map(({ date, route }) => [date, route]), [
    ['2024-05-01', 'City'], ['2024-05-01', 'West'], ['2024-07-01', 'City'], ['2024-08-01', 'City'],
  ]);
  assert.deepEqual(plan[0].visits.map(({ locationId, kind, dueDate, status }) => [locationId, kind, dueDate, status]), [
    ['east', 'suppression', '2024-05-01', 'due-soon'],
    ['north', 'exhaust', '2024-04-30', 'overdue'],
    ['north', 'suppression', '2024-04-30', 'overdue'],
  ]);
  assert.equal(plan[1].visits[0].dueDate, null);
  assert.equal(plan[1].visits[0].status, 'missing');
  assert.equal(plan[2].visits[0].projected, false);
  assert.equal(plan[3].visits[0].projected, true);
});

test('monthly projections from January 31 retain the February 29 deadline day', () => {
  const solidFuel = { ...location, cookingVolume: 'solid-fuel', lastSuppressionInspection: '2024-01-31' };
  const config = { asOf: '2024-02-01', through: '2024-04-30' };
  assert.deepEqual(generateRouteSchedule([solidFuel], config).map(({ date }) => date),
    ['2024-02-29', '2024-03-29', '2024-04-29']);
  assert.deepEqual(generateRouteSchedule([solidFuel], { ...config, through: '2024-02-28' }), []);
  assert.throws(() => generateRouteSchedule([solidFuel], { ...config, through: '2024-01-01' }), /through/);
});

test('latest supported December can appear in a bounded route schedule', () => {
  const late = {
    ...location, cookingVolume: 'solid-fuel',
    lastExhaustInspection: '9999-11-30', lastSuppressionInspection: '9999-06-30',
  };
  const schedule = generateRouteSchedule([late], { asOf: '9999-11-30', through: '9999-12-31' });
  assert.equal(schedule.length, 1);
  assert.equal(schedule[0].date, '9999-12-30');
  assert.equal(schedule[0].visits.length, 2);
});
