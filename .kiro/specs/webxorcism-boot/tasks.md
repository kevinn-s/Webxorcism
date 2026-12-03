# Implementation Plan: webxorcism-boot

Deferred (2 Dec). Moved from `webxorcism-stage2` increment 8. Started 3 Dec, when the author supplied the boot screens (`assets/boot/normal/seraos_startup_screen.png`, `assets/boot/cursed/seraos_startup_screen_cursed.png`).

- [x] 1. Boot state machine (pure)
  - [x] 1.1 `src/core/boot.ts`: keys and time in, effects out (see design.md "As built")
  - [x] 1.2 B-P1 (closure, fast-check) and the Stage 2 flow (B-P2) in `tests/core/boot.test.ts`, mutation-checked
- [x] 2. Screens and wiring
  - [x] 2.1 `src/game/boot/boot-runtime.ts` turns the effects into the sim actions `power/on`, `power/off`, `net/set-lan`, `boot`; `src/hud/boot-screen.ts` draws the screens; text in `src/game/boot/text/en.json`
  - [x] 2.2 Wired in `src/main.ts`; active after Stage 1 until the machine is up. `skipPost` is unchanged (there is no POST screen)
  - [x] 2.3 Scenario `tests/stages/s2-boot.scenario.mjs` plays Phase 1 from `s2-isolate` with the keys; `s1-lockout` checks the hand-over from the end of Stage 1
- [ ] 3. Open (author)
  - [ ] The beep with the distorted logo: `beep()` in `src/game/boot/boot-start.ts` is silent until the sound file exists
  - [ ] Scene hotspots for the cable and the power button (keys for now, author's decision 3 Dec)
  - [ ] A boot for Stage 1 itself (a normal run still starts on the Stage 2 seed)
