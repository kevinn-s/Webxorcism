# Design Document: webxorcism-boot

Moved from `webxorcism-stage2` design.md ("Boot state machine") on 2 Dec. Deferred: nothing is built yet.

## Where it fits

- Stage 2 starts from the `s2-safe-mode` checkpoint. That checkpoint applies the sim actions the boot loop would produce (`net/set-lan` unplugged, `power/on`, `power/off`, `power/on`, `boot safe`), and the objective engine completes `s2-isolate` and `s2-safe-mode` because their checkpoint is reached. When this machine is wired in, it issues the same actions from real input, and those two objectives complete from their predicates instead.
- The title sequence (`src/scene/intro.ts`, the author's work) runs before the scene mounts. The boot screens follow it; their order relative to the intro is decided when the screens exist.
- The core design Component 12 names the phases `off, post, splash, desktop, shutdown, halted, panic`. This module uses `prompt` (new), `post`, `loading` (= splash), `ready` (= desktop) and `fatal` (= panic). The core design is updated when the module lands.

## Module (`src/core/boot.ts`, pure)

```ts
type BootState =
  | { s: 'off'; attempt: number }
  | { s: 'prompt' } | { s: 'post' }
  | { s: 'f8-prompt'; attempt: number }
  | { s: 'loading'; since: number; mode: 'normal' | 'safe' }
  | { s: 'distorted'; } | { s: 'hang'; holdStart: number | null }
  | { s: 'f8-menu' } | { s: 'ready'; mode: 'normal' | 'safe' } | { s: 'fatal'; reason: string };
type BootEvent =
  | { t: 'power-on' } | { t: 'prompt-done' } | { t: 'post-done' } | { t: 'f8-pressed' } | { t: 'f8-window-closed' }
  | { t: 'menu-choose'; mode: 'normal' | 'safe' } | { t: 'distort-done' } | { t: 'power-hold'; ms: number }
  | { t: 'desktop-ready' } | { t: 'tick'; now: number };
function bootStep(s: BootState, ev: BootEvent, cfg: { skipPost: boolean; stage2: boolean }, now: number): BootState;
```

- Stage 1 path: `off → prompt → post (skipped if skipPost) → loading → ready`.
- Stage 2 attempt 1: `... → f8-prompt` (F8 ignored) `→ distorted → hang`; `power-hold` with `ms >= 5000` → `off` with `attempt + 1`.
- Stage 2 attempt 2: `f8-prompt` with `f8-pressed` → `f8-menu`; `menu-choose safe` → `loading(safe)` → `ready(safe)`. `menu-choose normal` → `distorted → hang`.
- `tick` in `loading` with `now - since >= 15000` → `fatal`.
- The machine returns a new state and nothing else. A thin adapter (not built here) turns `distorted` and `hang` into screens later, and maps transitions to sim actions (`power/on` on `power-on`, `power/off` on a long hold, `boot` on reaching `ready`).

## Properties (moved from `webxorcism-stage2`)

- **B-P1 Boot machine closure** (was S2-P9): from any event sequence, the state is a valid `BootState`; `ready` is reachable only through `loading`; a `loading` of 15 s or more without `desktop-ready` ends in `fatal`; with `skipPost` the `post` state is never entered.
- **B-P2 Boot Stage 2 flow** (was S2-P10): attempt 1 with `f8-pressed` still reaches `hang`; after a hold of at least 5000 ms and a second power-on, `f8-pressed` then `menu-choose safe` reaches `ready` with mode `safe`.
- **Core Property 44** (Boot FSM closure) is satisfied by B-P1 once the core phase names are mapped.

## Open items

1. The first boot screen and its art (the author's). Until then the machine is not wired in (Requirement 1.8).
2. The order of the intro title sequence and the boot screens.
3. How the scene hotspots (LAN cable, power cord, power button) reach the machine; they belong to the hotspot work of the core spec (M8).
