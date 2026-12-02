# Requirements Document: webxorcism-stage2

## Introduction

This spec covers the gameplay layer for Stage 2 of WEBXORCISM ("Safe Mode Containment, Deep SeraOS DFIR and 9-Day Recovery", see `docs/game-plot.md`). It has two parts:

1. **Objective system**: objectives with checklist items, completion predicates over game state, three-tier hints, diegetic feedback ("barks"), and the outer-page HUD that shows them (narration subtitle, objective banner, tracker, hint action).
2. **Stage 2 content and runtime**: the Stage 2 start checkpoint, the sim slice, the story file, the Stage 2 Terminal commands, the boot state machine (logic only), and objectives for Phases 1 to 5.

It builds on `webxorcism-core` (the platform). Story content, which the core spec keeps out of scope (Core Req 21.4), lives here. Where this spec needs a core module that does not exist yet (EventBus, Store, save, checkpoints, sim), it lists the module as a task and points at the core requirement it satisfies.

Out of scope here: the boot screens (the user has not made them), the 4:3 view mode and its picture filter, the Stage 1 gameplay, the Nokia SMS briefing (Stage 1 only), the haunting effects layer, and the parked "normal reboot and fail-state" alternative.

## Glossary

- **Objective**: one story goal with a narration line, a banner title, a checklist and a checkpoint to reach when finished.
- **Item**: one checklist entry of an objective. It states a goal, never a command.
- **Predicate**: a pure function of game state, read only through selectors, that says whether an item is done.
- **Selector**: a named, pure read function over GameState (Core Req 14.7). Build apps reach selectors only through the bridge.
- **Judgement action**: a player action that decides something about one record: pin one event to a slot, tag one file, flag one log row.
- **Discovery**: a recorded fact that the player surfaced a hidden item, for example a Terminal command whose output listed a scheduled task. Stored in GameState.
- **Narration**: the short first-person subtitle the responder speaks when an objective starts.
- **Banner**: the card that shows the objective title when an objective starts. It has a skin slot that the author's own design fills later.
- **Tracker**: the persistent checklist of the active objective.
- **Hint tier**: one of three levels of help for an item: 1 direction, 2 method, 3 answer.
- **Bark**: a one-line subtitle the responder says after a judgement action or a discovery.
- **HUD**: the set of outer-page overlays of this spec (narration and barks, banner, tracker, hint action).
- **Screen rect**: SCREEN_RECT of the core spec. **Free area**: the viewport minus the screen rect.
- **Safe-Mode start checkpoint**: the checkpoint from which playable Stage 2 starts.

## Requirements

### Requirement 1: Objective flow

**User Story:** As a player, I want each goal introduced clearly and then tracked, so that I always know what I am trying to do without being told how.

#### Acceptance Criteria

1. WHEN an objective becomes active, THE game SHALL show its narration, then its banner, then its tracker, in that order.
2. THE game SHALL show the narration and the banner of an objective once per save. Reloading the page SHALL NOT replay them.
3. THE narration SHALL be one first-person English line, shown as a subtitle.
4. THE banner SHALL show the objective title only, as plain text, inside a skin slot. IT SHALL NOT show a "New Objective!" label or an icon badge. UNTIL the author supplies the skin, THE slot SHALL render the plain text without decoration.
5. THE tracker SHALL show a header line with the objective name, then one row per item. EACH row SHALL have a checkbox that is filled when the item's predicate is true. THE tracker SHALL list goals, never commands.
6. THE tracker SHALL let items complete in any order, except where an item declares a dependency. An item with an unmet dependency SHALL show as locked.
7. WHEN every item of the active objective is done, THE game SHALL call `reach(checkpointId)` for that objective, and THEN show the narration of the next objective.
8. THE game SHALL have exactly one active objective: the first objective in order that is not complete.

### Requirement 2: Completion rules

**User Story:** As a player, I want progress to come from what I actually did, so that the game cannot be completed by clicking around.

#### Acceptance Criteria

1. THE game SHALL mark an item done only when its predicate is true. Opening a window, scrolling, selecting or having a row on screen SHALL NOT make a predicate true.
2. THE predicates SHALL read state only through selectors.
3. THE objective engine SHALL keep progress monotonic: an item that is done stays done, and a completed objective stays complete (Core Property 53 for `reach`).
4. A set-type item SHALL be done only when the correct set is complete and the set contains no wrong choice.
5. A discovery item SHALL be done only when a discovery for it is recorded in GameState. Typing a command SHALL NOT record a discovery unless its output surfaced the item.
6. THE objective engine SHALL be pure: same state and same definitions give the same progress.

### Requirement 3: Judgement actions and state ownership

