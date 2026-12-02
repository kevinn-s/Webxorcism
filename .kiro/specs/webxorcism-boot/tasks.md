# Implementation Plan: webxorcism-boot

Deferred (2 Dec). Moved from `webxorcism-stage2` increment 8. Start when the first boot screen exists.

- [ ] 1. Boot state machine (pure, unwired)
  - [ ] 1.1 `src/core/boot.ts` per `design.md`
  - [ ] 1.2 Properties B-P1 and B-P2, plus Core Property 44
  - [ ] 1.3 Do not import it in `src/main.ts` until its first screen exists
- [ ] 2. Screens and wiring (needs the author's boot screens)
  - [ ] 2.1 A thin adapter that renders the states and issues the sim actions `power/on`, `power/off` and `boot`
  - [ ] 2.2 Wire it in `src/main.ts`, keep `skipPost` true until the POST screen exists
  - [ ] 2.3 A stage scenario that plays Phase 1 from `s2-isolate` and reaches `s2-safe-mode` from real input
