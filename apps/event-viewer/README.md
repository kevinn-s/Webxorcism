# Event Viewer

A classic Windows 2000/XP Event Viewer (MMC) with an integrated **Incident Timeline** board, written as an
application package for the Win98 browser desktop. It is the Stage 2 tool for building the attack timeline from
the Security, System and Application logs (docs/game-plot.md Phase 2.1–2.2).

**Scope of this version:** the app UI, filtering and pinning mechanics only. It ships **3 placeholder events**
(one per channel) to verify sorting, filtering and pinning. The real Stage 2 story logs are deferred and wired
in later from the one shared story file (design.md "One story file"); this package already defines their shape.

## Using it

- Start > Programs > Event Viewer, or the desktop icon.
- From code: `window.win98.open('event-viewer', { channel: 'Security' })`; single instance.
- Game-progression hook: `window.win98.eventViewer.timeline` exposes `getState()`, `subscribe(fn)`,
  `pin(slotId, eventId)` and `unpin(slotId)` (null when no window is open).

### Interface

- **Left pane — log channels tree.** Application, Security and System, each with its entry count. One channel
  is selected at a time.
- **Top toolbar — filters.** An exact **Event ID** input, a **Type/Level** dropdown
  (`All` / `Information` / `Warning` / `Error` / `Audit Success` / `Audit Failure`), a live **search** across
  Source, User, Description and metadata (including Command Line), and **Clear Filters**.
- **Centre-top — event list (sortable).** Columns: `Type` (retro level icon), `Date & Time (+0700)`, `Source`,
  `Event ID`, `User`. Defaults to newest-first; click a header to sort (Date & Time and Event ID are the
  emphasis). A pinned event carries a 📌 marker.
- **Centre-bottom — detail view.** The full unwrapped description plus the classic fields (Date, Time, Type,
  User, Computer, Source, Category, Event ID) and, when present, structured metadata (Process Name, Parent
  Process, Command Line). Carries the **Pin to Timeline** action (choose a slot).
- **Right pane — Incident Timeline board (collapsible).** Six milestone slots by default. Pin an event to a
  slot (from the detail button, the Timeline menu, or by selecting an event and clicking an empty slot),
  unpin with its ×, or replace it by pinning a different event. A slot shows a ✓ when satisfied; the header
  shows `filled / total`. The board collapses to a rail. Pinning the same event into another slot moves it
  (an event fills at most one slot).

## Data schema (the contract real logs must honour)

`core/event-model.js` documents the `EventRecord` shape and exports `CHANNELS`, `LEVELS`, `LEVEL_META`,
`filterEvents`, `channelCounts` and `searchableText`. `core/timeline.js` is the pure pin model
(`pin` / `unpin` / `slotIsValid` / `timelineState`). `data/events.js` holds the placeholder `EVENTS`, the
`TIMELINE_SLOTS` (6 by default), and a `STORY` seam (timezone, breach window) to fold into the shared story
file. Per-slot validation predicates (`expectedEventIds`) are intentionally omitted until the story logs land;
until then any pinned event counts as valid, and `timelineState().complete` tracks "every slot filled".

## How it plugs into the desktop

Same contract as the upstream packages (`registerPaint(sys)` and friends): `index.js` exports
`registerEventViewer(sys)`, which calls `sys.registerApp` and adds a Start Menu and desktop entry through the
host seams. Window chrome, menu bar, status bar, dialogs and context menus are the host's. It is loaded at
`packages/event-viewer/index.js` inside the desktop (patch P-02a now loads this app too; see
`vendor/UPSTREAM.md`).

## Layout

```
index.js                     registerEventViewer(sys), Start Menu and desktop entry, stylesheet loading
styles.css                   every selector starts with .ev (nothing leaks into the desktop)
app/event-viewer-window.js   the MMC window: channels tree, filter toolbar, list + detail, pin wiring, menus
ui/event-table.js            sortable event list (retro type icons, pin markers, keyboard nav)
ui/event-detail.js           properties/detail view with structured metadata and Pin to Timeline
ui/timeline-board.js         collapsible Incident Timeline board; owns pins; exposes the completion hook
ui/icon.js                   launcher icon, channel icon, and the 5 retro level icons
core/event-model.js          EventRecord schema + channels/levels, filtering and counts (DOM-free)
core/timeline.js             pure pin model and timeline state/validation (DOM-free)
core/time.js, format.js      +0700 time formatting and small helpers
core/dom.js, lifecycle.js    tiny DOM helpers and a disposable Scope (self-contained)
data/events.js               3 placeholder events, the 6 timeline slots, and the STORY seam
```

## Tests

```
npm test                     core tests (tests/event-viewer/): filtering/counts/search, the pin model and
                             completion state, and the placeholder-data contract (schema, 6 slots)
npm run check:apps           syntax and import check of this package
npm run e2e:event-viewer     browser checks in the real desktop (build first: npm run build)
```