**User Story:** As a designer, I want each judgement to be a deliberate act, so that the player's own reasoning is what the game rewards.

#### Acceptance Criteria

1. THE apps SHALL offer judgement actions one record at a time: one pin, one tag, one flag per action.
2. THE apps SHALL NOT offer bulk actions such as "flag all visible" or "tag all".
3. THE game SHALL store pins, tags, flags, custody records and discoveries in GameState, not inside a window, so they survive closing the window and objectives can read them.
4. WHEN a window is reopened, THE app SHALL show the pins, tags, flags and custody records already in GameState.
5. THE apps SHALL read and change game state only through the bridge (`sys.game`), never through the raw state object (Core Req 15.4).

### Requirement 4: Hints

**User Story:** As a player who is stuck, I want help in steps, so that I can ask for as little as I need.

#### Acceptance Criteria

1. EACH item SHALL have three hint tiers: 1 direction, 2 method, 3 answer. TIER 1 SHALL name the app or area to use (for example the Terminal, the Forensic Viewer or the Event Viewer) and SHALL NOT name a command. TIER 2 SHALL say what to look for and MAY name a command, but SHALL contain no command syntax (flags, operators or command lines). TIER 3 MAY give the exact answer.
2. THE tracker SHALL show a "Need a hint?" action per item. EACH use SHALL open the next tier of that item only.
3. THE game SHALL store the highest opened tier per item in GameState, and an opened tier SHALL stay readable.
4. WHEN an item has had no change in the state it watches for the idle time (default 4 minutes), THE tracker MAY highlight the hint action. THE tracker SHALL NOT open or reveal any tier on its own.
5. WHERE the idle highlight is shown and the player has chosen reduced motion, THE highlight SHALL be static.
6. THE tier 3 text states the exact answer. It SHALL be shown only on request (decision 23).
7. AN item SHALL offer a hint only while it is open: in the active objective, not done, and not locked by a dependency.

### Requirement 5: Barks (diegetic feedback)

**User Story:** As a player, I want the responder to react in character to my choices, so that I can sense whether I am on track without a score.

#### Acceptance Criteria

1. AFTER each judgement action and each Terminal discovery, THE game SHALL show one bark as a subtitle.
2. WHEN the action is not part of the answer, THE bark SHALL be neutral and in character, by default "This seems like a normal request."
3. WHEN the action is part of the answer, THE bark SHALL be uneasy, by default "Okay, this is weird. This is not a normal request. Strange..."
4. THE barks SHALL NOT say "correct" or "wrong", and SHALL NOT reveal an answer the player has not found.
5. EACH actionable record SHALL have a "right" bark and a "wrong" bark in the story file, next to the record. A record without scripted barks SHALL use a neutral generic line for its action type.
6. THE bark planner SHALL be pure. THE bark queue SHALL deduplicate by (action, record, outcome), SHALL enforce a minimum gap between subtitles, and SHALL keep at most one pending bark, so fast clicking does not stack subtitles.
7. A narration line SHALL take priority over a bark. A bark SHALL NOT interrupt a narration line.
8. THE tracker SHALL NOT show numeric progress (for example "3/6") anywhere, for any item or objective, with or without barks.

### Requirement 6: HUD placement in monitor mode

**User Story:** As a player, I want the objective information to sit around the monitor, so that it never hides the desktop I am working in.

#### Acceptance Criteria

1. IN monitor mode, THE HUD SHALL be drawn in the free area, outside the screen rect. IT SHALL NOT cover the desktop DOM.
2. ONE pure function `computeHudLayout` SHALL return every HUD rectangle from the viewport size and the view mode.
3. THE HUD container SHALL ignore pointer events. ONLY its interactive children (hint action, tracker toggle) SHALL accept them, and they SHALL lie outside the screen rect.
4. THE HUD SHALL be mounted in the outer page, not inside `#stage` and not inside the iframe.
5. THE haunting effects (glitch, input lock) are the only overlays allowed inside the screen rect. THEY are not part of this spec.

### Requirement 7: Narrow viewports

**User Story:** As a player on a small window, I want the HUD to stay usable.

#### Acceptance Criteria

