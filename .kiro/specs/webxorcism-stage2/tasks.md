# Implementation Plan: webxorcism-stage2

Each increment ends with `npm run check` green. Stop and report after increments 1, 4 and 7, and at the end of each Stage 2 phase (11a to 11d). If a requirement conflicts with the code or the plot, ask instead of choosing.

Pending decisions to ask before the increment that needs them are in `design.md` (P2 to P8; P1 is withdrawn because the SMS briefing is Stage 1 only).

- [x] 1. Spec
  - [x] 1.1 Requirements, design, content and tasks written with the approved decisions
  - [x] 1.2 Add `font-src 'self'` to the CSP in the core design
  - [x] 1.3 Banner, tracker and SMS decisions recorded (decisions 11 to 13)
  - [x] 1.4 User approves the spec (decisions 14 to 18; plot Phase 3 updated for two macro documents)

- [x] 2. Core runtime minimum (Core Req 8.1 to 8.3, 9)
  - [x] 2.1 `src/core/bus.ts` EventBus (snapshot delivery, error isolation, depth cap 32); tests for Core Properties 23, 24 and S11
  - [x] 2.2 `src/core/store.ts` Store with `subscribe` and `select`; `src/core/game-state.ts` with the stage slice from the design
  - [x] 2.3 `src/core/save.ts` encode, decode, migrate, autosave; Core Properties 45 and 46
  - [x] 2.4 `src/bridge/game-bridge.ts` publishes `sys.game` (selectors, `dispatch`, `subscribe`); `src/core/game-actions.ts` validates and applies one-record actions. Apps are not wired yet (increment 10), so they keep their window-local state
  - [x] 2.5 Wire the bridge in `src/main.ts` after the desktop is ready (`src/bridge/host.ts`). `skipPost` defaults to true. e2e: `tools/e2e-game-bridge.mjs` (`npm run e2e:game-bridge`)

- [x] 3. Checkpoints (Core Req 13)
  - [x] 3.1 `src/core/checkpoint.ts` and `src/game/checkpoints.ts`; Core Properties 49 to 54 (`tests/core/checkpoint.prop.test.ts`)
  - [x] 3.2 Apply P-03 (database and settings key rename, `db` query parameter) and log it in `vendor/UPSTREAM.md` and `vendor/patches/P-03-storage-names.patch`
  - [x] 3.3 `src/scene/stage.ts` (`?stage=`, stage storage, `window.__webxorcism` in stage mode only), `src/bridge/checkpoint-desktop.ts` (files through PosixFs, open windows), `npm run stage`, `npm run test:stage`, `npm run e2e:stage-prod` (S17)
  - [x] 3.4 Start checkpoint `s2-safe-mode` with the end-of-Stage-1 facts as flags; one checkpoint per objective. Their `game` and `sim` deltas are added by the increments that create that state (4, 11a to 11d); the scenario coverage rule catches a missing delta
  - [x] 3.5 Scenario `tests/stages/s2-safe-mode.scenario.mjs`: facts, stage storage isolation, clean re-jump (Core Req 13.8, S16, S18)

