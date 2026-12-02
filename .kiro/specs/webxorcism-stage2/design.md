# Design Document: webxorcism-stage2

Companion files: `requirements.md`, `content.md` (structure reference: objectives, completion conditions, story facts, bark triggers; no player-facing text), `src/game/stage2/text/en.json` (all the words), `tasks.md`.

## Decision record

Approved by the user. These are fixed; change them only by asking.

| # | Decision | Status |
|---|---|---|
| 1 | Stage 2 is built first, from a checkpoint already in Safe Mode. | Approved |
| 2 | One spec, `webxorcism-stage2`. The objective engine and bark engine are its first part. | Approved |
| 3 | 4:3 mode: option b. One layout function that 4:3 mode reuses later. 4:3 mode is not in this spec's definition of done. Core Req 22 and 22.7 are listed as deferred. | Approved |
| 4 | Monitor mode: narration, banner, tracker, hint action and barks are drawn in the scene outside SCREEN_RECT and never cover the desktop DOM. Only the haunting effects draw inside the screen rect. | Approved |
| 5 | 4:3 mode: overlays may cover the desktop DOM. Same layout function, with a 4:3 branch that is not yet tested. | Approved |
| 6 | Narrow viewports: the layout adapts to the space outside the monitor and uses a compact form when it is too small. Core Req 2.4 minimum (440x320) applies. | Approved |
| 8 | Overlay font is Crimson Pro (SIL OFL 1.1). The desktop keeps its bitmap font. | Approved |
| 9 | Font files are self-hosted: `.woff2` under `assets/`, licence text in the notices file, loaded by `@font-face`. No Google Fonts at run time. | Approved |
| 10 | CSP gets `font-src 'self'`. Verify in the browser console before the first commit that changes fonts. | Approved. The directive is added to the core design. |
| 11 | Nokia 3310 SMS briefing is Stage 1 only. It is out of scope here and is not built. | Approved |
| 12 | Banner: shows the objective title only. No "New Objective!" label, no badge. The visual skin comes from the author's own design; this spec builds a skin slot filled with plain text. | Approved |
| 13 | Tracker: a header line with the objective name, then one row per item, each with a checkbox that fills when the predicate is true. No numeric progress anywhere. | Approved |
| 14 | Banner dismissal: auto-dismiss after about 4 s (`BANNER_MS = 4000`). | Approved |
| 15 | Tracker header: text only, no icon. | Approved |
| 16 | Macro documents: both `Q4_Financial_Report.doc` and `Invoice Batch Approval.doc` carry a post-cutoff macro. Both are salvage traps in `story.salvage.required`; `er-10` is a set item over both. The plot is updated to name both. | Approved |
| 17 | Timeline ownership: `s2-timeline` owns all 6 slots, Execution included. `s2-origin` covers the stager and payload files and requires reading the `.bat` in the Text tab and confirming the `MZ` bytes of the `.exe` in the Hex tab. | Approved |
| 18 | The spec is approved. | Approved |
| 19 | Malware names, paths and install times as drafted in `content.md` "Story facts", with the payload a separate file: tasks `NetInterfaceCheck`, `DiskCacheCleanup`, `WinTimeSyncCheck`; services `ApacheHelperSvc`, `NetIfMonSvc`; Run `NetCheck`; IFEO `taskmgr.exe` Debugger; Boot Execute `autocheck apache_helper`; stager `upd_check.bat`; payload `msupd32.exe` (drops `wdog.exe` and `apache_helper.exe`); chain `httpd.exe` to shell to `upd_check.bat` to `msupd32.exe`. Every install time is inside 21 Nov 02:10 to 03:10. | Approved |
| 20 | Phase 3 order: copy the `.bat` and `msupd32.exe` to Triage and defang, delete the live originals, then delete `wdog.exe` and `apache_helper.exe` after `attrib -r -s -h`. Both services get a 7045 inside the window, and Persistence accepts either. | Approved |
| 21 | Housekeeping: one commit per increment. The stale `dummy-non-existing-folder/` is deleted in its own commit. | Approved |
| 22 | Player-facing text lives in string tables, one file per language under `src/game/stage2/text/` (`en.json` first). Code refers to text by key only; `objectives.ts` and `barks.ts` keep structure. Placeholders such as `{task}` and `{path}` follow the story data. One source of truth: `content.md` keeps structure only, and a generated copy is available with `npm run text:export`. | Approved |
| 23 | Hint tier 3 gives the exact answer, on request only. The drafted tier 3 lines (`item.<id>.hint.3` in `en.json`) are final once the author has read them. | Approved. Lines await the author's read (task 5.5) |
| 24 | Hint tiers: tier 1 names the app or area to use (Terminal, Forensic Viewer, Event Viewer, ...) and never a command name; command names start in tier 2; tiers 1 and 2 contain no command syntax (flags, operators, command lines); tier 3 may. The tests enforce each part with a message naming the key. | Approved |
| 25 | The banned bark words are `correct`, `wrong` and `incorrect`. `right` is allowed. | Approved |
| 26 | Gameplay rules from increment 4: repairing the disk before the salvage erases the surviving Shadow Copy; the first power-on ignores F8; the dropper and the payload cannot be deleted until a defanged copy exists; Account Creation also accepts the two `net.exe` process records; the other drafted behaviours in the increment 4 report. | Approved |
| 27 | The stand-in discovery ids in `src/game/stage2/discoveries.ts` (database, credential, netstat and web ids) are placeholders for slices that do not exist yet. They are replaced when those slices exist: see tasks 11c and 11d. | Approved |
| 28 | Increment 8 (boot state machine) is deferred and moved to its own spec, `webxorcism-boot`. Requirement 11 is deferred. Stage 2 starts from the Safe Mode checkpoint, so nothing consumes the machine yet. | Approved |
| 29 | Terminal error prefix is `bash:` (Core Open Question 11). | Approved |
| 30 | Terminal paths: both POSIX and `C:\...` are accepted. A drive-letter path is mapped to POSIX with the existing `toPosix` (`C:\WINDOWS\Temp` is `/WINDOWS/Temp`, `E:\Backups` is `/mnt/e/Backups`) (Core Open Question 12). | Approved |
| 31 | The web server is one process. `systemctl` uses the unit name `apache2`; `tasklist` and the event log use the image name `httpd.exe`; both names resolve to the same process id in the sim (Core Open Question 14). | Approved |
| 32 | Settable file times are deferred to Stage 1. Stage 2 does not need `touch -r`, so increment 9 adds no setter (Core Open Question 15). | Approved |
| P4 | Hint tier 3 may give the exact answer, on request only. | Resolved by decision 23. |
| P5 | HUD stays outside the 4:3 picture filter. | PENDING. Applies only once Core Req 23 exists. |
| P6 | Core Open Questions 11 (error prefix), 12 (`C:\...` paths), 14 (`apache2` and `httpd.exe`), 15 (settable file times). | Resolved by decisions 29 to 32. |
| P7 | Registry Editor (P-06) and Scheduled Tasks (P-07): needed, or Terminal only? | PENDING. Provisional: Terminal only. Ask before increment 11. |
| P8 | Whether the implementation session commits. | The user decides. Provisional: commit per increment after the user's approval. |