1. WHEN the free space on the left or right of the screen rect is at least `HUD_SIDE_MIN_PX`, THE layout SHALL use the wide form: tracker and banner in side columns, subtitles in the bottom band.
2. OTHERWISE THE layout SHALL use the compact form: the subtitle and the banner prefer the top and bottom bands and fall back to the side columns, and the tracker takes the largest room left, its list scrolling inside it. (Changed in increment 7: at 569x320 the bottom band is 26px, too small for the first draft's "everything in the bands".)
3. FOR every viewport of 440x320 and above, THE layout SHALL keep every HUD rectangle inside the viewport, outside the screen rect and free of overlap with other HUD rectangles.
4. FOR every viewport of 440x320 and above, THE subtitle rectangle SHALL hold two lines at the minimum HUD font size.
5. THE HUD font size SHALL NOT go below `HUD_FONT_MIN_PX`.

### Requirement 8: 4:3 mode (deferred)

**User Story:** As a maintainer, I want the HUD ready for the 4:3 view mode when it exists.

#### Acceptance Criteria

1. THE `computeHudLayout` function SHALL accept the mode `fourThree` and SHALL return placements that may cover the desktop area, with the tracker at top left, the banner at top centre and subtitles at the bottom of the desktop area.
2. THE `fourThree` branch SHALL be marked untested. It SHALL NOT count toward this spec's definition of done.
3. Core Requirements 22 and 22.7 (4:3 view mode and its overlay placement) are DEFERRED and listed as such. Core Requirement 23 (picture filter) stays deferred.

### Requirement 9: Motion and accessibility

**User Story:** As a player with motion or contrast needs, I want the HUD to respect my settings.

#### Acceptance Criteria

1. WHERE the player prefers reduced motion, THE HUD SHALL show and hide elements without slide, fade or pulse.
2. THE subtitle region SHALL be an `aria-live="polite"` region. THE tracker and the hint action SHALL be reachable with the keyboard and SHALL show a visible focus.
3. THE HUD text SHALL have a contrast ratio of at least 4.5:1 against its panel.
4. THE HUD SHALL not rely on colour alone to show a done, locked or active item.

### Requirement 10: Typography, font hosting and CSP

**User Story:** As the author, I want a distinct overlay voice that is legal and self-hosted.

#### Acceptance Criteria

1. THE HUD SHALL use Crimson Pro (SIL Open Font License 1.1). THE desktop SHALL keep its own bitmap font. THE HUD font SHALL NOT replace the upstream font inside the desktop.
2. THE project SHALL host the `.woff2` files under `assets/` and load them with `@font-face`. THE project SHALL NOT load the font from Google Fonts at run time.
3. THE project SHALL copy the font licence text into the notices file (Core Req 20.4).
4. THE Content Security Policy in the core design SHALL include `font-src 'self'`.
5. BEFORE the first commit that changes fonts, THE developer SHALL verify in the browser console that the policy produces no violation for the fonts.

### Requirement 11: Boot state machine (logic only)

**User Story:** As a developer, I want the boot logic tested before the boot screens exist.

#### Acceptance Criteria

1. THE boot state machine SHALL be a pure module with states, events and transitions, and no DOM.
2. THE machine SHALL cover: power-on prompt, POST (skipped when `skipPost` is true), loading, ready, and fatal.
3. WHEN the machine has been in loading for 15 seconds without the ready event, THE machine SHALL move to fatal (Core Req 8.4, 8.6).
4. THE machine SHALL cover the Stage 2 states: F8 prompt, distorted logo, hang, power hold, F8 menu and Safe Mode loading.
5. ON the first power-on of Stage 2, THE F8 prompt SHALL pass without effect and the machine SHALL reach distorted logo and then hang. (Assumption, listed as open item.)
6. WHEN the power button is held for at least 5 seconds in hang, THE machine SHALL return to off with the attempt counter increased.
7. ON the next power-on, WHEN F8 is pressed in the prompt and Safe Mode is chosen in the F8 menu, THE machine SHALL reach ready with boot mode `safe`.
8. THE project SHALL NOT wire the machine into `src/main.ts` until its first screen exists, and SHALL keep `skipPost` true until the POST screen exists.

### Requirement 12: Stage 2 checkpoints

**User Story:** As a developer, I want to start Stage 2 where the player does, and at each objective.

#### Acceptance Criteria

1. THE project SHALL define the Safe-Mode start checkpoint `s2-safe-mode`, whose resolved state holds the end-of-Stage-1 facts: the malware planted, the Stage 1 open items still open (rogue WordPress admin present, `backup@%` present, original database password, backup drive `E:` not mounted), and the machine in Safe Mode.
2. THE project SHALL define one checkpoint per Stage 2 objective, with the objective id as the checkpoint id.
3. THE checkpoint `order` values SHALL leave room for Stage 1 checkpoints: `desktop` is 0, Stage 1 uses 1 to 99, Stage 2 starts at 100 in steps of 10.
4. `?stage=` and checkpoint jumps SHALL work in development builds only (Core Req 13.5, 13.6).
5. EACH Stage 2 phase SHALL have a stage scenario in `tests/stages/` (Core Req 13.8).

### Requirement 13: Sim slice and story file

**User Story:** As a developer, I want every app to agree on the facts of the machine.

#### Acceptance Criteria

1. THE sim SHALL hold boot mode, links, processes, services, scheduled tasks, registry, accounts, `hosts`, firewall, event logs, drives and shadow copies, and SHALL change only through `simStep` with named actions (Core Req 14.1 to 14.3).
2. IN Safe Mode, THE sim SHALL start no autostart item (Core Req 14.5).
3. THE logs, event rows, file times and database rows SHALL come from one story file and one seed (Core Req 14.6). EACH app's `STORY` constants SHALL be folded into it.
4. THE story file SHALL hold, per event record, per file record and per discovery, its barks.
5. THE same story file and seed SHALL produce identical output.

### Requirement 14: Stage 2 Terminal commands

**User Story:** As a player, I want the SeraOS administration commands from the plot.

#### Acceptance Criteria

1. THE commands SHALL be registered by a game module through the shared command registry, not added to the core built-ins (Core Req 16.1).
2. THE module SHALL provide `tasklist /svc`, `schtasks /query /v` and `/delete`, `sc qc` and `sc delete`, `reg query` and `reg delete`, `net user`, `net localgroup`, `attrib`, `takeown`, `icacls`, `sfc /scannow`, `chkdsk`, `bootrec`, `rmdir /s /q`, `netstat -ano`, a hash command, a zip extract command, and a `mysql` subset for Phase 4.
3. THE commands SHALL change the sim only through `simStep`.
4. WHEN a command's output surfaces a hidden item, THE game SHALL record a discovery for that item.
5. THE shared registry SHALL be exposed so that every Terminal window sees the registered commands.

### Requirement 15: App integration

**User Story:** As a developer, I want Build apps to share state without importing it.

#### Acceptance Criteria

1. THE bridge SHALL publish `sys.game` with named selectors, a `dispatch` for named game actions, and `subscribe`.
2. WHERE `sys.game` is missing (standalone run), THE Build apps SHALL keep their current window-local behaviour so their existing checks still pass.
3. THE Event Viewer SHALL validate timeline slots against story-file record ids (`expectedRecordIds`), not event ids alone.

### Requirement 16: Rendered content

**User Story:** As a developer, I want story text to be safe to render.

#### Acceptance Criteria

1. THE HUD, the Incident Report and every story text SHALL be rendered with `textContent` or `escapeHTML`, never `innerHTML`, and without `eval` (Core Req 18).

### Requirement 17: Testing

**User Story:** As a developer, I want each increment green before the next.

#### Acceptance Criteria

1. EACH increment SHALL leave `npm run check` green.
2. THE pure modules (objective engine, bark planner, layout, boot machine, sim slice) SHALL have unit tests, and property tests where the design lists a property.
3. THE HUD SHALL have an e2e check in monitor mode at 1920x1080, 1366x768 and 440x320.
4. THE project SHALL have one stage scenario per Stage 2 phase before the spec is complete.

### Requirement 18: Deferred scope

**User Story:** As a reviewer, I want the scope boundary to be explicit.

#### Acceptance Criteria

1. THE following are DEFERRED and SHALL NOT count toward completion: boot screens, 4:3 view mode (Core Req 22, 22.7), picture filter (Core Req 23), the Nokia SMS briefing (Stage 1 only), the banner skin artwork (supplied by the author), haunting effects layer, Registry Editor patch P-06 and Scheduled Tasks patch P-07 (PENDING), the parked fail-state, and Stage 1 gameplay.

### Requirement 19: Player-facing text lives in string tables

**User Story:** As the author, I want every line the player reads in one place per language, so that I can edit and translate the text without touching the code.

#### Acceptance Criteria

1. THE narration, banner titles, tracker goals, hint tiers, bark lines and generic fallback barks SHALL be stored in one string table file per language under `src/game/stage2/text/`, starting with `en.json`.
2. THE objective and bark definitions SHALL refer to text only by key and SHALL hold structure only: ids, predicates, dependencies and bark triggers.
3. A line MAY contain `{placeholders}` for names that come from the story file, and THE values SHALL be read from the story data, so the text follows the data.
4. THE tests SHALL fail, naming the key and the rule, WHEN a key used in code is missing from `en.json`, WHEN `en.json` has a key no code uses, WHEN an item lacks a goal or one of its three hint tiers, WHEN hint tier 1 or 2 contains command syntax, or WHEN a bark uses the word correct, wrong or incorrect, or WHEN hint tier 1 names no app or area or names a command.
5. THE project SHALL keep one source of truth for the text. Any readable copy SHALL be generated from the string table.