- [x] 4. Sim slice for Stage 2 (M6 subset), STOP AND REPORT
  - [x] 4.1 `src/core/sim/` model (`model.ts`), actions and validation (`actions.ts`), `simStep` and the default reducer (`step.ts`), selectors (`select.ts`, `core/selectors.ts`), `applySim` and `createSimKernel` (`kernel.ts`), and the events `sim:changed` and `sim:denied`
  - [x] 4.2 Slices: boot mode and power, links, processes, services, scheduled tasks, registry, accounts, `hosts`, firewall and rules, event logs, drives, shadow copies, malware binaries, damage list. The sim is part of `GameState`; a save keeps `simLog` (save v4) and rebuilds the sim by replay
  - [x] 4.3 Network direction of truth: the sim slice owns it, with the same rules as the panel's store (a test keeps `portOpenWhenConnected` equal to `isTrafficAllowed`). The panel store is wired to the slice in increment 10
  - [x] 4.4 One story file in `apps/story/` (shared by the apps in the iframe and the game layer), typed through `src/game/stage2/story.ts`. The `STORY` constants of the Event Viewer, Forensic Viewer and Log Viewer are built from it. The netpanel placeholder data stays until increment 10
  - [x] 4.5 Safe Mode starts no autostart (Core Req 14.5); determinism and fixture consistency tests (S2-P11, S2-P12): `tests/core/sim.test.ts`, `tests/game/stage2-story.test.ts`
  - [x] 4.6 Names approved (decisions 19 and 20). The seed: planted files and the poisoned `hosts` file in the `s2-isolate` checkpoint, evidence nodes for the four planted files, sim seed in `src/game/stage2/sim-seed.ts`. The Triage folder is not seeded: the player creates it

- [ ] 5. Objective engine (pure)
  - [x] 5.1 `src/core/objectives/engine.ts`: `evaluate` (latches, dependencies, `reach` on completion, a reached checkpoint completes its objectives), `itemStatus`, `pendingIntro`, `markIntroduced`; `bind.ts` runs it after every store update and `main.ts` binds it. Live check: `tests/stages/s2-timeline.scenario.mjs`
  - [x] 5.2 `src/core/objectives/hints.ts`: `openHint` (one tier, open items only), `openedHintKeys`, `idleItems`, `refreshActivity`, `IDLE_HINT_MS`
  - [x] 5.3 Objective definitions as structure only in `src/game/stage2/objectives.ts` (ids, kinds, predicates, dependencies, watched selectors and paths, text keys), types in `src/core/objectives/types.ts`. All player-facing text is in `src/game/stage2/text/en.json`, found by key, with `{placeholders}` filled from the story (`text/params.ts`). Decision 22. Done ahead of the engine; 5.1 and 5.2 remain
  - [x] 5.4 Properties S2-P1 to S2-P5 and the engine tests in `tests/core/objectives.test.ts`, including a full scripted playthrough of all ten objectives. The text rules are in `tests/game/stage2-text.test.ts`: every key used exists, no unused key, three hint tiers per item, tier 1 names an app or area and no command, no command syntax in tiers 1 and 2, no banned word (correct, wrong, incorrect) in a bark, a fallback test with a partial in-memory table; each failure names the key and the rule
  - [x] 5.5 Tier 3 gives the exact answer on request only (decision 23). Terminal items (`pe-1,2,3,4,5,6`, `er-1..7`, `re-1,3,4,5,6,7`, `rc-2,3,6`) show the full literal command line in a `$ ...` code span, with names and paths drawn from the story (decision 24). `tests/game/stage2-text.test.ts` runs every `$ ...` line through the real Terminal tokenizer and parser and checks it parses, the command exists (core built-in or the Stage 2 manifest `src/game/stage2/terminal-commands.ts`), and every flag is one the command accepts. The author reads the lines with `npm run text:export`

- [x] 6. Bark engine
  - [x] 6.1 `src/core/barks/`: `planBark` (pure, outcome and key for a judgement), `createBarkQueue` (dedupe, rate limit, one pending, narration gate, neutral rotation), generic fallbacks. Wired by `src/game/stage2/bark-runtime.ts` (bark index, expected pins, event mapping, `createBarkController`); the HUD polls it in increment 7
  - [x] 6.2 Bark triggers as structure only in `src/game/stage2/barks.ts` (action, records, detail, outcome, key; generic and neutral fallbacks). The lines are in `text/en.json` under `bark.*`
  - [x] 6.3 Property S2-P6 (queue bounds) in `tests/core/barks.test.ts`; S2-P7 (banned words) in `tests/game/stage2-text.test.ts` over every `bark.*` line

