# CENTAURY SENTINEL

Security event search and monitoring console, written as an application package for the Win98 browser desktop.

**Scope of this version:** the application shell and interface only. There is no log ingestion, search engine, correlation or detection. Every data surface shows an empty state until a service provides data. Nothing in the interface is made up.

## Using it

- Start > Programs > CENTAURY SENTINEL, or the desktop icon.
- From code: `window.win98.open('centaury-sentinel', { view: 'search' })`. Views: `overview`, `search`, `sources`, `alerts`, `history`, `timeline`.
- Single instance: opening it again focuses (and restores) the existing window.

## How it plugs into the desktop

It follows the same contract as the upstream packages (`registerPaint(sys)` and friends): `index.js` exports `registerCentaurySentinel(sys)`, which calls `sys.registerApp`. Window chrome, menus, status bar, message boxes and modal dialogs are all the host's (`sys.wm.create`, `sys.menuBar`, `sys.statusBar`, `sys.dialog`). Nothing from the desktop is reimplemented.

The package is loaded at `packages/centaury-sentinel/index.js` inside the desktop. Three small upstream hooks make that possible; they are listed in `vendor/UPSTREAM.md`.

## Data goes through five services

The interface never reads data directly. See `services/contracts.js` for the exact shapes.

| Service | Used by | Empty implementation returns |
|---|---|---|
| `events` (EventStore) | Overview metrics and charts, header event count | count `null`, no series |
| `search` (SearchService) | Search & Reporting, Search History | "engine not configured"; records what the user submitted, marked *Not executed* |
| `dataSources` (DataSourceService) | Data Sources, Add Data Source dialog | no sources, no connector types |
| `alerts` (AlertService) | Alerts, Overview, header | no alerts, counts `null` |
| `timeline` (TimelineService) | Incident Timeline | no incidents |

To connect real data later, replace services at runtime. Open windows refresh by themselves:

```js
window.win98.centaurySentinel.services.replace({ events: myEventStore, search: mySearchService });
```

`tools/lib/sentinel-fixtures.mjs` is a complete example (test-only) that the browser checks use to prove every view works with data.

## Layout

```
index.js                  registerCentaurySentinel(sys), Start Menu and desktop entry, stylesheet loading
styles.css                every selector starts with .sentinel (nothing leaks into the desktop)
app/sentinel-window.js    window shell: header, status indicators, navigation, menu bar, status bar, lifecycle
views/                    overview, search, datasources, alerts, history, timeline
ui/widgets/               data-grid, event-table, field-sidebar, event-inspector, search-editor, time-range-picker,
                          panel, tabs, metric, chart, state-block (empty / loading / error)
ui/dialogs.js             About, Shortcuts, Options, Custom Time Range, Add Data Source, confirmations
services/                 contracts.js (shapes + registry), null-services.js (empty implementations)
core/                     DOM-free logic: time ranges, timeline grouping, options, formatting, lifecycle scope
```

## Lifecycle

Every listener, subscription and timer is registered on a `Scope` (`core/lifecycle.js`). Closing the window disposes the root scope, which releases everything, including open dialogs and in-flight searches (their results are ignored). The browser checks open and close the app repeatedly and assert that listeners on long-lived targets, service subscribers, windows and DOM nodes return to the starting count.

## Tests

```
npm test                  property-based and unit tests (Vitest + fast-check)
npm run check:apps        syntax and import check of this package
npm run e2e:sentinel      browser checks in the real desktop (build first: npm run build)
npm run measure:sentinel  prints layout sizes at the default window size, with fixture data
```
