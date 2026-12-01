# Log Viewer

Reads a single Apache `access.log` and nothing else, with a Timeline-Explorer-style filter toolbar, written as
an application package for the Win98 browser desktop. Inspired by Apache Logs Viewer.

Its purpose is the Stage 1 Phase B investigation in `docs/game-plot.md` (steps 4 to 8): find the attacker hiding
in scanner noise, spot the status-200 and byte-size anomalies, search for `php://filter`, `hello.php`, `cmd=`
and `wp-login.php`, and flag the suspicious `cmd=` requests.

## Using it

- Start > Programs > Log Viewer, or the desktop icon.
- From code: `window.win98.open('log-viewer', { query: 'cmd=', flaggedOnly: false })`.
- Single instance: opening it again focuses the existing window.

### Interface

- **Top filter toolbar.** A live search across URL/Path, IP and User-Agent; a Status dropdown (`All`, each code
  present, and `Flagged only`); an IP dropdown listing unique IPs sorted by request count with totals
  (`10.10.87.141 (392 reqs)`); a **Clear Filters** button; and a row counter (`Showing 24 of 1,144 entries`).
- **Main table.** Columns: Flag, Timestamp (+0700), IP Address, Method, URL / Path, Status, Size (Bytes).
  Status is colour coded (2xx green, 3xx amber, 4xx/5xx red). Click a header to sort ascending, again for
  descending, a third time to clear; Timestamp and Size sort so the ~3.4 KB LFI response is easy to find.
- **Flagging.** Each row has a toggle flag. The flag button, the Space/Enter key on a focused row, the right-
  click menu ("Flag as Suspicious"), and the Flag menu all toggle it. Flagged rows are highlighted and counted,
  and **File > Export Flagged...** writes them out.
- **Detail pane (read-only).** Clicking a row shows the full raw log line, the complete unwrapped URL/Path (so
  long `php://filter/...` strings are not cut off), and the User-Agent.

## How it plugs into the desktop

It follows the same contract as the upstream packages (`registerPaint(sys)` and friends): `index.js` exports
`registerLogViewer(sys)`, which calls `sys.registerApp` and adds a Start Menu and desktop entry through the host
seams. Window chrome, menu bar, status bar and context menus are all the host's. It is loaded at
`packages/log-viewer/index.js` inside the desktop; the three upstream hooks in `vendor/UPSTREAM.md` make that
possible (P-02a now loads this app too).

## Layout

```
index.js                   registerLogViewer(sys), Start Menu and desktop entry, stylesheet loading
styles.css                 every selector starts with .logv (nothing leaks into the desktop)
app/log-viewer-window.js   window shell: toolbar, filtering, flagging, detail pane, menu bar, status bar
ui/log-table.js            the sortable table: flag column, status badges, selection, keyboard, context menu
ui/icon.js                 the application icon (document under a magnifying glass)
core/parse.js              Apache "combined" log parser, IP counts, status codes (DOM-free, unit-tested)
core/format.js             byte and count formatting, status bands
core/dom.js, lifecycle.js  tiny DOM helpers and a disposable Scope (self-contained)
data/access-log.js         the fixture access.log, built deterministically from the Phase B story beats
```

## Data

`data/access-log.js` builds one day of traffic (21 Nov 2003, all `+0700`) from a seeded PRNG, so it is identical
on every load. It exports `RAW_LOG` (the file text the app parses) and `ENTRIES` (the same, pre-parsed) plus
`STORY` constants that the other Stage 1 fixtures (`syslog`, `auth.log`, the database rows, file timestamps)
should share once the shared story file exists. The app itself only ever consumes `RAW_LOG`, through
`core/parse.js`, so it genuinely "reads access.log".

## Tests

```
npm test                   property and beat tests (tests/log-viewer/): the parser round-trips, and the fixture
                           supports each Phase B beat (busiest-IP noise, the 3,412-byte wp-config read, the
                           quiet gap, the cmd= series, the rogue POST /wp-login.php with no user-new.php)
npm run check:apps         syntax and import check of this package
npm run e2e:log-viewer     browser checks in the real desktop (build first: npm run build)
```
