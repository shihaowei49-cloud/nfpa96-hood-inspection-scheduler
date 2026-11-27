/*
MIT License

Copyright (c) 2026 shihaowei49-cloud contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/

export const EXHAUST_INSPECTION_MONTHS = Object.freeze({
  'solid-fuel': 1,
  'high-volume': 3,
  'moderate-volume': 6,
  'low-volume': 12,
});
export const SUPPRESSION_INSPECTION_MONTHS = 6;

const cookingAliases = new Map([
  ['solid fuel', 'solid-fuel'],
  ['high volume', 'high-volume'],
  ['24h', 'high-volume'],
  ['24 h', 'high-volume'],
  ['24 hour', 'high-volume'],
  ['24 hours', 'high-volume'],
  ['charbroiling', 'high-volume'],
  ['wok', 'high-volume'],
  ['moderate volume', 'moderate-volume'],
  ['low volume', 'low-volume'],
  ['church', 'low-volume'],
  ['churches', 'low-volume'],
  ['seasonal', 'low-volume'],
]);
const statusPriority = ['current', 'due-soon', 'missing', 'overdue'];
const dayMilliseconds = 86_400_000;

export function getExhaustInspectionMonths(cookingVolume) {
  const term = typeof cookingVolume === 'string'
    ? cookingVolume.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
    : '';
  const category = cookingAliases.get(term);
  if (!category) throw new RangeError('Choose a supported cooking volume or cooking method.');
  return EXHAUST_INSPECTION_MONTHS[category];
}

function dateMilliseconds(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      value.startsWith('0000') || value.length !== 10) {
    throw new RangeError(`${label} must be a valid YYYY-MM-DD date.`);
  }
  const millis = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${label} must be a valid YYYY-MM-DD date.`);
  }
  return millis;
}

function monthIndex(date) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

function shiftMonths(date, offset) {
  const target = monthIndex(date) + offset;
  if (target < 12 || target >= 120_000) {
    throw new RangeError('Resulting year must be between 0001 and 9999.');
  }
  const year = Math.floor(target / 12);
  const month = target % 12 + 1;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysByMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const day = Math.min(Number(date.slice(8)), daysByMonth[month - 1]);
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

export function addCalendarMonths(date, offset) {
  dateMilliseconds(date, 'date');
  if (!Number.isSafeInteger(offset)) throw new RangeError('Month offset must be a safe integer.');
  return shiftMonths(date, offset);
}

function inspectionWindow(asOf, dueSoonDays) {
  if (!Number.isSafeInteger(dueSoonDays) || dueSoonDays < 0) {
    throw new RangeError('dueSoonDays must be a nonnegative integer.');
  }
  return { asOf, asOfMillis: dateMilliseconds(asOf, 'asOf'), dueSoonDays };
}

function classify(dueDate, { asOfMillis, dueSoonDays }) {
  if (dueDate == null) return { status: 'missing', daysUntilDue: null };
  const daysUntilDue = (dateMilliseconds(dueDate, 'dueDate') - asOfMillis) / dayMilliseconds;
  let status = 'current';
  if (daysUntilDue < 0) status = 'overdue';
  else if (daysUntilDue <= dueSoonDays) status = 'due-soon';
  return { status, daysUntilDue };
}

export function classifyDueDate(dueDate, { asOf, dueSoonDays = 30 } = {}) {
  return classify(dueDate, inspectionWindow(asOf, dueSoonDays));
}

function locationText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a nonempty string.`);
  }
  return value.trim();
}

function inspectionTrack(kind, lastInspection, intervalMonths, window) {
  const completed = lastInspection ?? null;
  let dueDate = null;
  if (completed !== null) {
    dateMilliseconds(completed, `last ${kind} inspection`);
    if (completed > window.asOf) throw new RangeError(`Last ${kind} inspection cannot be after asOf.`);
    dueDate = shiftMonths(completed, intervalMonths);
  }
  return { kind, lastInspection: completed, intervalMonths, dueDate, ...classify(dueDate, window) };
}

function evaluateLocation(location, window) {
  if (!location || typeof location !== 'object' || Array.isArray(location)) {
    throw new TypeError('Each location must be an object.');
  }
  const id = locationText(location.id, 'Location id');
  const name = locationText(location.name ?? id, 'Location name');
  const route = locationText(location.route ?? 'Unassigned', 'Route');
  const tracks = [
    inspectionTrack('exhaust', location.lastExhaustInspection,
      getExhaustInspectionMonths(location.cookingVolume), window),
    inspectionTrack('suppression', location.lastSuppressionInspection,
      SUPPRESSION_INSPECTION_MONTHS, window),
  ];
  const status = statusPriority[Math.max(...tracks.map((track) => statusPriority.indexOf(track.status)))];
  return { id, name, route, status, tracks };
}

function evaluateLocations(locations, window) {
  if (!Array.isArray(locations)) throw new TypeError('locations must be an array.');
  const ids = new Set();
  return Array.from(locations, (location) => {
    const report = evaluateLocation(location, window);
    if (ids.has(report.id)) throw new RangeError('Location ids must be unique.');
    ids.add(report.id);
    return report;
  });
}

export function inspectLocation(location, { asOf, dueSoonDays = 30 } = {}) {
  return evaluateLocation(location, inspectionWindow(asOf, dueSoonDays));
}

export function summarizeReadiness(locations, { asOf, dueSoonDays = 30 } = {}) {
  const reports = evaluateLocations(locations, inspectionWindow(asOf, dueSoonDays));
  const trackCounts = { current: 0, 'due-soon': 0, overdue: 0, missing: 0 };
  let readyLocationCount = 0;
  for (const report of reports) {
    if (report.status === 'current' || report.status === 'due-soon') readyLocationCount++;
    for (const track of report.tracks) trackCounts[track.status]++;
  }
  return {
    asOf,
    locationCount: reports.length,
    readyLocationCount,
    ready: reports.length > 0 && readyLocationCount === reports.length,
    trackCounts,
    locations: reports,
  };
}

function compareText(left, right) {
  return left < right ? -1 : Number(left > right);
}

export function generateRouteSchedule(locations, { asOf, through, dueSoonDays = 30 } = {}) {
  const window = inspectionWindow(asOf, dueSoonDays);
  dateMilliseconds(through, 'through');
  if (through < asOf) throw new RangeError('through must be on or after asOf.');
  const endMonth = monthIndex(through);
  const visits = [];

  for (const { id, name, route, tracks } of evaluateLocations(locations, window)) {
    for (const { kind, intervalMonths, dueDate, status } of tracks) {
      const date = dueDate === null || dueDate < asOf ? asOf : dueDate;
      if (date > through) continue;
      visits.push({ date, route, locationId: id, name, kind, dueDate, status, projected: false });
      if (dueDate === null) continue;

      let prevDue = date;
      while (monthIndex(prevDue) + intervalMonths <= endMonth) {
        const next = shiftMonths(prevDue, intervalMonths);
        if (next > through) break;
        visits.push({
          date: next, route, locationId: id, name, kind, dueDate: next,
          status: classify(next, window).status, projected: true,
        });
        prevDue = next;
      }
    }
  }

  visits.sort((a, b) => compareText(a.date, b.date) || compareText(a.route, b.route) ||
    compareText(a.locationId, b.locationId) || compareText(a.kind, b.kind));
  const schedule = [];
  for (const { date, route, ...visit } of visits) {
    const previous = schedule.at(-1);
    if (previous?.date === date && previous.route === route) previous.visits.push(visit);
    else schedule.push({ date, route, visits: [visit] });
  }
  return schedule;
}