Provisional values are used in the code behind a named constant or a data field so that a later answer changes data, not structure.

## Architecture

```text
src/
  core/                         pure, DOM-free (Core layering rule 1)
    bus.ts store.ts save.ts checkpoint.ts      from the core spec (increments 2 and 3)
    sim/                        model.ts step.ts select.ts fixtures.ts (increment 4)
    objectives/                 types.ts engine.ts hints.ts (increment 5)
    barks/                      types.ts planner.ts queue.ts index.ts (increment 6)
    hud-layout.ts               computeHudLayout (increment 7)
    (boot.ts: moved to the deferred spec webxorcism-boot)
  game/
    stage2/                     game content: story.ts (typed view of apps/story), objectives.ts and barks.ts (structure only),
                                salvage.ts, discoveries.ts, sim-seed.ts, rules.ts, bark-runtime.ts,
                                terminal-commands.ts (the increment-9 command manifest), module.ts (increment 9)
      text/                     string tables: en.json (one file per language), keys.ts, params.ts, index.ts (loader), reference.ts
  hud/                          DOM: narration, banner, tracker, hint (increment 7)
  bridge/
    game-bridge.ts              builds sys.game for the iframe apps (increment 2 and 10)
apps/                           Build apps (plain JS in the iframe); they use sys.game when present
```

Layering follows the core spec: only `src/bridge/` touches upstream objects; `src/core/` never imports DOM or vendor code. Objective definitions (content) live in `src/game/stage2/`, the engine (logic) in `src/core/objectives/`. The engine takes definitions as an argument.

### Bridge for the iframe apps

The Build apps are plain JS modules inside the desktop iframe and cannot import the TypeScript state. The outer page assigns `sys.game` (same origin, see the iframe decision in the core design) once the desktop is ready:

```ts
interface GameBridge {
  select<K extends keyof SelectorMap>(name: K, ...args: SelectorArgs<K>): SelectorResult<K>;
  dispatch(action: GameAction): { ok: true } | { ok: false; reason: string };   // named actions only
  subscribe(fn: (changed: ReadonlySet<keyof SelectorMap>) => void): () => void;
}
```

- Apps resolve `sys.game` when a window opens, not when the module registers, because the outer page assigns it after boot.
- `GameAction` covers the judgement actions: `evidence/tag`, `evidence/untag`, `evidence/stage-clean`, `evidence/inspect`, `timeline/pin`, `timeline/unpin`, `log/flag`, `log/unflag`, `custody/note`, `discover`, `report/set-field`, `report/submit`. Each takes one record id.
- With no `sys.game`, each app keeps its current window-local state, so the existing e2e suites keep passing unchanged.
- Netpanel: the core design makes the network store the `network` slice of the sim. The direction of truth (slice owns state, store reads and writes through the bridge) is settled in increment 4. Constraint: one source of truth, and `isTrafficAllowed` stays the single traffic predicate.

### GameState additions

```ts
interface StageGameState {
  objectives: {
    active: ObjectiveId | null;
    done: Readonly<Record<ObjectiveId, true>>;              // monotonic
    introduced: Readonly<Record<ObjectiveId, { narration: boolean; banner: boolean }>>;
    itemDone: Readonly<Record<ItemId, true>>;                // monotonic latch of predicate results
  };
  hints: Readonly<Record<ItemId, 0 | 1 | 2 | 3>>;            // highest opened tier
  judgements: {
    pins: Readonly<Record<SlotId, RecordId>>;
    tags: Readonly<Record<FileId, 'restore' | 'quarantine' | 'evidence'>>;
    stagedClean: Readonly<Record<FileId, true>>;
    inspected: Readonly<Record<`${FileId}:${'hex' | 'text' | 'app' | 'meta' | 'prev'}`, true>>;
    flags: Readonly<Record<LogRowId, true>>;
    custody: readonly CustodyRecord[];                       // who, when, action, file, note
  };
  discoveries: Readonly<Record<DiscoveryId, { at: number; via: string }>>;
  watch: Readonly<Record<string, FsFact>>;                   // existence and hash of watched paths, fed by fs bus events
  report: { who: string; what: string; where: string; why: string; how: string; lessons: readonly string[]; submitted: boolean };
}
```