- [x] 7. HUD overlay, STOP AND REPORT
  - [x] 7.1 Banner dismisses itself after `BANNER_MS = 4000` (decision 14); tracker header is text only, no icon (decision 15); the banner shows the title only in the `data-slot="banner-skin"` slot, no label, badge or logo (decision 12)
  - [x] 7.2 `src/core/hud-layout.ts` (`computeHudLayout`, one function for both modes) and property S2-P8 in `tests/core/hud-layout.prop.test.ts` (random viewports from 440x320 up, plus a dense grid); the `fourThree` branch exists and is not tested (decision 3)
  - [x] 7.3 Crimson Pro 400 and 600, normal and italic, Latin subset (`@fontsource/crimson-pro` 5.3.0) in `assets/fonts/crimson-pro/` with `OFL.txt`; `@font-face` in `src/hud/hud.css`; attribution and the full OFL text in `THIRD_PARTY_NOTICES.md`
  - [x] 7.4 CSP meta tag in `index.html` with `font-src 'self'`. `tools/e2e-hud.mjs` records `securitypolicyviolation` events from the first byte and checks there are none after the font has loaded, at all three sizes
  - [x] 7.5 `src/hud/hud-model.ts` (DOM-free: narration, then banner, then tracker; narration blocks barks; hints; idle highlight) and `src/hud/hud.ts` (DOM: `textContent` only, `aria-live` subtitle, keyed rows that keep focus, reduced motion). Started by `src/game/stage2/hud-start.ts` when the desktop is ready. HUD interface words are in `en.json` under `hud.*`. Tests: `tests/hud/hud-model.test.ts`
  - [x] 7.6 `npm run e2e:hud` (`tools/e2e-hud.mjs`) at 1920x1080, 1366x768 and 440x320: the order narration, banner, tracker; boxes inside the viewport, off the screen rect and clear of each other; text wraps inside the tracker; desktop clicks reach the desktop; the hint action opens one tier; a right pin shows a bark; no numeric progress; contrast at least 4.5:1; font and CSP; reduced motion

- [-] 8. Boot state machine: DEFERRED and moved to `.kiro/specs/webxorcism-boot/` (decision 28). Requirement 11 is deferred. Stage 2 starts from the Safe Mode checkpoint, so nothing consumes the machine yet; the tasks live in that spec's `tasks.md`

- [ ] 9. Stage 2 Terminal commands
  - [x] 9.1 P6 answered (decisions 29 to 32): `bash:` prefix; POSIX and `C:\...` paths, mapped with `toPosix`; one web server process, unit `apache2` in `systemctl` and image `httpd.exe` in `tasklist` and the event log, same pid; no file-time setter in Stage 2
  - [x] 9.2 Share one command registry across Terminal windows and expose it on `sys.terminal`
  - [x] 9.3 Add `cp`, `tail`, `wc`, `find` (with `-mtime`) to the core built-ins where Stage 2 needs them (Core Req 10.5)
  - [x] 9.4 Commands of Req 14 in `src/game/stage2/commands/` (not a single `module.ts`), each through `simStep`; sim additions `repair/take-ownership` and the `db` slice
  - [x] 9.5 Discoveries recorded from command output; hash, zip extract and `mysql` subset (see design.md "Increment 9 as built")
  - [ ] Known limitation for 10 and 11: a delete in Explorer bypasses the Terminal's protection of the planted binaries and locked directories (`removeGuarded`). Decide in increment 10 whether Explorer deletes go through `sys.game`.
  - [ ] For 11b: seed `E:/Backups` (`web_clean_12nov.zip` in the archive format, `backup.log` with its hash, `db_clean.sql`) when the backup drive is connected.

