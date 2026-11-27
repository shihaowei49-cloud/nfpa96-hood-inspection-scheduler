# NFPA 96 Hood Inspection Scheduler

A zero-dependency ES module for scheduling commercial kitchen exhaust inspections and UL 300 system service visits. It calculates calendar dates, flags missing or late records, and groups visits by day and route. [Interactive GitHub Pages demo](https://shihaowei49-cloud.github.io/nfpa96-hood-inspection-scheduler/)

## Use the module

Use Node.js 20 or later, or import the module in a modern browser. From this checkout, import `./src/index.js`.

```js
import { generateRouteSchedule, summarizeReadiness } from './src/index.js';

const kitchens = [{
  id: 'woodfire',
  name: 'Woodfire Kitchen',
  route: 'Downtown',
  cookingVolume: 'solid-fuel',
  lastExhaustInspection: '2024-01-31',
  lastSuppressionInspection: '2024-01-31',
}];
const options = { asOf: '2024-02-24', through: '2024-04-30', dueSoonDays: 14 };

const readiness = summarizeReadiness(kitchens, options);
console.log(readiness.locations[0].tracks.map((track) => [track.kind, track.dueDate, track.status]));
// [['exhaust', '2024-02-29', 'due-soon'], ['suppression', '2024-07-31', 'current']]

console.log(generateRouteSchedule(kitchens, options).map((group) => group.date));
// ['2024-02-29', '2024-03-31', '2024-04-30']
```

## Cadence and dates

| Exhaust inspection category | Calendar months |
| --- | ---: |
| Solid fuel | 1 |
| High-volume, 24-hour, charbroiling, or wok | 3 |
| Moderate-volume | 6 |
| Low-volume, churches, or seasonal | 12 |

The exhaust table models NFPA 96 Table 12.4's inspection intervals for grease buildup. Use inspection findings to determine cleaning needs. The suppression track uses the requested six-month professional inspection/service interval for a UL 300 system. Confirm adopted standards, local requirements, and service scope with the authority having jurisdiction before using the estimates operationally.

Dates are Gregorian `YYYY-MM-DD` strings in years 0001 through 9999. Month offsets preserve the day where it exists and clamp to the target month's last day otherwise. Every date calculation uses whole calendar days. Supply `asOf` explicitly to reproduce a schedule.

## API

- `getExhaustInspectionMonths(cookingVolume)` returns an interval in months. The function accepts the four names in `EXHAUST_INSPECTION_MONTHS` and the aliases in the cadence table. Case, hyphens, underscores, and spaces are normalized. `SUPPRESSION_INSPECTION_MONTHS` is 6.
- `addCalendarMonths(date, offset)` accepts a signed integer offset.
- `classifyDueDate(dueDate, { asOf, dueSoonDays = 30 })` returns `{ status, daysUntilDue }`. A negative day count is `overdue`. The inclusive range from zero through `dueSoonDays` is `due-soon`. Later dates are `current`. A blank record uses `null` and yields `missing`.
- `inspectLocation(location, { asOf, dueSoonDays })` returns the location and separate exhaust and suppression tracks. Use a unique, nonempty `id` string, `cookingVolume`, and the latest completed inspection dates. Missing inspection fields may be omitted or set to `null`. The name defaults to the ID and the route defaults to `Unassigned`.
- `summarizeReadiness(locations, { asOf, dueSoonDays })` returns location reports, track counts by status, `locationCount`, `readyLocationCount`, and `ready`. For calendar readiness, a location needs both records with no overdue track. Due-soon tracks still count as in date. The overall `ready` flag requires at least one location and readiness at all locations.
- `generateRouteSchedule(locations, { asOf, through, dueSoonDays })` returns sorted `{ date, route, visits }` groups through the inclusive end date. Each visit carries the kitchen, track, original due date, status as of the requested day, and a `projected` flag. Overdue and missing records are queued on `asOf`. Each projection advances from the previous scheduled visit, starting from `asOf` for overdue catch-ups. Missing records get one action to establish a baseline. Log completed visits before using them as inspection history.

## Development

Run `node --test` from this checkout. To preview the static demo, serve the `docs/` directory on localhost with an HTTP static server and open the server's URL in a browser. For GitHub Pages, select the repository branch and `/docs` as the source. The demo imports its adjacent byte-identical module and uses text nodes for kitchen names and routes.

[MIT license](./LICENSE)

## Related Full Workbenches

- [HoodCert](https://hoodcert.shihaoeth.site/?utm_source=github_oss&utm_medium=repo_pages&utm_campaign=quality_wave_8)
- [BEOPack](https://beopack.shihaoeth.site/?utm_source=github_oss&utm_medium=repo_pages&utm_campaign=quality_wave_8)