As built in increment 2 (`src/core/game-state.ts`), the stage slice is `GameState.game`. Differences from the core design's `GameState` sketch:

- `settings.renderMode` is replaced by `settings.viewMode: 'monitor' | 'fourThree'`. The iframe decision removed the `flat` mode, and Core Req 22.4 needs a saved view mode.
- `boot` and `sim` are not in GameState yet; increments 8 and 4 add them.
- `session` holds only `cwd` and `history`. The Terminal still owns its own session (user, hostname, env) until it is wired to the store.
- The save is version 3 (`SAVE_VERSION = 3`) and persists `game` as well as the four parts Core Req 9.1 lists, so judgements and objective progress survive a reload (Req 1.2, 3.3). A version 2 save decodes with the default `game`.
- The store is always deep-frozen, in production too, because `sys.game.select` hands slices to code in the iframe realm.
- Game actions accept an id pattern `ID_RE` (letters, digits, `. _ : @ % -`, at most 128 characters). Discoveries accept any id until the story file lists the valid ones (increment 4).
- `STORY.examiner` is temporarily duplicated in `src/game/stage2/story.ts` and `apps/forensics/data/evidence.js`; task 4.4 removes the copy in the app.

`objectives.itemDone` is a latch: once a predicate was true, the item stays done even if later state changes (for example a file is deleted after being copied). This implements monotonic progress (Req 2.3). Pins, tags and the other judgements are plain state; they can still change, but a done latch does not undo.

`watch` exists because some predicates concern files on the upstream volume (a Triage sample exists, an original binary is gone). The bridge listens to `fs:*` bus events and updates only paths that the active objectives declare, so predicates read them through a selector and never touch the volume.

### Objective engine (pure, `src/core/objectives/`)

```ts
// Structure only. No player-facing string is stored here: `text` holds keys (see "Text" below).
interface ItemDef {
  id: ItemId;
  kind: 'single' | 'set' | 'discovery';
  done(read: Read): boolean;             // reads state only through selector names
  dependsOn?: readonly ItemId[];
  watches: readonly SelectorName[];      // state the item reacts to; drives the idle hint timer
  watchPaths?: readonly string[];        // volume paths the bridge reports on for this item
  text: { goal: string; hints: readonly [string, string, string] };   // keys: item.<id>.goal, item.<id>.hint.1..3
}
interface ObjectiveDef {
  id: ObjectiveId;
  checkpoint: CheckpointId;              // same as id
  text: { title: string; narration: string; outro?: string };         // keys: objective.<id>.title, .narration, .outro
  items: readonly ItemDef[];
}
function evaluate(defs: readonly ObjectiveDef[], s: GameState, sel: Selectors): GameState;     // pure; applies latches and completion
function openHint(s: GameState, item: ItemId): GameState;                                    // next tier only
function idleItems(s: GameState, lastChange: Readonly<Record<ItemId, number>>, now: number, idleMs: number): ItemId[];
```

`evaluate` runs after every Store update and does, in order: latch newly true items (skipping items whose dependencies are not done), complete the active objective when all items are latched, call `reach(checkpoint)`, then set the next objective active so that the HUD plays its narration. Running it twice gives the same state (idempotent).

The idle timer lives in the HUD layer with an injected `Clock`. It records the last time any selector in an item's `watches` changed value, and `idleItems` returns items past the idle time. The tracker only uses that list to highlight the hint action.

**As built (increment 5, `src/core/objectives/`).** Differences from the sketch above:

- `evaluate(defs, state, checkpoints, opts)` takes the checkpoint list and needs no `Selectors` argument: a predicate gets `read(selectorName)`, built from `core/selectors.ts`. A predicate that throws counts as not done and is reported through `opts.onError`.
- **A reached checkpoint completes its objectives.** An objective whose checkpoint order is at or below `core:checkpoint` is complete and its items are latched. A stage jump therefore starts with the earlier objectives done and needs no replay, and the Phase 1 start state (`s2-safe-mode`) is complete without a player. The Phase 1 predicates are also true in the sim at that checkpoint (a test checks both).
- **One call can cascade.** After an objective completes, the next one is evaluated in the same call, so several already-satisfied objectives finish together. `active` is the first objective that is not complete, or null at the end.
- **Items unlock each other in one pass.** Latching repeats until nothing changes, so an item whose dependency latches in the same pass is evaluated too. A locked item is never latched, even if its predicate is already true.
- `openHint(defs, state, itemId)` opens one tier, and only for an item that is open now: in the active objective, not done, not locked. It returns `{ ok, state, tier }` or `{ ok: false, reason }` with `unknown-item`, `not-available` or `all-open`. `openedHintKeys(item, state)` returns the tiers opened so far. Nothing else writes `game.hints`.
- `idleItems` returns open items with a tier left whose watched state has not changed for `IDLE_HINT_MS` (4 minutes). `refreshActivity` keeps the per-item last-change times: it stamps an open item the first time it is seen and again when a selector in `watches` changes. An item with no stamp is never idle.
- `pendingIntro` and `markIntroduced` give the HUD the order narration, then banner, then nothing. The banner cannot be recorded before the narration. The record is in the save, so a reload replays nothing.
- `bindObjectives(store, defs, checkpoints)` runs `evaluate` after every store update; `main.ts` binds it. `GameState.game.watch` is read by predicates but is filled by the volume bridge in increment 10 and 11; until then the Phase 3 and 4 file checks are exercised by tests that set it directly.
- The bundle now carries the evidence image data (`apps/forensics/data/evidence.js`) through `salvage.ts`. If its size matters, the salvage sets can be generated at build time later.

