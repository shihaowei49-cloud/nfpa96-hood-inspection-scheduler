import { generateRouteSchedule, summarizeReadiness } from './lib.js';

const form = document.querySelector('#schedule-form');
const locations = document.querySelector('#locations');
const template = document.querySelector('#location-template');
const addButton = document.querySelector('#add');
const asOfInput = document.querySelector('#as-of');
const throughInput = document.querySelector('#through');
const daysInput = document.querySelector('#days');
const summary = document.querySelector('#summary');
const counts = document.querySelector('#counts');
const routes = document.querySelector('#routes');
const deadlines = document.querySelector('#deadlines');
const error = document.querySelector('#form-error');
const statusLabels = {
  current: 'Current',
  'due-soon': 'Due soon',
  overdue: 'Overdue',
  missing: 'Missing record',
};
const trackLabels = { exhaust: 'Exhaust', suppression: 'Suppression' };
let nextId = 1;

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function addKitchen(values = {}, focus = true) {
  const kitchen = template.content.firstElementChild.cloneNode(true);
  kitchen.dataset.id = String(nextId++);
  for (const [key, value] of Object.entries(values)) {
    kitchen.querySelector(`[name="${key}"]`).value = value;
  }
  kitchen.querySelector('button').addEventListener('click', () => {
    kitchen.remove();
    addButton.focus();
    if (form.checkValidity()) calculate();
  });
  locations.append(kitchen);
  if (focus) kitchen.querySelector('input').focus();
}

function readLocations() {
  return Array.from(locations.children, (kitchen) => {
    const value = (key) => kitchen.querySelector(`[name="${key}"]`).value.trim();
    return {
      id: kitchen.dataset.id, name: value('name'), route: value('route') || undefined,
      cookingVolume: value('cookingVolume'),
      lastExhaustInspection: value('lastExhaustInspection') || null,
      lastSuppressionInspection: value('lastSuppressionInspection') || null,
    };
  });
}

function renderReadiness(report) {
  summary.textContent = `${report.readyLocationCount} of ${report.locationCount} kitchens have both inspections in date.`;
  counts.replaceChildren();
  for (const [status, count] of Object.entries(report.trackCounts)) {
    const pair = document.createElement('div');
    pair.append(element('dt', statusLabels[status]), element('dd', count));
    pair.className = status;
    counts.append(pair);
  }

  deadlines.replaceChildren();
  for (const kitchen of report.locations) {
    for (const track of kitchen.tracks) {
      const row = document.createElement('tr');
      const heading = element('th', kitchen.name);
      heading.scope = 'row';
      const status = element('td', statusLabels[track.status]);
      status.className = track.status;
      row.append(heading, element('td', trackLabels[track.kind]), element('td', track.lastInspection ?? 'Unknown'),
        element('td', track.dueDate ?? 'Unknown'), status);
      deadlines.append(row);
    }
  }
}

function renderRoutes(schedule) {
  routes.replaceChildren();
  if (schedule.length === 0) routes.append(element('p', 'No visits in this date range.'));
  for (const group of schedule) {
    const section = document.createElement('section');
    section.className = 'route';
    const date = element('time', group.date);
    date.dateTime = group.date;
    const title = document.createElement('h3');
    title.append(date, document.createTextNode(` / ${group.route}`));
    const list = document.createElement('ul');
    for (const visit of group.visits) {
      let detail = visit.projected ? 'Projected' : statusLabels[visit.status];
      if (visit.status === 'overdue') detail += ` (due ${visit.dueDate})`;
      if (!visit.projected && visit.status === 'current') detail = 'Scheduled deadline';
      list.append(element('li', `${visit.name} / ${trackLabels[visit.kind]} / ${detail}`));
    }
    section.append(title, list);
    routes.append(section);
  }
}

function calculate() {
  try {
    const data = readLocations();
    const config = { asOf: asOfInput.value, dueSoonDays: daysInput.valueAsNumber, through: throughInput.value };
    const report = summarizeReadiness(data, config);
    const schedule = generateRouteSchedule(data, config);
    renderReadiness(report);
    renderRoutes(schedule);
    error.hidden = true;
  } catch (problem) {
    summary.textContent = '';
    counts.replaceChildren();
    deadlines.replaceChildren();
    routes.replaceChildren();
    error.hidden = false;
    error.textContent = problem.message;
  }
}

asOfInput.value = '2026-11-27';
throughInput.value = '2027-03-31';
addKitchen({ name: 'Line Cook Kitchen', route: 'Downtown', cookingVolume: 'charbroiling',
  lastExhaustInspection: '2026-08-31', lastSuppressionInspection: '2026-05-23' }, false);
addKitchen({ name: 'Woodfire Kitchen', route: 'Downtown', cookingVolume: 'solid-fuel',
  lastExhaustInspection: '2026-10-31', lastSuppressionInspection: '2026-09-30' }, false);
addKitchen({ name: 'Parish Hall', route: 'West', cookingVolume: 'churches', lastExhaustInspection: '2026-05-31' }, false);
addButton.addEventListener('click', () => addKitchen());
form.addEventListener('submit', (event) => {
  event.preventDefault();
  calculate();
});
calculate();
