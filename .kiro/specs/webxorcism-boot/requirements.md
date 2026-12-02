# Requirements Document: webxorcism-boot

## Introduction

The boot sequence of the SeraOS machine: power-on prompt, POST, loading, ready and the fatal screen (Core Req 8.4 to 8.6), and the Stage 2 boot loop (the F8 prompt, the distorted logo and hang, the power-button hold, the F8 menu and Safe Mode, docs/game-plot.md Stage 2 Phase 1).

This spec was split out of `webxorcism-stage2`, where it was Requirement 11 and increment 8 (user decision, 2 Dec). It is **deferred**: Stage 2 starts from the Safe Mode checkpoint (`s2-safe-mode`), so nothing consumes the machine yet, and the boot screens do not exist. Work starts when the author supplies the first boot screen.

The requirements below are moved unchanged from `webxorcism-stage2` Requirement 11, except that acceptance criterion 9 is new: it records what has to happen when the machine is wired in.

## Glossary

- **Boot state machine**: a pure module of states, events and transitions that decides what the machine shows while it starts.
- **Attempt**: one power-on of the machine in Stage 2. The first normal boot hangs; the player then holds the power button and tries again.
- **Boot mode**: `normal` or `safe`, stored in the sim (`SimState.bootMode`) once the machine reaches ready.

## Requirements

### Requirement 1: Boot state machine (logic first)

**User Story:** As a developer, I want the boot logic tested before the boot screens exist.

#### Acceptance Criteria

1. THE boot state machine SHALL be a pure module with states, events and transitions, and no DOM.
2. THE machine SHALL cover: power-on prompt, POST (skipped when `skipPost` is true), loading, ready, and fatal.
3. WHEN the machine has been in loading for 15 seconds without the ready event, THE machine SHALL move to fatal (Core Req 8.4, 8.6).
4. THE machine SHALL cover the Stage 2 states: F8 prompt, distorted logo, hang, power hold, F8 menu and Safe Mode loading.
5. ON the first power-on of Stage 2, THE F8 prompt SHALL pass without effect and the machine SHALL reach distorted logo and then hang (approved, `webxorcism-stage2` decision 26).
6. WHEN the power button is held for at least 5 seconds in hang, THE machine SHALL return to off with the attempt counter increased.
7. ON the next power-on, WHEN F8 is pressed in the prompt and Safe Mode is chosen in the F8 menu, THE machine SHALL reach ready with boot mode `safe`.
8. THE project SHALL NOT wire the machine into `src/main.ts` until its first screen exists, and SHALL keep `skipPost` true until the POST screen exists.
9. WHEN the machine is wired in, IT SHALL drive the sim through the existing named actions (`power/on`, `power/off`, `boot`), so the Stage 2 objectives `s2-isolate` and `s2-safe-mode` complete from real play instead of from their checkpoint.