### Bark engine (pure planner, then queue)

```ts
// Structure only; the line is found by `key` (bark.<action>.<group>.<outcome>) in the string table.
interface BarkDef { action: BarkAction; records: readonly RecordId[]; detail?: readonly string[]; outcome: 'right' | 'wrong'; key: string }
function planBark(ev: JudgementEvent, expected: ExpectedSets, barks: BarkIndex): Bark | null;
interface BarkQueue { push(b: Bark, now: number): void; next(now: number): Bark | null; }
```

- `outcome` is `right` when the action is part of the answer: the pinned record is in the slot's expected set, the tag matches the file's required tag, the discovered item is a real hidden item. Otherwise `wrong`.
- Lookup order: the entry for (action, record, detail, outcome), then the generic line `bark.generic.<action>.<outcome>`; repeated wrong actions rotate through `bark.neutral.1..4` without repeating the last line.
- Queue: dedupe key `action|record|outcome`; a repeat inside `BARK_DEDUPE_MS` is dropped; minimum gap `BARK_MIN_GAP_MS` between subtitles; at most one pending bark (a newer one replaces an older pending one); a narration line is never interrupted and blocks barks while shown.
- Constants (initial): `BARK_MIN_GAP_MS = 2500`, `BARK_DEDUPE_MS = 30000`, subtitle on-screen time `max(2500, 60 ms per character)`.
- Only barks with `outcome = 'right'` use the uneasy tone, except where the story wants a trap to read as ordinary (the tone is in the text, not in the engine). Text never uses the words "correct", "wrong" or "incorrect" (decision 25); `tests/game/stage2-text.test.ts` scans every `bark.*` line of the language file.

**As built (increment 6).** The engine is pure in `src/core/barks/` and takes its content as an argument, the way the objective engine does:

- `planBark(ev, expected, index)` resolves the outcome and the text key. A pin is right when the record is in the slot it was pinned to (`expected`); every other action takes the outcome of the scripted bark that matches `(action, record, detail)`, and with no scripted match it is wrong and neutral (a mundane action reads as ordinary). The returned `Bark` carries `{ key, action, record, outcome, neutral }`.
- `createBarkQueue({ minGapMs, dedupeMs, neutral })` is the queue: `push(bark, now)`, `poll(now)`, `setNarration(active)`, `pendingCount()`. It drops a repeat of the same `(action, record, outcome)` within `dedupeMs`, keeps at most one pending (a newer push wins), spaces displayed barks by `minGapMs`, and shows nothing while narration is active. A neutral bark's displayed line rotates through the `neutral` variant keys, so repeated wrong actions do not read identically. The clock is injected (`now`), so it is testable and the HUD drives it.
- `src/game/stage2/bark-runtime.ts` is the wiring: `BARK_INDEX` (from `barks.ts`), `EXPECTED_PINS` (from the story), the event mapping (`barkEventForAction`, `barkEventForSim`, `barkEventForDenied`), and `createBarkController({ bus, store, now })`, which listens to `game:action`, `sim:changed` and `sim:denied`, plans, and pushes. Barks fire only for successful, state-changing actions, because the bridge and the sim kernel emit those events only then. The HUD polls the controller and shows the line (increment 7).
- Only sim changes with a scripted bark (`net/set-lan` unplugged, `power/on`) produce one; every other sim change plans to null, because there is no generic `sim` fallback.

### HUD layout (`src/core/hud-layout.ts`, pure)

```ts
type HudMode = 'monitor' | 'fourThree';
interface HudLayout {
  mode: HudMode; form: 'wide' | 'compact' | 'fourThree';
  screen: HudRect; subtitle: HudRect; banner: HudRect; tracker: HudRect;   // viewport px
  fontPx: number; lineHeightPx: number;
  fits: boolean;   // false only below 440x320
}
function computeHudLayout(viewport: Size, mode: HudMode): HudLayout;
```

There is no separate `hint` rectangle: the opened hint tiers show inside the tracker, under their item.

Monitor mode, as built:

