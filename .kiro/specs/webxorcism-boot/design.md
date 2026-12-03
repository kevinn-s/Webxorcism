# Design Document: webxorcism-boot

Moved from `webxorcism-stage2` design.md ("Boot state machine") on 2 Dec. Built on 3 Dec; see "As built", which replaces the sketch below where they differ.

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

## As built (3 Dec)

Author's decisions (3 Dec): keys, not scene hotspots; the loop follows the end of Stage 1; text screens in the style of the era; the beep comes later.

- **Flow.** `off` (dark screen, key legend) → P powers on → `f8-prompt` ("Press F8 for Advanced Boot Options", 3 s). On the first power-on F8 does nothing → `cursed-logo` (the author's distorted art, 4.5 s, with the beep hook) → `hang` (black, "Hold [P] to force the shutdown" with a bar) → P held 5 s → `off`, attempt 1. On a later power-on F8 opens `menu` (Advanced Options): **Safe Mode (Offline / Minimal Services)** → `safe-logo` (the clean art, 4 s) → `ready` in Safe Mode; any other choice → `cursed-logo` and the hang again. Without F8 every boot hangs.
- **Keys:** P power, L LAN cable, F8, Up/Down, Enter. The machine will not power on while the cable is in ("The LAN cable is still plugged in."), so the host is always isolated first and `s2-isolate` cannot be lost.
- **The sim** changes only through `power/on`, `power/off`, `net/set-lan` and `boot`. The objectives `s2-isolate` (LAN out at power-on) and `s2-safe-mode` complete from play. The attempt count is saved (`stage2:boot-attempt`), so a reload keeps F8 working; a reload during the hang comes back in the hang.
- **When it runs:** while `stage1:complete` is set and the machine is not up. The end of the haunting (the QTA power-off) hands over on the dark screen; the Stage 1 input block lets go of the keys after its fade. A jump to `s2-isolate` lands there too: that checkpoint now has no sim actions (machine off, cable in), and its old actions moved to `s2-safe-mode`, whose log is the whole loop.
- **The desktop reloads** behind the Safe Mode logo (the disk is saved first), so nothing of the wiped Stage 1 desktop survives: the Start button is back, the wallpaper is the black Safe Mode one. `main.ts` keeps the current desktop host in one place and applies a stage jump's checkpoint once, not on every load.
- **Screen:** an overlay inside `#screen` (z-index 60, above the Stage 1 layers). It swallows the pointer and every key while up, on the page and on the desktop's document. The logos are scaled to fit the 4:3 glass; both are black around the art, so no bars show. Text: `src/game/boot/text/en.json`.
- **Not built:** the POST screen, the 15-second fatal timeout of the original sketch (nothing loads slowly here), the four-corner "Safe Mode" label, the beep's sound.
