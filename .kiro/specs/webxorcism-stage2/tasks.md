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
  - [ ] 5.1 Types, `evaluate`, latches, dependencies, `reach` on completion
  - [ ] 5.2 Hint tiers: `openHint`, `idleItems`
  - [x] 5.3 Objective definitions as structure only in `src/game/stage2/objectives.ts` (ids, kinds, predicates, dependencies, watched selectors and paths, text keys), types in `src/core/objectives/types.ts`. All player-facing text is in `src/game/stage2/text/en.json`, found by key, with `{placeholders}` filled from the story (`text/params.ts`). Decision 22. Done ahead of the engine; 5.1 and 5.2 remain
  - [ ] 5.4 Properties S2-P1 to S2-P5 (engine). The text rules are already tested in `tests/game/stage2-text.test.ts`: every key used exists, no unused key, three hint tiers per item, no command syntax in tiers 1 and 2, no banned word in a bark; each failure names the key and the rule
  - [ ] 5.5 Ask P4 (tier 3 gives the exact answer, on request only) before the tier 3 lines are final. They are drafted in `en.json`

- [ ] 6. Bark engine
  - [ ] 6.1 `planBark`, `BarkQueue`, generic fallbacks
  - [x] 6.2 Bark triggers as structure only in `src/game/stage2/barks.ts` (action, records, detail, outcome, key; generic and neutral fallbacks). The lines are in `text/en.json` under `bark.*`. Done ahead of the planner; 6.1 remains
  - [ ] 6.3 Property S2-P6 (queue bounds). S2-P7 (banned words) is already tested in `tests/game/stage2-text.test.ts` over every `bark.*` line

- [ ] 7. HUD overlay, STOP AND REPORT
  - [ ] 7.1 Ask P2 (banner dismissal) and, if still open, P3 (tracker star icon). Build the banner skin slot with plain text; the author supplies the skin later
  - [ ] 7.2 `src/core/hud-layout.ts` and property S2-P8 including 440x320; `fourThree` branch marked untested
  - [ ] 7.3 Fonts: download Crimson Pro `.woff2` and licence to `assets/fonts/crimson-pro/`, `@font-face`, notices file
  - [ ] 7.4 Add the CSP meta tag from the core design with `font-src 'self'`; verify no `securitypolicyviolation` in the console before committing
  - [ ] 7.5 `src/hud/`: narration and bark subtitles, banner, tracker, hint action, reduced motion, `aria-live`, focus, contrast check
  - [ ] 7.6 e2e `tools/e2e-hud.mjs` at 1920x1080, 1366x768 and 440x320: HUD never intersects the screen rect, pointer clicks reach the desktop, the hint action opens one tier

- [ ] 8. Boot state machine (pure, unwired)
  - [ ] 8.1 `src/core/boot.ts` per `design.md`
  - [ ] 8.2 Properties S2-P9 and S2-P10, plus Core Property 44
  - [ ] 8.3 Do not import it in `src/main.ts`

- [ ] 9. Stage 2 Terminal commands
  - [ ] 9.1 Ask P6 (error prefix, `C:\` paths, process names, file times)
  - [ ] 9.2 Share one command registry across Terminal windows and expose it on `sys.terminal`
  - [ ] 9.3 Add `cp`, `tail`, `wc`, `find` (with `-mtime`) to the core built-ins where Stage 2 needs them (Core Req 10.5)
  - [ ] 9.4 Game module `src/game/stage2/module.ts` with the commands of Req 14; each through `simStep`
  - [ ] 9.5 Discoveries recorded from command output; hash, zip extract and `mysql` subset

- [ ] 10. Move app state into GameState
  - [ ] 10.1 Event Viewer: real events from the story file, `expectedRecordIds`, pins through `sys.game`
  - [ ] 10.2 Forensic Viewer: tags, custody, staged clean versions, inspected tabs through `sys.game`; no bulk tagging
  - [ ] 10.3 Log Viewer: flags through `sys.game` (one flag per action)
  - [ ] 10.4 Netpanel: store as the network slice
  - [ ] 10.5 Barks fire from these actions

- [ ] 11. Phases end to end, one at a time, each with a scenario in `tests/stages/`
  - [ ] 11a. Phase 2 (`s2-timeline`, `s2-origin`, `s2-persistence`, `s2-salvage`), STOP AND REPORT
  - [ ] 11b. Phase 3 (`s2-eradicate`, `s2-restore`), STOP AND REPORT. Ask P7 first
  - [ ] 11c. Phase 4 (`s2-recover`), STOP AND REPORT
  - [ ] 11d. Phase 5 (`s2-close`, Incident Report app), STOP AND REPORT

- [ ] 12. Close the spec
  - [ ] 12.1 Update this spec to match what was built; list remaining open items
  - [ ] 12.2 `npm run check`, `npm run build && npm run e2e`, all scenarios green