1. The screen rect `S` in viewport px comes from `computeSceneFit` and `SCREEN_RECT` (`screenRectInViewport`), the same constants as the scene.
2. The free area is four disjoint regions: the left and right columns (full viewport height, letterbox included) and the top and bottom bands (the screen's width). Each region is inset by `HUD_MARGIN_PX = 8`, so a box never touches `S` or the viewport edge, and boxes in one region are stacked with the same gap.
3. **Wide form** when the larger column is at least `HUD_SIDE_MIN_PX = 220`: the tracker has that column; the subtitle prefers the bottom band, then the top band, then the other column; the banner prefers the other column, then the top band, then the bottom band.
4. **Compact form** otherwise: the subtitle prefers the larger band, the banner the other band, each falling back to the columns; the tracker takes the largest room left. This differs from the first draft ("banner and a one-line tracker in the bands"): at 569x320 the bottom band is 26px, too small for anything, so the compact form uses whichever regions have room. Requirement 7.2 is updated to match.
5. The subtitle and banner are placed first, then the tracker takes all the room left in its region. A subtitle holds at least two lines (`subtitleMinHeight`), and up to six in a column under 300px wide, three elsewhere.
6. `fontPx` is 14 in the wide form and 13 in the compact form (`HUD_FONT_MIN_PX`). The box padding is 3px, which keeps a two-line subtitle in the 62px bottom band at 1366x768.
7. Property S2-P8 (`tests/core/hud-layout.prop.test.ts`) checks random viewports from 440x320 to 5000x3000 and a dense grid near the edge cases: every box inside the viewport, off `S`, clear of the others, at least 80px wide, and at its minimum height.

Measured at 440x320: the subtitle is in the top band (235x58), the banner in the bottom band (235x30) and the tracker in the left column (83x245). At 1920x1080 and 1366x768 the subtitle is under the monitor, the tracker in the left column and the banner at the top of the right column.

`fourThree` mode: desktop area `D` is the largest 4:3 rectangle in the viewport; tracker top left inside `D`, banner top centre, subtitle bottom of `D`. It is not tested and not in the definition of done.

DOM: a `#hud` container fixed to the viewport (`z-index: 4`, below the intro's 5), `pointer-events: none`, with children positioned from the layout and recomputed on resize (one update per animation frame, as in Core Req 2.1). Only the tracker sets `pointer-events: auto`, and it is outside `S` in monitor mode. `mountHud` creates its own elements, so `index.html` needs no HUD markup.

**HUD model and timing (as built).** `src/hud/hud-model.ts` is DOM-free and decides what shows at `now()`: the active objective's narration as a subtitle for `barkDurationMs(text)`, then its banner for `BANNER_MS`, then the tracker. Each step is recorded with `markIntroduced` only once it has been shown, so a reload mid-narration replays it and a reload after it replays nothing. While a narration shows, the bark queue is gated; a narration replaces a bark that is showing. `src/hud/hud.ts` renders the view every 200ms. The HUD starts when the desktop is ready (`src/game/stage2/hud-start.ts`, called from `main.ts`). In stage mode, `window.__webxorcism.time.advance(ms)` moves the HUD clock and `__webxorcism.hud().render()` renders at once, so checks need not wait out a narration.

### Text (string tables, localization style)

All player-facing text is outside the code. `objectives.ts` and `barks.ts` keep structure only (ids, predicates, dependencies, selectors, bark triggers) and refer to text by key. This is decision 22.

- **Files.** One flat JSON file per language in `src/game/stage2/text/`, starting with `en.json`. It holds narration, banner titles, tracker goals, the three hint tiers, bark lines and the generic fallback barks. Adding a language is adding a file; a missing key falls back to English and is reported once.
- **Keys** (built only by `text/keys.ts`, so code never types a key by hand): `objective.<id>.title | narration | outro`; `item.<id>.goal`; `item.<id>.hint.1 | 2 | 3`; `bark.<action>.<group>.right | wrong`; `bark.generic.<action>.right | wrong`; `bark.neutral.1..4`.
- **Placeholders.** `{name}` in a line is filled from `text/params.ts`, which reads the story file and the evidence image (`{task1}`, `{wdogPath}`, `{port1}`, `{docName1}`, `{recoveredDir}`, ...). A renamed task or port changes the hints with the data and needs no text edit. `{{` and `}}` are literal braces. A test checks both directions: every placeholder has a value, and every value is used.
- **Loader.** `createText(params, { locale })` returns `get(key)` and `has(key)`. A missing key returns the key itself and logs one warning; the tests make that case impossible for shipped keys.
- **Readable copy.** `npm run text:export` renders all lines next to the objective and bark structure as markdown. It is generated and not committed, so `en.json` is the one source of truth. `content.md` holds structure and story facts only.
- **Rules, enforced by `tests/game/stage2-text.test.ts`, each failure naming the key and the rule:**
  1. every key used in code exists in `en.json` (checked on the objective and bark definitions, and on key literals in `src/`);
  2. `en.json` has no unused key;
  3. every item has a goal and three hint tiers;
  4. hint tiers 1 and 2 contain no command syntax (a flag such as `/v` or `-r`, a shell operator, or a command line inside a code span); tier 3 may;
  5. hint tier 1 names an app or area (the Terminal, the Forensic Viewer, the Event Viewer, ...) and never a command name; command names start in tier 2 (decision 24);
  6. no bark uses the words correct, wrong or incorrect (decision 25);
  7. tracker goals contain no command syntax, banner titles carry no "New Objective!" wording, narration is one short line, a bark is one line.
- **Not text.** Logs, file contents, event descriptions and the Terminal's output belong to the story file and the commands, not to these tables.
- **Predicates and discovery ids** that have no slice yet (database, web, the Forensic Viewer's loaded disk) use ids from `discoveries.ts`; the game module records them when the matching command succeeds.

### Banner and tracker DOM

- **Banner**: `<div id="hud-banner"><div class="skin" data-slot="banner-skin"><p class="title"></p></div></div>`. The title is set with `textContent`. The `.skin` element is the slot: the author's design replaces its CSS (and, if it needs one, a background image under `assets/`) without any change to the HUD code. Until then it is an undecorated block with the title. It dismisses itself after `BANNER_MS = 4000` (decision 14). No label element, badge or logo exists (decision 12).
- **Tracker**: `<section id="hud-tracker"><h2>objective name</h2><ul>` with one `<li>` per item. Each `<li>` holds a box element (`aria-hidden`), the goal text, a visually hidden "done" or "not done" text, and the "Need a hint?" button. A locked item shows its box dimmed with the text "locked". The box is filled and shows a check mark when the item is done, so state does not depend on colour. The header is text only (decision 15). No count of done or total items is rendered anywhere, so there is no code path that formats a number for progress. Opened hint tiers show as a numbered list under the item; backtick spans become `<code>` elements, built as nodes. Rows are kept by item id and updated in place, so focus on a hint button survives a re-render. The interface words ("Need a hint?", the item states, the ARIA labels) are text keys under `hud.*` in `en.json`.

### Typography and CSP

- Files (as built): `assets/fonts/crimson-pro/crimson-pro-latin-{400,600}-{normal,italic}.woff2` (Latin subset, about 75 KB together) plus `OFL.txt`, taken once from the Fontsource package `@fontsource/crimson-pro` 5.3.0, not loaded from Google Fonts. The licence declares no Reserved Font Name.
- `@font-face` rules live in `src/hud/hud.css`, with `font-display: swap` and a serif fallback stack. Vite bundles the files, so they are served from our own origin.
- `THIRD_PARTY_NOTICES.md` holds the attribution and the full OFL text.
- `index.html` carries the core design's policy with `font-src 'self'`. `tools/e2e-hud.mjs` records `securitypolicyviolation` events from the first byte and fails on any, after waiting for the font to load; it also checks the font loaded from our origin and that the desktop iframe keeps its own font.

### Boot state machine (deferred, see `webxorcism-boot`)

**Moved to `.kiro/specs/webxorcism-boot/design.md` and deferred** (decision 28). Stage 2 starts from the `s2-safe-mode` checkpoint, whose sim actions stand in for the boot loop, so nothing here consumes the machine. Properties S2-P9 and S2-P10 moved with it as B-P1 and B-P2.

### Sim slice

Follows the core design "Shared contract: simulated system model", extended for Stage 2: accounts (`svc_sys`, Administrators group), `hosts` entries, firewall rules (from the netpanel model), backup drive `E:` and DFIR CD-R drive, registry keys (Run, IFEO, Boot Execute), and the damage list that `sfc`, `chkdsk` and `bootrec` repair. New named actions include `power/on` (records `lanAtPowerOn`), `boot`, `net/*`, `task/delete`, `service/delete`, `reg/delete-value`, `account/delete`, `hosts/remove-entry`, `fw/*`, `fs/repair`, `db/*`, `drive/mount`. The full list is fixed in increment 4.

A sim rule denies deleting a malware binary while no defanged copy exists in `Triage` (reason shown in the Terminal), so the "keep a sample first" dependency cannot be skipped. This is listed as an open item for confirmation.

### Increment 4 as built (differences from the core design's sim contract)

- **The story file lives in `apps/story/`**, as plain JavaScript, because the apps inside the desktop iframe cannot import TypeScript. It is mounted at `/desktop/packages/story/` like the apps, and `src/game/stage2/story.ts` re-exports it with types. It holds constants, the malware catalog (with install times), the baseline machine and the seeded event-log generator (`buildEventLog({ seed })`, default seed 1).
- **The sim is saved as an action log.** `GameState.sim` is rebuilt on load from the story seed plus `GameState.simLog` (save version 4). The log holds only actions that changed the sim, capped at 5000. A checkpoint lists sim actions in `CheckpointDef.sim`; a jump replays them onto the baseline.
- **Event records use the Event Viewer's `EventRecord` shape** in the sim (`eventLogs`), not the core sketch's `SimEvent`, so increment 10 hands them to the app unchanged. Timeline slots accept records by id (`TIMELINE_EXPECTED`), not by Event ID.
- **Registry values** can be `REG_MULTI_SZ` lists. `reg/delete-entry` removes one entry (for `autocheck apache_helper` in Boot Execute) and `reg/delete-value` removes the whole value. The Terminal syntax for removing a single entry is decided in increment 9.
- **Network.** The sim's `network` slice has the panel's `NetState` shape. `portOpenWhenConnected` decides whether a port could pass if the adapter were connected, so the Phase 3 goal ("closed", not "the cable is out") is meaningful while the LAN is unplugged. A test keeps it equal to the panel's `isTrafficAllowed`.
- **Story rules** (`src/game/stage2/rules.ts`): `evidence-first` (the dropper and the payload cannot be deleted until a `sample/keep` exists) and `repair-destroys-shadow-copies` (a `sfc` or `chkdsk` that fixes something erases the Shadow Copies, game-plot.md 2.4). The read-only and system flags on `wdog.exe` and `apache_helper.exe` are default OS behaviour, not a story rule.
- **Volume file attributes.** The sim tracks the attributes of the four planted files. The checkpoint writes the files without them; the Terminal `attrib` and `del` commands (increment 9) keep the volume and the sim in step.
- **Process names.** `httpd.exe` is the web server's process name in the sim (the Stage 2 name). Whether `apache2` is a second name for it is Core Open Question 14, asked before increment 9.

### Increment 9 as built (Terminal commands)

- **One registry.** `registerTerminal` builds one `CommandRegistry`, registers the core built-ins, hands it to every window (`createShell({ registry })`) and exposes it as `sys.terminal.commands`. `src/bridge/terminal.ts` reads it and `installTerminalCommands` registers the game's commands once from `main.ts`.
- **Paths.** `resolveUserPath` (`posix-path.js`) accepts POSIX and `C:\...` paths, and is used by every command and by redirects. An unquoted word that starts `X:\` keeps its backslashes in the tokenizer; quoted words follow bash rules.
- **Core additions.** `cp`, `tail`, `wc` and a read-only `find` (`-name`, `-iname`, `-type`, `-mtime`) in `apps/terminal/core/commands-files.js`. `cp` copies text files; a binary (`data:`) file reports `EBINARY`. `find -size` was left out.
- **Commands** are in `src/game/stage2/commands/`, one file per group. Each takes a `CommandEnv` (`sim()`, `step(action)`, `check(action)`, `discover(id, via)`) and changes the sim only through `step`, which is `simStep` with the story rules. `discover` goes through `sys.game.dispatch`, so a command finding and an app finding are the same event.
- **The manifest is the contract.** `terminal-commands.ts` lists the flags each command accepts; the commands reject any other flag-shaped token with `tool: invalid switch: X` using that list, and a test runs every manifest flag against the real command and a bogus one against each. The manifest lost flags nothing implements (`schtasks /create`, `reg /t`, `net /add`, `icacls /grant`, `netstat -b -p`, `del /s`, `find -size`, `cp -r -f`, `mysql --import`).
- **Every tier 3 line is run** against the real commands in a test, so a hint cannot name a command line that fails on syntax.
- **Protected files.** `rm`, `mv`, `cp` are wrapped (the previous definition is kept); `del` and `rmdir` are new. A removal that reaches a sim binary goes through `binary/delete`, so the evidence-first rule and the protected attributes apply and a refusal is announced as `sim:denied`. A removal inside a locked directory is refused. `syncSamples` records `sample/keep` when `C:/Triage/<name>.malsample` exists with content, before each guard and after `cp` and `mv`.
  - Limitation: a removal made in Explorer (not the Terminal) does not pass these guards. Increments 10 and 11 route that through `sys.game` or accept it.
- **Ownership.** New sim action `repair/take-ownership` and `damage.ownedDirs`; `repair/unlock-dir` is refused with code `not-owner` until the directory is owned. `takeown /f DIR [/r]` and `icacls DIR /reset [/t]` map to them. A locked directory also refuses `del`, `rm`, `rmdir` and `unzip -d`.
- **Database.** New sim slice `db`: `accounts` (`root@localhost`, `wpuser@localhost`, `backup@%`, each with `rotated`), `wpUsers` (`admin`, `rotated`) and `imports`. Actions `db/drop-user`, `db/set-password`, `db/wp-password`, `db/import`. `mysql` supports `DROP USER`, `ALTER USER ... IDENTIFIED BY`, `UPDATE wp_users SET user_pass=... WHERE user_login=...`, `SELECT user,host FROM mysql.user`, `SELECT user_login FROM wp_users`, `SHOW DATABASES`, `FLUSH PRIVILEGES` and `source FILE` (needs the `wordpress` database). Credentials are not checked. The items rc-2 to rc-4 read this slice; their stand-in discovery ids are gone. `sim:changed` now carries the `action`, and the `db-account-dropped` bark is a `sim` bark on `db/drop-user` for `backup@%` (same wording, key renamed from `bark.discover.*` to `bark.sim.*`).
- **Discoveries recorded by commands.** `tasklist /svc` (`scan:processes`, only when no intruder process is listed), `schtasks /query /v` (tasks), `sc qc` (services), `reg query` (an item only when it is in the output; Boot Execute only while the bad entry is in its data), `net user svc_sys` or `net localgroup administrators` (account), `netstat` (`audit:netstat-clean`), and `md5sum`/`sha1sum` of `web_clean_12nov.zip` against a line of `backup.log` beside it (`hash:web_clean_12nov`). Hosts, ports and the salvage items are recorded by apps in increment 10.
- **netstat.** Nothing listens until a normal boot. In a normal boot the base listeners show, `wdog.exe` listens on 1337 and `apache_helper.exe` holds the outbound connection to `10.10.162.57:4444` while they run. `audit:netstat-clean` needs a listing without those rows and `isEradicated(sim)` (no autostart item, binary, account or backdoor rule left), so a Safe Mode listing before cleanup records nothing.
- **Archive.** `unzip` reads a text container (`PK\u0003\u0004SERAZIP1\n` then JSON, `src/game/stage2/archive.ts`), not a real zip. Entry paths cannot climb out of the destination. Seeding `E:/Backups` with the archive, `backup.log` and `db_clean.sql` belongs to increment 11b, which owns the backup drive.
- **Process alias.** `apache2` and `httpd.exe` resolve to the same process (`findProcess` in `sim-queries.ts`); `tasklist /svc` shows it with service `Apache2`. `systemctl` itself is Stage 1.
- **Hints changed in this increment.** `pe-7` tiers 1 to 3 no longer say `netstat` shows the ports (nothing listens in Safe Mode); they point at the Network & Firewall panel and the rule Properties. `er-6` tier 3 adds `/f` to the Boot Execute delete. `rc-4` tier 3 now has literal `mysql` lines. No bark wording changed.

### Stage 2 checkpoints

As built (`src/game/checkpoints.ts`): `s2-isolate` (100), `s2-safe-mode` (110), `s2-timeline` (120), `s2-origin` (130), `s2-persistence` (140), `s2-salvage` (150), `s2-eradicate` (160), `s2-restore` (170), `s2-recover` (180), `s2-close` (190). `s2-isolate` carries the end-of-Stage-1 facts so every later checkpoint inherits them, and gives the objective engine a target for `reach`. `s2-safe-mode` is the playable start (Phase 1 has no screens yet). Until the sim exists, the facts are flags (`stage1:*`, `stage2:lan-at-power-on`, `stage2:boot-mode`); increment 4 seeds the sim from them.

Increment 3 notes (differences from the core design's checkpoint section):

- `applyCheckpoint` also resets `GameState.game` to its default, so rule 1 ("jump replaces") covers judgements and objective progress too.
- `tools/stage.mjs` and `tools/test-stage.mjs` are `.mjs` and load the TypeScript list through Vite's SSR loader, so no TypeScript runner is added. Scenarios are `tests/stages/<name>.scenario.mjs` and read the resolved checkpoint from the stage build through `window.__webxorcism.checkpoints.resolve`.
- `npm run test:stage` builds a stage-enabled copy (`VITE_ENABLE_STAGES=1`) into `dist-stage/` (gitignored) and serves it like the other e2e checks.
- A bad `?stage=` value in a stage-enabled build shows a plain-text error page listing the checkpoints and does not boot, so a typo never falls through to the normal save.
- `?seed=` (core rule 7) is not implemented: nothing random exists yet. It lands with the first use of `Rng`.
- Open: a production build with no save starts at the M1 desktop. What a player sees first while Stage 1 is unbuilt (the `s2-safe-mode` state, or a title screen) is a decision for the first public build.

Each checkpoint holds the seeded state plus, for later ones, the delta that the earlier objectives would have produced (tags, discoveries, removed items), so a jump to `s2-eradicate` starts with the evidence work done.

## Properties (continue the numbering of the core spec)

- **S2-P1 Monotonic objectives**: for every sequence of state changes, `evaluate` never un-latches an item or an objective, and `reach` order never decreases.
- **S2-P2 Idempotent evaluate**: `evaluate(evaluate(s)) = evaluate(s)`.
- **S2-P3 Predicate purity**: a predicate reads only the selector object it is given; a test passes a proxy that records access and fails on any other read.
- **S2-P4 Set items**: a set item is done iff the chosen set contains every required id and no forbidden id.
- **S2-P5 One hint tier at a time**: `openHint` raises the tier by exactly 1 up to 3 and never lowers it; no other function changes `hints`.
- **S2-P6 Bark queue bounds**: for every input sequence, displayed barks are at least `BARK_MIN_GAP_MS` apart, no key repeats inside `BARK_DEDUPE_MS`, pending length is at most 1, and no bark is shown during a narration line.
- **S2-P7 Bark wording**: no bark text contains the words "correct", "wrong" or "incorrect" (case-insensitive, whole word).
- **S2-P8 HUD layout**: for every viewport of at least 440x320, in monitor mode every rectangle lies inside the viewport, does not intersect the screen rect and does not intersect another HUD rectangle; the subtitle rectangle holds two lines at `fontPx`.
- **S2-P9, S2-P10**: moved to `webxorcism-boot` as B-P1 and B-P2 (decision 28). The numbers are kept free so later properties keep their names.
- **S2-P11 Story determinism**: the same story file and seed produce identical logs, rows, file times and barks.
- **S2-P12 Fixture consistency**: the `post_modified` of the injected post equals the time of the `post.php` request; every `expectedRecordIds` entry exists in the event log; every bark's record id exists.

## Open items

1. ~~Two macro documents~~: resolved by decision 16.
2. ~~Execution slot versus s2-origin~~: resolved by decision 17.
3. ~~No malware samples in the evidence image~~: resolved in increment 4. The evidence image has the stager and the three MZ files under `WINDOWS\Temp` and `WINDOWS\system32`; the checkpoint writes them to the volume. The Triage folder is created by the player.
4. **Repair items.** `sfc`, `chkdsk`, `bootrec` and the directory unlock are in the plot's Phase 3 but not in the draft table's done-when. `content.md` adds them to `s2-restore`.
5. ~~F8 on the first boot~~: resolved by decision 26 (ignored).
6. ~~Deleting a binary before keeping a sample~~: resolved by decision 26 (denied by a sim rule).
7. ~~Task and service names~~: resolved by decision 19.
8. **Checkpoint order values** (0, 1 to 99, 100 and up) are a proposal.
9. **Repair erases the Shadow Copies.** Increment 4 implements the plot's reason for salvaging first (2.4): a `sfc` or `chkdsk` that repairs something erases the surviving Shadow Copy. Approved by decision 26. Still open for increment 10: what the player sees in the Forensic Viewer if they repair early (the Previous Versions tab is empty).
10. **Removing one Boot Execute entry.** `reg delete` has no syntax for one entry of a multi-string value. Increment 9 picks the form (for example `reg delete <key> /v BootExecute /d "autocheck apache_helper"`).
11. **Netpanel placeholder data.** `apps/netpanel/data/network.js` still has the placeholder rules. Increment 10 seeds the panel from the sim slice.
12. **Boot hang and `lanAtPowerOn`.** The sim records the cable state at the latest power-on. The objective `iso-1` latches the first time it is true, so a later power cycle with the cable back in cannot undo it.