- [ ] 10. Move app state into GameState
  - [x] 10.1 Event Viewer: real events from the story file, pins through `sys.game` (the app restores its pins from the game state)
  - [x] 10.2 Forensic Viewer: tags, custody, staged clean versions, inspected tabs, the disk source and custody notes through `sys.game`, one record per action; the window reads them back when it opens
  - [x] 10.3 Log Viewer: flags through `sys.game` (one flag per action)
  - [x] 10.4 Netpanel: `src/bridge/netpanel.ts` keeps the panel and `sim.network` in step both ways; opening a backdoor rule's Properties records its port discovery
  - [x] 10.5 Barks fire from these actions (the bridge announces every dispatched action)

- [x] 11. Phases end to end. `tests/game/stage2-solve.test.ts` plays all of Stage 2 through the objective engine by following the tier 3 hints; `s2-files` and `s2-report` check the bridges in the browser
  - Built for it: `src/bridge/fs-watch.ts` (the `watch` facts), `backup-drive.ts` (the backup set appears when E: is connected), `hosts-watch.ts` (editing the hosts file changes `sim.hosts`), `cred-watch.ts` (item rc-5), `incident-report.ts` (the report app), the `cat` guard (item pe-6), the recovered site routing and the `web:verified` check (item cl-2). Hints re-3 and re-5 now name the file server's folder too.
  - Old plan, kept for the record:
  - [ ] 11a. Phase 2 (`s2-timeline`, `s2-origin`, `s2-persistence`, `s2-salvage`), STOP AND REPORT
  - [ ] 11b. Phase 3 (`s2-eradicate`, `s2-restore`), STOP AND REPORT. Ask P7 first
  - [ ] 11c. Phase 4 (`s2-recover`), STOP AND REPORT
    - [x] Done in increment 9: rc-3 (`backup@%` absent from `sim.db.accounts`), rc-4 (root and `wpuser` rotated, admin login rotated) and the clean-dump part of rc-2 (`db_clean.sql` in `sim.db.imports`) read the db slice; `audit:netstat-clean` (rc-6) is recorded by `netstat`. Their stand-in ids are removed.
    - [ ] Still to do in 11c, with the user: rc-2 also says the import removes the rogue WordPress admin and restores the edited post. That needs a `wp_users` / `wp_posts` model with the rogue admin's name and the edited post names, which are not defined yet (ASK BEFORE 11c). Today `wpUsers` holds only `admin`.
    - [ ] Still a stand-in: `cred:wp-config-keys-rotated` (rc-5). The predicate should read all eight keys and the database password line in `wp-config.php` differ from the originals (a `watch` hash of the file, or a parsed copy).
    - [ ] Wire the app-recorded id: `source:local-disk-c` (sa-1, recorded by the Forensic Viewer in increment 10).
  - [ ] 11d. Phase 5 (`s2-close`, Incident Report app), STOP AND REPORT
    - [ ] Replace the stand-in `web:verified` (item cl-2) with a predicate over the sim web server (`siteHealth()`: no 404 page and no injected page) plus a record that the Browser requested the home page after the recovery. The sim has no web slice yet (design.md "Shared contract: simulated system model", `SimWebServer`).

- [ ] Stage 1 items recorded here (not part of this spec's completion)
  - [ ] Settable file times (decision 32, Core Open Question 15). Stage 1 step 11 (`touch -r` timestomping) and step 17 (`find -mtime`) need file modification times the story can set. The upstream volume has no public setter: `write` always stamps the current time; only `copy` and `move` keep the original. Needs a small numbered vendor patch (a `setTimes` on `VirtualFileSystem`) and a `touch -r` in the core Terminal. Stage 2 does not need it.

- [ ] 12. Close the spec
  - [ ] 12.1 Update this spec to match what was built; list remaining open items
  - [ ] 12.2 `npm run check`, `npm run build && npm run e2e`, all scenarios green
  - [ ] 12.3 Check the production bundle size before deploy. The objective predicates pull the evidence image
        (`apps/forensics/data/evidence.js`) into the main chunk through `salvage.ts`, and the string tables and
        story file add weight. If the chunk is too large, generate the salvage sets at build time or split the
        story data out of the main chunk. Deferred per the user's note; do not optimize before then.
