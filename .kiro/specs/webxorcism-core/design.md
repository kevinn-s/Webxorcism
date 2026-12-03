# Design Document: webxorcism-core

## Overview

WEBXORCISM is a browser game set inside a fictional late-90s workstation. The player sits in front of a dark, late-night office monitor (a pre-rendered 1920×1080 backdrop made by the project author). Inside the monitor's glass, a live DOM desktop runs. The long-term identity of that desktop is **SeraOS**, a fictional hybrid workstation/web-server OS with a Win98-style GUI and a Bash-style terminal app named **Terminal**. The story played on it is in `docs/game-plot.md`; the apps it needs are listed in "Application inventory" below.

This spec changes the base of the desktop. Instead of building our own window manager, taskbar, Start Menu, filesystem and editor, we vendor the open-source project [wieslawsoltes/Win98](https://github.com/wieslawsoltes/Win98) (MIT code, "Sera Workserver 2002 Browser Desktop contributors") whole, as the Win98 "semi-emulator" base. The first goal is narrow: the forked desktop must run correctly inside the WEBXORCISM project, embedded in the monitor scene, with its own tests still passing. This is milestone M1 (see Milestones): the Sera Workserver 2002 DOM appears inside the monitor screen on the backdrop and responds correctly to the pointer, before any other feature is built. Rebranding to SeraOS (strings, icons, font) and trimming unused upstream packages are deferred to later specs. This spec only reserves a seam for them.

The monitor's screen in the backdrop is a flat, front-facing, axis-aligned rectangle (measured at x 433..1529, y 166..992 in image pixels, identical in every backdrop). The 800×600 desktop is therefore placed on it with a uniform 2D scale only; no perspective warp is needed. The backdrop itself is game state: eight variants (two light levels × four blood variants) are selected through `GameState.scene.backdrop` and swapped with a crossfade. Which backdrop is shown when, and in what order, is decided by the later game spec.

On top of the vendored desktop we build the Kiro-authored modules that are the project's own work: the Terminal app (lexer, parser, executor, command registry) operating on the upstream virtual volume through a POSIX path adapter; a typed `GameState` store and `EventBus`; a procedural Web Audio controller (CRT hum, clicks, 800 Hz beep, HDD seeks); the monitor `SceneLayout` with scale-fit math, pointer remapping and the backdrop manager; the boot sequence; and a `GameModule` extension point for the future puzzle layer. New code is TypeScript built with Vite; vendored code stays plain JavaScript ES modules, served as-is. Everything our code needs from upstream goes through a typed `DesktopHost` bridge (`.d.ts` declarations plus a thin wrapper), so we register apps through the host contract instead of editing upstream internals.

### Key decisions

| Decision | Choice | Reason |
|---|---|---|
| How to bring upstream in | Vendored copy in `vendor/win98/`, imported as one unmodified commit, pinned SHA in `vendor/UPSTREAM.md` | Judges can clone without submodule steps; the import commit separates pre-existing work from Kiro-built work; patches stay reviewable as later commits. |
| Upstream edits | Small numbered patches, each listed in `vendor/UPSTREAM.md` and exported to `vendor/patches/` | Keeps the fork close to upstream and re-appliable on an upstream update. |
| Build | Vite for dev and production; upstream `serve.mjs` / `build-pages.mjs` kept untouched for standalone upstream runs only | One pipeline for TS, SCSS and vendored JS, one `base` setting for GitHub Pages. |
| Styling | Upstream `classic.css` + package CSS; our scene styles in SCSS. **98.css and Tailwind are dropped.** | Upstream already ships complete Win98 chrome; a second Win98 stylesheet or a CSS reset would conflict with it. |
| Window manager, desktop, taskbar, Start Menu, filesystem, editor | Upstream `window-manager`, `shell`, `core` volume, `accessories` Notepad | They exist, are tested upstream, and the user wants to edit the fork rather than rebuild it. |
| Scene render model | Scale-only: the scene is contain-fitted to the browser viewport, the 800×600 OS is contain-fitted into the measured screen rectangle; both are CSS `transform: scale()` with `transform-origin: 0 0` | The screen in every backdrop is a flat, axis-aligned ~4:3 rectangle, so a perspective warp adds risk without visual benefit. |
| Pointer correctness under scale | Affine `PointerRemap` shim scoped to `#os-root` (primary); `flat` mode (fallback). CSS `zoom` and a window-manager drag patch are rejected (see Component 10) | The shim fixes every upstream coordinate site at once; with a pure scale its map is exact. |
| Backdrops | User-made PNGs in `assets/background/` (originals kept); a manifest maps typed `BackdropKey`s to files; a build script emits AVIF/WebP plus PNG fallback | File names do not leak into code; ~3 MB PNGs are too heavy to serve as-is. |
| Audio | Our own `AudioController` for the scene and terminal sounds; upstream `sys.sound` and media engine left untouched | Our recipes and rate limiting are new, pure-planned and testable; both share upstream's `muted`/`volume` settings. |
| Rebrand, asset replacement, package trimming | Deferred | User asked to "make sure it works first". |
| CRT effects (scanlines, vignette, glow, flicker) | Deferred; an empty `#crt-slot` layer is kept in the scene markup | Not needed for M1; the slot lets the overlay be added later without restructuring the scene. |
| Backdrop order and preloading policy | Deferred to the game spec; this spec only offers `setBackdrop(key)` and `preloadBackdrop(key)` | The order in which backdrops appear changes throughout the game, so the core makes no assumption about it. |
| Game apps | Listed in "Application inventory": each app is Reuse, Extend (numbered vendor patch or provider seam) or Build; internals go to per-app specs | The walkthrough in `docs/game-plot.md` decides which tools the player needs; this spec fixes only the list, the data each app reads and the shared model. |
| Simulated system state | One pure model in `src/core/sim/`, changed only through named actions; all logs and rows generated from one story file | Several apps show the same facts (a process, a timestamp, a port), so they must read one source that cannot drift. |

## Decision update: desktop is loaded in an iframe (supersedes earlier sections)

A prototype and the M1 end-to-end check (`tools/e2e-m1.mjs`) showed that loading the unmodified vendored desktop in a scaled `<iframe>` works with no extra code. Window drag moved exactly the requested distance, the Start Menu opened from real clicks, and there were no page errors at 1920x1080, 1366x768 and 1280x1024. Where this section conflicts with later sections, this section wins.

- **Removed:** the PointerRemap shim and its self-test, the patch for finding page elements inside `#os-root` (P-01), and the patch that keeps toasts and the screensaver inside the screen (P-04). The iframe already confines the desktop's `position: fixed` and `100vh` CSS.
- **Render modes:** `scaled` only. The `flat` fallback is no longer needed.
- **Vendored desktop:** unmodified, served at `/desktop/` by `tools/win98-static.ts` (dev, preview, and a copy on build). The outer page reaches it through `iframe.contentWindow.win98` (same origin).
- **Still open for later milestones:** the extension hook that registers Terminal before the Start Menu is built (P-02), and renaming the IndexedDB and settings keys (P-03). Both are small patches to be logged in `vendor/UPSTREAM.md`.
- **Costs accepted:** keyboard focus moves between the outer page and the iframe, and any overlay (CRT, game effects) lives in the outer page above the iframe.

## Checkpoints (player save points and developer stage jumps)

One data type, two uses. A **checkpoint** is a named point in the walkthrough (for example `intro`, `first-haunting`) described as plain data: which backdrop is showing, which story flags are set, which files exist, which windows are open. The story content itself belongs to the later game spec. This section only defines the mechanism, so each part of the game can be reached in seconds instead of by playing for minutes.

| Use | Who | What happens |
|---|---|---|
| **Player checkpoint** | Player | When a story beat finishes, game code calls `reach(id)`. The id is saved in the flag `core:checkpoint` and the save is written immediately. The title screen shows "Continue (chapter title)", and a "Restart from checkpoint" action re-applies the checkpoint if the player gets stuck. |
| **Stage jump** | Developer | `?stage=<id>` in the URL, or `npm run stage -- <id>`, starts the game already at that checkpoint. Only enabled in dev builds. |
| **Stage scenario** | Developer, CI | A scripted browser test jumps to a checkpoint, performs the steps of that part, and checks the result. `npm run test:stage -- <id>` runs one part. |

### Data model (`src/core/checkpoint.ts`, pure and DOM-free)

```typescript
export type CheckpointId = string;                 // /^[a-z0-9]+(-[a-z0-9]+)*$/

export interface CheckpointDef {
  id: CheckpointId;
  order: number;                                   // strictly increasing across the list
  title: string;                                   // shown to the player
  summary: string;                                 // shown by `npm run stage` (one line)
  backdrop?: BackdropKey;                          // omitted = keep the previous checkpoint's value
  cwd?: AbsPath;                                   // omitted = keep the previous value
  flags?: Record<string, FlagValue>;               // delta: added or overridden at this checkpoint
  files?: Record<AbsPath, string>;                 // delta: files written when jumping here
  open?: ReadonlyArray<{ appId: string; args?: Record<string, unknown> }>;   // windows to open (latest only)
}

/** The full state at a checkpoint, produced by folding the deltas of every earlier checkpoint. */
export interface ResolvedCheckpoint {
  id: CheckpointId; title: string;
  backdrop: BackdropKey; cwd: AbsPath;
  flags: Readonly<Record<string, FlagValue>>;      // always includes core:checkpoint = id
  files: Readonly<Record<AbsPath, string>>;
  open: ReadonlyArray<{ appId: string; args?: Record<string, unknown> }>;
}

export function validateCheckpoints(list: readonly CheckpointDef[]): Result<void, CheckpointError[]>;
export function resolveCheckpoint(list: readonly CheckpointDef[], id: CheckpointId): Result<ResolvedCheckpoint, CheckpointError>;
export function applyCheckpoint(state: GameState, cp: ResolvedCheckpoint): GameState;   // jump: replaces flags, backdrop, cwd
export function reach(state: GameState, list: readonly CheckpointDef[], id: CheckpointId): GameState;   // player progress
export function parseStageParam(search: string, enabled: boolean, list: readonly CheckpointDef[]): Result<CheckpointId | null, CheckpointError>;
```

The list lives in `src/game/checkpoints.ts`. In this spec it holds one entry, `desktop` (the M1 state: default backdrop, no flags, no files, no windows open). Each later piece of work adds its own checkpoint in the same change.

### Rules

1. **Jump replaces, it does not merge.** `applyCheckpoint` sets `flags` to exactly the resolved flags, so jumping back to an earlier part removes flags from later parts.
2. **Progress never goes backwards by accident.** `reach(id)` changes `core:checkpoint` only if the new checkpoint's `order` is greater than the current one. "Restart from checkpoint" is a separate, explicit action that calls `applyCheckpoint`.
3. **Stage mode uses its own storage.** With `?stage=`, the save key becomes `webxorcism-stage:save` and the desktop volume uses the IndexedDB database `webxorcism-volume-stage`, so a developer's real playthrough is never overwritten. Each jump starts from an empty stage volume and a deleted stage save, which makes the starting point repeatable. Patch P-03 is extended so the desktop reads the database name from the `db` query parameter of its own URL (default `webxorcism-volume`).
4. **Stage jump order of operations:** parse `?stage` (strict id pattern, looked up in the list, never interpolated into code or selectors), clear stage storage, apply the resolved state to the store, boot the desktop, write the `files` through the `PosixFs` adapter, open the `open` windows, then emit `checkpoint:applied`.
5. **Enabled only in development.** `parseStageParam` returns `null` unless `enabled` is true, and `main.ts` passes `import.meta.env.DEV || import.meta.env.VITE_ENABLE_STAGES === '1'`. A normal production build ignores `?stage=`, so players cannot skip the game by editing the URL.
6. **Test hook.** When stage mode is on, `window.__webxorcism = { store, bus }` is exposed so scenarios can assert on state. It does not exist in production.
7. **Randomness is fixed.** In stage mode, `?seed=<int>` seeds the `Rng` dependency (default `1`), so sound plans and any random story events repeat exactly.

### Commands (`package.json`)

| Command | Behaviour |
|---|---|
| `npm run stage` | Prints every checkpoint as `id  title  summary` in order, then exits. |
| `npm run stage -- first-haunting` | Validates the id (exit code 1 with the list if unknown), starts the Vite dev server and opens `/?stage=first-haunting`. Implemented in `tools/stage.ts`. |
| `npm run test:stage -- first-haunting` | Runs `tests/stages/first-haunting.scenario.ts` against a built preview server. |
| `npm run test:stage` | Runs every scenario in checkpoint order. |

### Stage scenarios (`tests/stages/`)

```typescript
export interface StageScenario {
  checkpoint: CheckpointId;                        // starting point, reached through the same ?stage= jump
  steps: ReadonlyArray<Step>;                      // type in Terminal, click a desktop icon, wait for an event
  expect: (probe: Probe) => void | Promise<void>;  // asserts on window.__webxorcism state and on the desktop DOM
  reaches?: CheckpointId;                          // the checkpoint this part should complete
}
```

A scenario for part N is accepted only if, after its steps, the state **covers** the resolved state of the checkpoint it `reaches`: every flag and file of that checkpoint is present with the same value. This keeps checkpoints from drifting away from real play, which is the main risk of any checkpoint system: if a developer changes how part N works but not the checkpoint for part N+1, the scenario fails.

Scenarios run in Chromium through `playwright-core`, the same way `tools/e2e-m1.mjs` does. Pure checks (Properties below) run in Vitest with no browser.

### Where the files go

- `src/core/checkpoint.ts`: the pure functions above.
- `src/game/checkpoints.ts`: the checkpoint list (the data).
- `src/scene/stage.ts`: reads the URL, applies the jump during boot, exposes the test hook.
- `tools/stage.ts`: the `npm run stage` command.
- `tests/core/checkpoint.prop.test.ts`: property tests.
- `tests/stages/`: scenarios, plus `tools/test-stage.mjs` to run them.

## Application inventory

This section lists every tool the player uses in `docs/game-plot.md` and decides how each one gets onto the vendored desktop. It fixes the list, the kind of work, the data each app reads and the milestone. UI layout, full interfaces and correctness properties of each app belong to a later per-app spec.

Kinds:

- **Reuse**: the upstream app as it is, no patch.
- **Extend**: the upstream app plus a numbered vendor patch that adds a provider seam (see "Provider seam for extended upstream apps" below). Without a provider the app behaves exactly like upstream.
- **Build**: new code in `src/apps/<id>/`, registered through `sys.registerApp`, reading the simulated system model (next section).

Step references: Stage 1 steps are numbered 1 to 26 in the plot. Stage 2 references use the plot's phase numbers (Phase 1, 2.1 to 2.4, Phase 3, 4, 5).

### Desktop apps

| App (id) | Kind | Walkthrough use | Reads from | Milestone |
|---|---|---|---|---|
| Terminal (`terminal`) | Build | Stage 1 steps 9 to 20, 22, 23; Stage 2 2.3, Phase 3, Phase 4 | Volume (through `PosixFs`), sim model (processes, services, tasks, registry, network, web server, MySQL, drives) | M2 (core), M7 and M8 (game commands) |
| Log Viewer (`logviewer`) | Build | Stage 1 steps 4 to 8 | `access.log` on the volume only | M7 |
| Network & Firewall (`netpanel`) | Build | Stage 1 step 3; Stage 2 Phase 1 (LAN status), 2.3, Phase 3 (close ports 1337 and 4444) | Shared network store: adapter, link, firewall, exception rules (becomes the `network` slice of the sim model in M6) | M7 (built ahead) |
| Internet Explorer (`internet`) | Extend (P-08) | Stage 1 steps 2 and 13; Stage 2 Phase 5 (site shows no 404s and no jumpscares) | Sim web server through the web content provider | M7 |
| Task Manager (`taskmanager`) | Extend (P-05) | Stage 1 steps 21 and 24; Stage 2 Safe Mode (no rogue process listed) | Sim processes and CPU/RAM usage | M7 |
| Event Viewer with Incident Timeline (`eventvwr`) | Build | Stage 2 2.1, 2.2 | Sim event logs (Security, System, Application) | M8 |
| Registry Editor (`registry`) | Extend (P-06) | Stage 2 2.3, Phase 3 | Sim registry (Run, IFEO, Boot Execute keys) | M8 |
| Scheduled Tasks (`scheduled`) | Extend (P-07) | Stage 2 2.3, Phase 3 | Sim scheduled tasks | M8 |
| Forensic Viewer (`forensics`) | Build | Stage 2 2.2 (`MZ` check), 2.4, Phase 3 (Shadow Copy comparison, export) | Volume entries incl. deleted files, sim shadow copies (Previous Versions), sim drives (DFIR Toolkit CD-R, `E:`) | M8 |
| Incident Report (`report`) | Build | Stage 2 Phase 5 | Incident Timeline slots, chain-of-custody log | M8 |
| Explorer (`explorer`) | Reuse | Stage 2 Phase 3 and 4 (copy files to and from `E:\Recovered\`) | Volume | M8 |
| Notepad (`notepad`) | Reuse | Stage 2 2.2 (read the `.bat` stager), Phase 3 (clean the `hosts` file), `manifest.txt`; Phase 4 (`wp-config.php`) | Volume | M8 |

Notes per app:

- **Terminal.** The core built-ins of Component 5 stay as they are. Two groups are added later. *Volume commands* act only on files and live with the core commands in `src/core/shell/commands/`: `find` (with `-mtime`), `grep -r -n -E`, combined flags such as `ls -la` showing modification times, `touch -r`, `rm -rf`, `mv`, and the SeraOS forms `attrib`, `rmdir /s /q`. *System commands* read or change the sim model and are registered by a game module in `src/game/`: `sudo`, `systemctl`, `pkill`, a `mysql` client (REPL and `-e`) with a small SQL subset (`SHOW TABLES`, `SELECT`, `DROP USER`, import of a `.sql` file), `tasklist /svc`, `schtasks`, `sc qc` / `sc delete`, `reg query` / `reg delete`, `net user` / `net localgroup`, `takeown`, `icacls`, `sfc /scannow`, `chkdsk`, `bootrec`, `netstat -ano`, a hash command (MD5 and SHA-1) and a zip extract command. Exact names of the last two are chosen in the Terminal spec. The step 23 reply ("you cannot close the door") is output from the game module's `pkill` rule, not a separate app.
- **Log Viewer.** Filters by status code, client IP, response size and free text (for example `php://filter`, `cmd=`). It flags requests whose query contains `cmd=` as suspicious (a visible marker or a preset filter) and does no decoding. Per the plot's tool rule it reads `access.log` and nothing else.
- **Network & Firewall.** Stage 1 step 3 cuts internet access while the local web service keeps running. Upstream Network Properties (`network`) is not used for this; whether it is hidden is part of Open Question 13. The panel also owns the taskbar tray network icon. **Built** ahead of M7 (`apps/netpanel/`, id `netpanel`) with 3 placeholder rules; the full design is in "Network & Firewall panel" below.
- **Internet Explorer.** Requests to the fictional site are answered by the sim web server from `/var/www/html` and the model state: apache running or stopped, `jsmol2wp` present, injected posts. That produces the 404 pages and jumpscare pages of step 2. Other URLs keep upstream behaviour.
- **Task Manager.** Lists the simulated process list (`apache2` and `apache-helper` owned by root). End Task goes through a sim action that can fail with "Access Denied" (step 21). A Resource Monitor view shows CPU and RAM graphs that a story rule drives to 100% while the process count multiplies (step 24). In Safe Mode (Stage 2) the list contains no rogue process.
- **Event Viewer.** A classic Windows 2000/XP Event Viewer (MMC) layout, data-driven over an `EventRecord[]`: a left **log-channels tree** (Application, Security, System, with entry counts), a **filter toolbar** (exact Event ID input, a Type/Level dropdown of `All` / `Information` / `Warning` / `Error` / `Audit Success` / `Audit Failure`, a live text search over Source, User and Description/Command Line, and Clear Filters), a **sortable event list** (`Type` retro icon, `Date & Time (+0700)`, `Source`, `Event ID`, `User`; default newest-first, sortable by Date & Time and Event ID), and a **detail view** showing the full unwrapped description plus structured metadata fields (Process Name, Parent Process, Command Line when present) with a **Pin to Timeline** action. The **Incident Timeline board** is a collapsible right-pane panel of this app: a configurable list of milestone slots (**6 by default** — see the resolved slot-count question) that accept a pinned event each, support unpin/replace, and expose a completion/validation state hook (`getState()` + `subscribe`) for game progression. It shows the 592 process-creation chain `httpd.exe` → `.bat` → `.exe` (2.2) once the real logs are wired in. The event schema (`EventRecord`, `TimelineSlot`) and the pin model are defined now; the per-slot validation predicate (`expectedEventIds`) and the real event rows come from the shared story file (rule 6) later. **Built** ahead of M8 (`apps/event-viewer/`, id `event-viewer`) with 3 placeholder events; see "Implementation status" below.
- **Forensic Viewer.** The portable tool on the **DFIR Toolkit CD-R** (physically read-only media, more authentic for 2003 than a USB stick), laid out like Autopsy: a Tree Viewer (left), a Result Viewer table (top right) and a Content Viewer with tabs (bottom right), under the green `READ-ONLY MODE: active content blocked` banner. Autopsy naming is used throughout, trimmed to what Stage 2 needs.
  - **Toolbar:** `Add Data Source`, `Date Range` (preset `Nov 13–21, 2003` plus start/end inputs), `Search` (file name or extension), `Export Restore Bin` (enabled once the external backup drive `E:` is connected in Phase 3) and `Generate Report` (downloads the Chain of Custody summary for the Evidence and Quarantine items). Autopsy's Images/Videos, Communications, Timeline, File Discovery and Close Case buttons are deliberately omitted.
  - **Add Data Source flow:** launched from the CD-R, the Tree Viewer starts empty. `Add Data Source` opens a small modal dialog; choosing `Local Disk (C:) [Read-Only]` loads the server disk image. The viewer never writes to it.
  - **Tree Viewer (once loaded):** `Data Sources` (the disk image and its folders `My Documents`, `My Pictures`, `My Music`, `uploads`), `Views` (`File Types > By Extension` with counts for Images, Videos, Audio, Archives, Databases, Documents and Executable, judged by the last extension so disguises list under what they claim; and `Deleted Files`), `Tags` (the game-specific bins Restore, Quarantine and Evidence, with counts) and `Case` (`Chain of Custody`). `By MIME Type`, `File Size` and the whole `Results` section are omitted.
  - **Result Viewer columns:** a compact `Tag` badge, `Name`, `Location`, `Modified Time (+0700)`, `Created Time`, `Size` and `Status` (Active / Deleted); sorting on Modified Time and Size exposes post-02:10 edits and size anomalies.
  - **Content Viewer tabs, in order:** `Hex` (raw hex and ASCII, catches the `MZ` / `4D 5A` mismatch), `Text` (raw text or script, such as injected PHP), `Application` (safe image and document preview, audio controls, the overwritten-photo jumpscare; scripts and disguised executables are blocked, never run), `File Metadata` (timestamps, MD5/SHA-1, extension and MIME by extension versus by content, EXIF), `Annotations` (the file's Tag and its Chain of Custody notes) and `Previous Versions` (renamed from Shadow Copies; subtitle `Snapshot source: Volume Shadow Copy (VSS) — Pre-breach (< 21 Nov 02:10)`; actions `Compare with Current` and `Stage Clean Version for Restore`).
  - **Chain of Custody:** tagging a file Evidence or Quarantine records Who / When / Action / File with an editable note; `Generate Report` builds its items from these records (not from current tags), because quarantining the macro document and staging its clean version re-tags it Restore.
  - The macro-document beat uses no timestomping: `Q4_Financial_Report.doc` and `Invoice Batch Approval.doc` both keep a Modified time visibly after the 21 Nov 02:10 cutoff, so the Previous Versions comparison (not an AV scanner) is what exposes the injected `Auto_Open` macros (see `webxorcism-stage2` decision 16). **Built** ahead of M6 (`apps/forensics/`, id `forensics`); see "Implementation status" below.
- **CENTAURY SENTINEL** (`apps/centaury-sentinel`, registered through patch P-02a). Not the Log Viewer and not part of the game in this design. Its code stays as it is. Whether it stays on the desktop is Open Question 10.

Cut from the first list: Decode Tool (step 7 only flags `cmd=` requests) and Startup Inspector (the reboot fail-state is parked; 2.3 and Phase 3 use Terminal commands). Either can return with the parked fail-state. AV Scanner is also cut (the Phase 3 check is a Shadow Copy comparison inside the Forensic Viewer).

### Implementation status (built ahead of their milestones)

Four Build apps are implemented now, before the M6 story model exists, so they ship with their own
deterministic fixtures instead of reading `SimState`. Each fixture exports a `STORY` constant set (breach
cutoff, attacker IP and timeline, examiner, etc.) that is the seam to fold into the one shared story file
(rule 6) when M6 lands; the UI then swaps its fixture import for a selector without other changes. For the
Event Viewer the shared file also supplies each timeline slot's `expectedEventIds` validation predicate.

| App | Id | Code | Reads now | Checks |
|---|---|---|---|---|
| Log Viewer | `log-viewer` | `apps/log-viewer/` | `data/access-log.js` (`RAW_LOG`, parsed by `core/parse.js`) | `tests/log-viewer/`, `npm run e2e:log-viewer` |
| Forensic Viewer | `forensics` | `apps/forensics/` | `data/evidence.js` (`EVIDENCE`, `SHADOW_COPIES`) + the upstream volume for the `E:` export | `tests/forensics/`, `npm run e2e:forensics` |
| Event Viewer | `event-viewer` | `apps/event-viewer/` | `data/events.js` (`EVENTS`, `TIMELINE_SLOTS`) — 3 placeholder events; schema and pin model final, real logs deferred | `tests/event-viewer/`, `npm run e2e:event-viewer` |
| Network & Firewall | `netpanel` | `apps/netpanel/` | its own shared store (`sys.netpanel.store`), seeded from `data/network.js` (`INITIAL_NETWORK`): 3 placeholder rules. Schema, events and stage hooks final, stage data deferred. See "Network & Firewall panel" below | `npm run check:apps` (no committed unit or e2e tests yet) |

All register through the P-02a `modules` list (the same path CENTAURY SENTINEL uses), not the planned P-02
`__WEBXORCISM_EXTENSIONS__` hook; this resolves Open Question 17. They are mounted into the desktop's URL space
from `apps/` by `tools/win98-static.ts`, so no app code lives in `vendor/`. The Forensic Viewer's only write is
the Phase 3 export to `E:\Recovered\` through the upstream `vfs`; it is read-only over the evidence image.
Note (Open Question 12): upstream Explorer's My Computer lists only A:, C: and D:, so `E:` is reachable by path
but has no drive icon yet; adding one is part of the Stage 2 drive-mount work.

### Not desktop apps (scene and system layer)

These run in the outer page or in our boot code, not as windows in the vendored desktop. They are listed so nothing in the walkthrough is missed.

| Item | Walkthrough use | Where | Milestone |
|---|---|---|---|
| Nokia 3310 SMS briefing | Stage 1 step 1 | Outer scene overlay using the existing `assets/nokia_3310.png` (left unmodified). No other art is invented for it. | M7 |
| Physical hotspots | Stage 1 step 26 (power cable under the desk); Stage 2 Phase 1 (LAN cable, power cord, hold power button 5 s), 2.4 (insert the DFIR Toolkit CD-R), Phase 3 (connect external backup HDD) | Outer scene; each hotspot dispatches a sim action (power off, link down, mount drive) | M7 (power cable), M8 (the rest) |
| Boot sequence extension | Stage 2 Phase 1: `Press F8` prompt, distorted logo, beep, hang on black, F8 menu, Safe Mode | New phases in the boot FSM (Component 12); boot mode stored in the sim model | M8 |
| Haunting effects layer | Stage 1 steps 23 to 25: error pop-up flood, Start Menu and Shut Down gone (P-09), wiper, input lock, glitch distortion | Pop-ups are upstream `sys.dialog` windows inside the desktop; glitch overlay and input lock are drawn in the outer page above the iframe (see the iframe decision) | M7 |

### Provider seam for extended upstream apps

Upstream Task Manager reads `sys.wm.list()`, Registry Editor edits the real desktop settings, Scheduled Tasks reads the real scheduled-job setting, and Internet Explorer frames real `http(s)` URLs. Each Extend patch adds one check: if `sys.simulation?.<name>` is present, the app reads and acts through it; otherwise upstream code runs unchanged. Our bridge (`src/bridge/sim-providers.ts`) builds the providers from the sim model and assigns `sys.simulation` once the desktop is ready. This keeps rule 2 of the layering rules: only `src/bridge/` touches upstream objects.

```typescript
// src/types/win98.d.ts (added in M7/M8)
export interface SimulationProviders {
  processes?: {
    list(): { pid: number; name: string; user: string; status: string }[];
    usage(): { cpuPercent: number; memPercent: number };
    endTask(pid: number): Promise<{ ok: true } | { ok: false; message: string }>;   // e.g. "Access Denied"
    subscribe(listener: () => void): () => void;
  };
  registry?: {
    keys(path: string): string[];
    values(path: string): { name: string; type: string; data: string }[];
    deleteValue(path: string, name: string): Promise<{ ok: boolean; message?: string }>;
    subscribe(listener: () => void): () => void;
  };
  scheduledTasks?: {
    list(): { name: string; trigger: string; command: string; runAs: string; enabled: boolean }[];
    remove(name: string): Promise<{ ok: boolean; message?: string }>;
    subscribe(listener: () => void): () => void;
  };
  web?: { resolve(url: string): { status: number; title: string; html: string } | null };   // null: not a simulated host
  shell?: { startHidden(): boolean; shutdownHidden(): boolean; subscribe(listener: () => void): () => void };
}
// DesktopHost gains: simulation?: SimulationProviders
```

### Planned vendor patches for the game apps

New ids continue after the existing ones. `vendor/UPSTREAM.md` records P-02a, P-02b and P-02c as applied and P-03 as planned. P-01 and P-04 belong to the superseded `#os-root` plan and are not reused.

| Id | File | Change | Why |
|---|---|---|---|
| P-05 | `packages/system/index.js` (`openTaskManager`) | Use `sys.simulation.processes` for the list, End Task and a Resource Monitor view with CPU/RAM graphs when present | Stage 1 steps 21 and 24; Stage 2 Safe Mode |
| P-06 | `packages/system/index.js` (`openRegistry`) | Use `sys.simulation.registry` for the key tree and values when present | Stage 2 2.3, Phase 3 |
| P-07 | `packages/system/index.js` (`openScheduled`) | Use `sys.simulation.scheduledTasks` for the task list and Delete when present | Stage 2 2.3, Phase 3 |
| P-08 | `packages/browser/index.js` (`navigate`) | Ask `sys.simulation.web.resolve(url)` first; a non-null result is shown as a local page with its status and title | Stage 1 steps 2 and 13 |
| P-09 | `packages/shell/index.js` | Hide the Start button and the Shut Down entry while `sys.simulation.shell` says so | Stage 1 step 25 |

Each patch is logged in `vendor/UPSTREAM.md` and exported to `vendor/patches/`, and leaves upstream standalone behaviour unchanged (no provider means upstream code path). Pages returned by `web.resolve` are authored story content; values from the model are escaped with upstream `escapeHTML` before they go into that HTML.

## Shared contract: simulated system model

Several apps show the same facts: Task Manager and `tasklist` show the same processes, the Log Viewer and the `wp_posts` rows share timestamps, the Registry Editor and `reg query` show the same keys. One pure model holds those facts.

```typescript
// src/core/sim/model.ts (DOM-free; types only, implementations in the story model spec)
export type BootMode = 'normal' | 'safe';
export interface SimProcess { pid: number; name: string; user: string; parentPid: number | null; cpuPercent: number; memKb: number; source: AutostartRef | null }
export interface SimService { name: string; displayName: string; binPath: string; startType: 'auto' | 'manual' | 'disabled'; running: boolean }
export interface SimTask { name: string; trigger: 'startup' | 'timer'; command: string; runAs: string; enabled: boolean }
export interface SimRegistryValue { name: string; type: 'REG_SZ' | 'REG_MULTI_SZ' | 'REG_DWORD'; data: string }
export type SimRegistry = Readonly<Record<string, readonly SimRegistryValue[]>>;   // key path -> values
export type AutostartRef = { kind: 'service' | 'task' | 'registry'; id: string };
export interface SimEvent { log: 'Security' | 'System' | 'Application'; eventId: number; time: string; source: string; fields: Readonly<Record<string, string>> }
export interface SimNetwork {
  lan: 'plugged' | 'unplugged'; internet: 'connected' | 'cut';
  listening: readonly { port: number; process: string }[];
  firewall: readonly { port: number; action: 'allow' | 'block' }[];
  connections: readonly { local: string; remote: string; state: string; pid: number }[];
}
export interface SimWebServer { running: boolean; plugins: Readonly<Record<string, { present: boolean; active: boolean }>> }
export interface SimDatabase {
  tables: Readonly<Record<string, readonly Readonly<Record<string, string | number | null>>[]>>;
  accounts: readonly { user: string; host: string; grants: string }[];
}
export interface SimDrive { letter: string; label: string; kind: 'system' | 'backup' | 'cdr'; mounted: boolean; readOnly: boolean }
export interface SimShadowCopy { id: string; drive: string; createdAt: string; files: Readonly<Record<string, string>> }
export interface SimState {
  power: 'on' | 'off'; bootMode: BootMode;
  processes: readonly SimProcess[]; services: readonly SimService[]; tasks: readonly SimTask[];
  registry: SimRegistry; eventLogs: readonly SimEvent[]; network: SimNetwork;
  web: SimWebServer; db: SimDatabase; drives: readonly SimDrive[]; shadowCopies: readonly SimShadowCopy[];
}

export type SimAction =
  | { t: 'net/set-internet'; value: 'connected' | 'cut' }
  | { t: 'net/set-lan'; value: 'plugged' | 'unplugged' }
  | { t: 'fw/block-port'; port: number }
  | { t: 'proc/end'; pid: number; by: 'gui' | 'kill' }
  | { t: 'service/stop' | 'service/delete'; name: string }
  | { t: 'task/delete'; name: string }
  | { t: 'reg/delete-value'; key: string; name: string }
  | { t: 'db/drop-user'; user: string; host: string }
  | { t: 'drive/mount'; letter: string }
  | { t: 'power/off' }
  | { t: 'boot'; mode: BootMode };
// The full action list is fixed in the story model spec; this is the shape, not the final set.

export type SimResult = { ok: true } | { ok: false; reason: string };      // reason text is shown by the app, e.g. "Access Denied"
export interface SimRule { id: string; applies(s: SimState, a: SimAction): boolean; run(s: SimState, a: SimAction): { state: SimState; result: SimResult } }
export function simStep(s: SimState, a: SimAction, rules: readonly SimRule[]): { state: SimState; result: SimResult };

// src/core/sim/select.ts: the only way apps read the model
export const selectProcesses: (s: SimState) => readonly SimProcess[];
export const selectAutostarts: (s: SimState) => readonly { ref: AutostartRef; target: string }[];
export const selectEvents: (s: SimState, filter: { log?: SimEvent['log']; eventId?: number }) => readonly SimEvent[];
```

Rules:

1. **Pure and DOM-free.** `src/core/sim/` follows layering rule 1. Apps get the model through selectors; providers for upstream apps are built in `src/bridge/` (layering rule 2).
2. **Named actions only.** State changes only through `simStep`. Story behaviour (End Task denied, `pkill` answered by the malware, the fork bomb) is a `SimRule` registered by a game module. The first matching rule wins; without a rule the default reducer applies.
3. **Announced on the bus.** After each `simStep`, the kernel emits `sim:changed` with the action type, or `sim:denied` with the reason. Both events are added to `SeraEvents` in M6.
4. **Part of the game state.** The model is the `sim` slice of `GameState`, so saves and checkpoints include it. A checkpoint may list sim actions to apply after the story baseline, so jumps stay repeatable.
5. **Safe Mode.** `boot` with mode `safe` starts no autostart (service, scheduled task, Run key). Processes whose `source` is an autostart are therefore absent, which is why Task Manager shows no rogue process in Stage 2.
6. **One story file.** Per the plot's "Shared fixtures" convention, `access.log`, `syslog`, `auth.log`, the database rows, the event logs and the file timestamps are generated from one story file (`src/game/story/`) by pure functions in `src/core/sim/fixtures.ts`. Files go onto the volume through `PosixFs` in the seed step; rows and events go into `SimState`. All times use one timezone, as the plot's timeline anchor requires.
7. **Deterministic.** The same story file and seed produce identical output, so fixtures can be checked by tests (for example, the `post_modified` value of the injected post equals the time of the matching `post.php` request).

## Network & Firewall panel (`netpanel`)

The player's tool for network isolation (Stage 1 step 3) and for the firewall work of Stage 2 (Phase 1 LAN check, 2.3 audit, Phase 3 closing ports 1337 and 4444). Code: `apps/netpanel/` (README there), registered through P-02a like the other Build apps.

- **What it contains** follows two dialogs of Windows XP SP2, *Local Area Connection Status* and *Windows Firewall*, merged into one tabbed property sheet named **Network & Firewall**.
- **How it looks** is strictly Sera Workserver 2002. XP is the reference for content only. There is no Luna theme, no rounded corners, no XP blue title bar, no gradients inside controls and no XP coloured banners.
- **Branding** is SeraOS only (`Network & Firewall`, `SeraOS Firewall`). No Microsoft or Windows names, icons or font files are used; every icon is original pixel art drawn in `ui/icons.js`.
- **Fidelity:** visually faithful to Sera Workserver 2002, functionally adapted for gameplay. The deviations listed below are intentional. Do not "correct" them toward real XP or real Sera Workserver 2002 behaviour.
- **Scope now:** UI, controls and state wiring, seeded with 3 placeholder rules (`data/network.js`). Stage 1 and Stage 2 data are wired in later from the shared story file (rule 6) through the stage hooks.

### Sera Workserver 2002 visual spec

Desktop theme tokens are reused where they exist (`--surface`, `--navy`, `--title-end`, `--ui-font-size`, and the upstream title bar). The other values are fixed in `apps/netpanel/styles.css` as `--nf-*` custom properties.

| Element | Spec | Implementation |
|---|---|---|
| Colours | Button face `#C0C0C0`, highlight `#FFFFFF`, light `#DFDFDF`, shadow `#808080`, dark shadow `#000000`, window and list background `#FFFFFF`, selection `#000080` with white text, tooltip `#FFFFE1` | `--surface` plus `--nf-highlight`, `--nf-light`, `--nf-shadow`, `--nf-dark`, `--nf-window`, `--nf-selection`, `--nf-tooltip` |
| Title bar | Active gradient `#000080` to `#1084D0`, inactive `#808080` to `#B5B5B5`, bold white title. A property sheet shows only `?` (help) and `X` (close) | Upstream title bar (same colours). The sheet hides Minimize and Maximize and inserts a `?` button with a pixel-art glyph. The window is not resizable |
| Bevels | 2px 3D borders. Buttons and tabs raised; text fields, list views, checkboxes and radio buttons sunken. Pressed buttons invert the bevel and shift their content 1px | `--nf-raised`, `--nf-sunken` and `--nf-pressed` (four inset box-shadows). `:active` swaps to the pressed bevel and moves the padding by 1px |
| Group boxes | Etched (grooved) border, label breaking the top line | `fieldset.nf-group`: a 1px `#808080` border plus a 1px white line beside it, with the `legend` on the top edge |
| Checkboxes | Square, sunken, white, black check | `appearance: none`, 13×13, sunken bevel, a 7×7 check drawn from a pixel map. The box turns button-face while pressed or disabled, and the check turns grey when disabled |
| Radio buttons | Round, sunken, white, black dot | 12×12 pixel images built from a ring map, shadow on the top-left half and light on the bottom-right, plus a 4×4 dot. Separate images exist for the pressed, disabled and checked-disabled states |
| List view | Sunken, scrollable, raised column headers, navy row selection with white text | The `.nf-list` bevel sits outside the scroller so rows never paint over it. Headers are sticky `th` elements with a raised bevel, and the selected row gets a dotted focus rectangle |
| Text | Freely licensed bitmap-style sans-serif at about 11px; no Microsoft fonts bundled. Disabled text embossed (`#808080` with a 1px white offset) | Family `SeraOS Sans`, pointing at the bitmap recreation the desktop already ships (FontStruct user "lou", CC BY-SA 3.0, see `vendor/win98/packages/ui/ASSET-SOURCES.md`). The panel adds no font file. Embossed text uses `color: #808080; text-shadow: 1px 1px #fff` |
| Focus | Dotted focus rectangle on the focused control; the default button gets an extra black outline | `:focus` (also after a mouse click, as on Sera Workserver 2002) draws a 1px dotted outline: inside push buttons and tabs, and around the label text of checkboxes and radios. The focused push button is the default button; when focus is anywhere else, OK (or Yes) is. The default button has a black frame around its bevel and is the one Enter presses |
| Tabs | Classic raised tabs along the top; the selected tab is taller and merges into the panel | Tabs have notched corners (a stepped `clip-path`, so no anti-aliasing). The selected tab rises 2px above the others, is 2px wider on each side, and extends 2px down over the panel's top edge so the two merge |
| Icons | 16×16 and 32×32 pixel art, Sera Workserver 2002-era palette, no alpha glows | `ui/pixel.js` draws on an integer grid with a 15-colour palette and exports SVG made of one-pixel runs with `shape-rendering: crispEdges` |
| Footer | `OK`, `Cancel`, `Apply` bottom-right | `.nf-footer`, 75×23 buttons |
| Tooltip and help popups | Yellow Sera Workserver 2002 tooltip | `#FFFFE1` background, 1px black border, no native `title` tooltip |

Icons: the app icon is a computer behind a brick wall (32 and 16). The tray icon is a computer with a cable to a wall plug; it gets a red cross when the cable is unplugged and is greyed out when the adapter is disabled. The other icons are a split green shield with a white check (firewall on), a red disc with a white cross (firewall off), a white information disc, a white question disc (confirmation), two computers joined by a cable whose screens light up when packets move, and a wall jack with the cable in or pulled out.

### Window layout

`Network & Firewall` property sheet, 392×414, three tabs:

1. **Connection** (XP LAN Status General plus Support):
   - The **Connection** group shows Status (`Connected`, `Disabled` or `Network cable unplugged`), Duration (`hh:mm:ss`, ticking while connected), Speed (`100.0 Mbps`) and IP Address. Duration, Speed and IP Address show `—` when the computer is not connected.
   - The **loopback note** is always visible: an info icon and "Loopback (127.0.0.1 / localhost) remains active when external network access is disabled."
   - The **Activity** group shows Sent, the two-computers icon, Received, and the packet counts.
   - The **Physical link** group is read-only and shows the cable state.
   - **Disable / Enable** switches the external adapter immediately.
2. **Firewall** (XP Firewall General):
   - A sunken white status area shows either the green shield with "SeraOS Firewall is helping protect your computer." or the red disc with bold "SeraOS Firewall is turned off. Your computer is at risk."
   - Below it are `On (recommended)` with the indented checkbox `Don't allow exceptions` (disabled while Off), and `Off (not recommended)`.
3. **Exceptions** (XP Firewall Exceptions, extended):
   - An intro line, then a notice line that appears while exceptions are not in effect.
   - The list view with columns `Enabled`, `Name`, `Port`, `Protocol` and `Direction`. With no rules, the list shows an empty-state row.
   - `Delete` (custom rules only, after a confirmation) and `Properties` (a read-only dialog with name, type, port, protocol, direction, program path and description).
   - The bottom checkbox `Display a notification when SeraOS Firewall blocks a program`.

Keyboard:

- Tab and Shift+Tab move between controls.
- Arrow keys, Home and End move between tabs; Ctrl+Tab and Ctrl+Shift+Tab cycle tabs from anywhere in the sheet.
- Alt plus the underlined letter activates a control.
- Enter presses the default button, Escape is Cancel.
- In the list, the arrow keys move the selection, Space toggles the selected rule and Delete deletes it.
- F1, or `?` followed by a click, shows a "What's This?" popup for a control without operating it.

### State schema

One store is the source of truth: `createNetStore()` in `apps/netpanel/core/net-store.js`, published as `sys.netpanel.store`. The panel, the tray icon, `netstat` and game logic all read it. The state is frozen plain data, validated at every entry point (`seed`, `injectRule`, the initial state) by `core/net-model.js`.

```typescript
type Protocol = 'TCP' | 'UDP';
type Direction = 'Inbound' | 'Outbound';

interface NetState {
  adapter: {
    enabled: boolean;              // false after Disable (host isolation)
    ip: string;                    // e.g. "192.168.1.20"; shown as "—" unless connected
    speedMbps: number;             // e.g. 100 -> "100.0 Mbps"
    connectedSince: number | null; // epoch ms when the connection came up; null while not connected (maintained by the store)
    packetsSent: number;
    packetsReceived: number;       // counters count only while connected; they freeze, never reset
  };
  link: { plugged: boolean };      // the physical cable: hardware / scene owned, read-only in the panel
  firewall: {
    on: boolean;
    blockAllExceptions: boolean;   // "Don't allow exceptions": rules inactive, their own values kept
    notifyOnBlock: boolean;
  };
  rules: ReadonlyArray<{
    id: string;                    // [A-Za-z0-9][A-Za-z0-9._-]*, unique
    name: string;
    port: number;                  // 1..65535
    protocol: Protocol;
    direction: Direction;
    enabled: boolean;              // the rule's own checkbox
    isBuiltIn: boolean;            // built-in: can be unchecked, never deleted
    path: string;                  // program path ("" for a port-only rule)
    description: string;
  }>;
}
```

Derived values (pure selectors in `core/net-model.js`, exposed as `sys.netpanel.model`):

| Selector | Rule |
|---|---|
| `connectionStatus(s)` | `disabled` if `!adapter.enabled`; else `unplugged` if `!link.plugged`; else `connected`. Disabled wins: a disabled adapter does not report its cable |
| `isRuleEffective(fw, r)` | `fw.on && !fw.blockAllExceptions && r.enabled` |
| `isTrafficAllowed(s, { port, protocol, direction, host? })` | A loopback host is always allowed. Otherwise traffic needs a connected adapter, and then: with the firewall off everything passes; with it on, only an effective rule with the same port, protocol and direction opens the port, in both directions |
| `isHostReachable(s, host)` | Loopback (`localhost`, `127.x.x.x`, `::1`) always; other hosts only while connected |
| `effectiveRules(s)` | The rules letting traffic through now, for `netstat` and game checks |
| `connectionSummary(s, now)`, `trayTooltip(s)` | The exact strings the Connection tab and the tray show |

### Event contract

Each event fires after the state has changed, so a listener that calls `getState()` sees the new values. Events go to `store.on(type, fn)` and are also dispatched on the desktop bus as `CustomEvent`s with the same names (`sys.events.addEventListener('rule:deleted', e => e.detail.id)`).

| Event | Payload | When |
|---|---|---|
| `adapter:toggled` | `{ enabled }` | Disable or Enable is pressed. Immediate, not staged |
| `link:changed` | `{ plugged }` | `store.setLinkPlugged()` is called by the scene's LAN cable hotspot or by a stage. The panel never changes the link |
| `firewall:changed` | `{ on, blockAllExceptions, notifyOnBlock }` | A commit changes any firewall field. The payload is the contract's `{ on, blockAllExceptions }` plus `notifyOnBlock`, because the notification checkbox is committed the same way |
| `rule:changed` | `{ id, enabled }` | A commit changes a rule's checkbox (one event per rule) |
| `rule:deleted` | `{ id }` | A commit deletes a custom rule (one event per rule) |

- **Order within one commit:** `firewall:changed`, then the `rule:changed` events in list order, then the `rule:deleted` events.
- **No event without a change:** a call that changes nothing emits nothing. Deleting a built-in rule is refused (`commit` returns it in `refused`).
- **No contract events from initialisation or counters:** `seed()`, `injectRule()`, `reset()` and `recordTraffic()` set initial conditions or update counters, so they emit no contract event. `subscribe()` listeners still run, with the reason `'seed'` or `'traffic'`.
- **Error isolation:** an exception in one listener is logged and does not stop the other listeners.

### Commit model

- **Staging.** Edits on the Firewall and Exceptions tabs go into a draft (`core/draft.js`). The draft holds only overrides: firewall fields, rule checkboxes and deleted ids. The sheet shows the store state with the draft laid over it.
- **Changes from outside while the sheet is open.** Because the draft holds overrides rather than a copy of the state, a rule injected or a firewall forced off by the game while the sheet is open still appears. Overrides that no longer differ from the store, or that point at removed rules, are pruned.
- **Apply** commits the draft in one `store.commit()` and stays open. **OK** commits and closes. **Cancel**, Escape and **X** discard the draft.
- **Apply is disabled** while the pruned draft is empty, so checking a box and clearing it again disables Apply again.
- **Disable / Enable** on the Connection tab is the exception: it calls `store.setAdapterEnabled()` directly, as in XP.
- **The Firewall status area shows the committed state.** It changes on Apply, so it always reports what the firewall is doing now.

### State diagrams

Connection (adapter × link). The status, IP and tray icon follow the state:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Connected
  Connected --> Disabled: Disable / adapter:toggled enabled=false
  Unplugged --> Disabled: Disable / adapter:toggled enabled=false
  Disabled --> Connected: Enable [cable plugged] / adapter:toggled enabled=true
  Disabled --> Unplugged: Enable [cable unplugged] / adapter:toggled enabled=true
  Connected --> Unplugged: cable pulled / link:changed plugged=false
  Unplugged --> Connected: cable plugged in / link:changed plugged=true
  Disabled --> Disabled: cable pulled or plugged / link:changed (status stays Disabled)
  note right of Disabled
    IP, speed, duration show —
    tray icon greyed
    loopback (localhost) still up
  end note
  note right of Unplugged
    IP, speed, duration show —
    tray icon with red cross
  end note
```

| State | `adapter.enabled` | `link.plugged` | Status text | IP | Tray icon | `connectedSince` | Packet counters |
|---|---|---|---|---|---|---|---|
| Connected | true | true | `Connected` | adapter IP | normal | set when the state is entered | counting |
| Unplugged | true | false | `Network cable unplugged` | `—` | red cross | null | frozen |
| Disabled | false | either | `Disabled` | `—` | greyed | null | frozen |

Loopback is outside this machine: in every state `isHostReachable(s, 'localhost')` is true, and nothing in the panel touches the local web server.

Firewall (changes take effect on Apply or OK):

```mermaid
stateDiagram-v2
  direction LR
  [*] --> OnWithExceptions
  OnWithExceptions --> OnNoExceptions: Don't allow exceptions checked + Apply
  OnNoExceptions --> OnWithExceptions: Don't allow exceptions cleared + Apply
  OnWithExceptions --> Off: Off + Apply
  OnNoExceptions --> Off: Off + Apply (blockAllExceptions kept)
  Off --> OnWithExceptions: On + Apply [blockAllExceptions = false]
  Off --> OnNoExceptions: On + Apply [blockAllExceptions = true]
  note right of OnWithExceptions: only checked rules open their port
  note right of OnNoExceptions: no rule is effective, rule checkboxes keep their values
  note right of Off: nothing is filtered, the Don't allow exceptions checkbox is disabled in the UI
```

A stage can also enter any of these states directly with `seed()`, for example Stage 2 starting in `Off`.

### Intentional deviations from XP SP2

1. **Look:** Sera Workserver 2002 chrome, controls, font and icons throughout. The XP Luna theme, XP title bar, XP coloured banners and the XP shield graphics are not used.
2. **One sheet:** LAN Status (General and Support) and Windows Firewall (General and Exceptions) are merged into one property sheet with three tabs. The Support tab's details are reduced to the IP Address row.
3. **Omitted:** QoS Packet Scheduler, WINS, IPSec, File and Printer Sharing, the Firewall Advanced tab, the adapter Properties and Repair buttons, and the Support tab's Details button.
4. **Physical link indicator:** a separate read-only group, synced from the hardware or scene. XP shows the cable only through the status text and a balloon.
5. **Loopback note:** an always-visible statement that localhost keeps working, because Stage 1 depends on isolating the host without stopping the local web server.
6. **Disable / Enable stays in the sheet** and acts immediately. XP's status dialog closes when the connection goes down; here the sheet stays open and shows `Disabled`.
7. **`Disabled` wins over `Network cable unplugged`**, and the packet counters freeze instead of resetting when the connection drops.
8. **Direction column, and outbound rules:** XP's firewall filtered inbound traffic only. Here every rule has a direction, and while the firewall is on both directions are default-deny except for effective rules. With the firewall off, everything passes.
9. **No `Add Program…`, `Add Port…` or `Edit…`:** players never add or edit rules. `Properties` opens a read-only dialog with program path and description. Rules are added only by stages (`injectRule`).
10. **Built-in rules** can be unchecked but never deleted; `Delete` is disabled for them. Custom rules can be unchecked or deleted after a Sera Workserver 2002-style Yes/No confirmation.
11. **"Don't allow exceptions"** leaves the Exceptions tab editable (XP greyed it out). A notice line explains that no exception is in effect, and the rules keep their own checkbox values.
12. **Firewall status area** shows the committed state and changes on Apply. The off state is a Sera Workserver 2002 alert (red disc icon, bold text in the same sunken panel), not a coloured banner.
13. **Tray:** a single click opens the sheet on the Connection tab. The tooltip always reads `Local Area Connection – …`, with the speed included while connected (for example `Local Area Connection – Speed: 100.0 Mbps, Status: Connected`).
14. **"What's This?" help** via the `?` title button and F1 covers every control of the sheet.

### How Stage 1 and Stage 2 hook in

Until M6 the store lives in the app package (`apps/netpanel/core/`), because `src/core/sim/` does not exist yet. It is already pure, DOM-free and plain data, so in M6 it becomes the `network` slice of `SimState`, and the bridge keeps `sys.netpanel.store` as the provider. The current `SimNetwork` sketch maps onto it as follows:

- `lan` becomes `link.plugged`.
- `internet: 'cut'` becomes `adapter.enabled === false`.
- `firewall: {port, action}[]` is superseded by `firewall` plus `rules`.
- `net/set-lan` calls `setLinkPlugged`.
- `net/set-internet` calls `setAdapterEnabled`.
- `fw/block-port` becomes a `commit` that unchecks or deletes the rule.

`listening` and `connections` stay in the sim model for `netstat`, which combines them with `effectiveRules()`.

Stage hooks (all validated; invalid input throws and changes nothing):

| Hook | Use |
|---|---|
| `store.seed(partial)` | Set initial conditions. `adapter`, `link` and `firewall` are merged field by field; `rules`, when given, replaces the whole list. No contract events |
| `store.injectRule(rule)` | Add a rule the player did not create (for example a malicious backdoor exception). Duplicate ids throw |
| `store.reset()` | Return to the placeholder baseline |
| `store.setLinkPlugged(bool)` | The LAN cable hotspot (Stage 2 Phase 1) |
| `sys.netpanel.traffic.stop()` + `store.recordTraffic({ sent, received })` | Drive the counters from the story instead of the background simulator (deterministic, fixed seed) |
| `sys.netpanel.open({ tab })` | Open the sheet on a given tab |

**Stage 1 (step 3, host isolation).** The checkpoint starts from the default state: firewall on, adapter connected. The player opens the panel from the tray and presses Disable. The game listens for `adapter:toggled` with `{ enabled: false }`. The step is complete when `connectionStatus(s) === 'disabled'`, the local web server is still running in the sim model, and `isHostReachable(s, 'localhost')` is true. Browser checks against the local site keep working; external hosts fail.

**Stage 2 (Safe Mode containment and remediation).** The checkpoint seeds the compromised state:

```js
const { store } = sys.netpanel;
store.seed({ link: { plugged: false }, firewall: { on: false, blockAllExceptions: false } }); // cable pulled (Phase 1), firewall stopped by the malware (7036)
store.injectRule({ id: 'backdoor-1337', name: '<from story file>', port: 1337, protocol: 'TCP', direction: 'Inbound', enabled: true, isBuiltIn: false, path: '<from story file>', description: '<from story file>' });
store.injectRule({ id: 'backdoor-4444', name: '<from story file>', port: 4444, protocol: 'TCP', direction: 'Outbound', enabled: true, isBuiltIn: false, path: '<from story file>', description: '<from story file>' });
```

- **Phase 1:** the Connection tab shows `Network cable unplugged`, and the tray icon shows the red cross.
- **2.3:** the player audits the Exceptions tab, using Properties for the program paths.
- **Phase 3:** the player deletes or unchecks the backdoor rules, switches the firewall back On and commits. The game listens for `rule:deleted`, `rule:changed` and `firewall:changed`. Phase 3's network goal is complete when `s.firewall.on` is true and `isTrafficAllowed(s, { port, protocol, direction })` is false for both backdoor rules.
- **Phase 4:** `netstat -ano` reads the same store before the cable is plugged back in.

The names, paths, descriptions and rule directions above are placeholders until the story file defines them.

## Milestones

Work is ordered so that the user's first priority, the Sera Workserver 2002 DOM visible and usable inside the monitor screen, is reached before anything else is built.

| Milestone | Scope | Done when |
|---|---|---|
| **M1: Desktop inside the monitor** | Vendor import at a pinned SHA with patches P-01, P-03, P-04 (P-02 may land here as a no-op hook); Vite config and `win98Static` plugin; `index.html` with `#scene`, `#stage`, one backdrop `<img>`, `#screen-host`, `#os-root` holding the upstream markup, and the empty `#crt-slot`; `scene.config.ts`, `scene-fit.ts`, `scene.ts` (scaled and flat modes, resize), `pointer-remap.ts` and the pointer self-test; `_scene.scss` and `_os-root.scss`; `main.ts` mounts the scene and calls `loadDesktop([])` directly (no power-on prompt yet). The default backdrop `monitor_level_10_light.png` (`l10-none`) is shown as PNG: in M1 `optimize-backdrops.ts` only copies the source to `public/backdrops/l10-none.png` and `BACKDROP_FORMATS` is `['png']`. | The upstream desktop boots and renders at 800×600 logical px, scaled by 1.37125 into `SCREEN_RECT` `{433, 166, 1097, 827}` of the 1920×1080 backdrop, with the whole scene contain-fitted (letterboxed) to the browser viewport. Window drag, the Start Menu and desktop icons (select, double-click to open) land under the cursor. Checks: S1, S2, S3 (without the `terminal` entry), S7, S8, S13, S14, Properties 32–37 and 40 (base images), and the S12 manual checklist limited to window drag, Start Menu, desktop icons and context menus. |
| M2: Core runtime and Terminal | `EventBus`, `Store<GameState>`, persistence, boot FSM and boot view (power-on prompt, POST), P-02 extension hook, host event bridge, `PosixFs` adapter, shell, built-ins, Terminal app, checkpoint core (`checkpoint.ts`, `?stage=` jump, `npm run stage`, `desktop` checkpoint and scenario) | Properties 1–31, 44–46 and 49–54; S3 (full), S4–S6, S9–S11, S16–S18 |
| M3: Backdrop variants and asset pipeline | All 8 `BackdropKey`s and `BACKDROP_SOURCES`, `setBackdrop` reducer, transition FSM, two-layer crossfade, `preloadBackdrop`, AVIF/WebP/PNG generation, typed preload link | Properties 38–43; S15 |
| M4: Audio | `AudioController`, audio planning, binding to upstream `muted`/`volume` settings | Properties 47–48; audio integration test |
| M5: Extension point and deploy | `GameModule`, `installSera`, brand seam, CI workflow and GitHub Pages deploy | Test `GameModule` integration test; CI green |
| M6: Story model (later spec) | `src/core/sim/` types, `simStep`, selectors, `SimRule`s, the `sim` slice of `GameState`, `sim:changed` / `sim:denied` events, the story file and fixture generators, `src/bridge/sim-providers.ts` | Defined in the story model spec; at minimum the determinism and fixture consistency checks of rules 6 and 7 |
| M7: Stage 1 apps (per-app specs) | Terminal volume and system commands for Stage 1 (incl. `mysql`), Log Viewer, Network & Firewall, Internet Explorer (P-08), Task Manager (P-05), Nokia SMS overlay, power-cable hotspot, haunting effects layer and P-09 | Each per-app spec's checks; a stage scenario in `tests/stages/` per Stage 1 phase (A to F) |
| M8: Stage 2 apps (per-app specs) | Boot FSM extension (F8 menu, hang, Safe Mode), remaining physical hotspots and drive mounts, Terminal SeraOS-style commands, Event Viewer with Incident Timeline, Registry Editor (P-06), Scheduled Tasks (P-07), Forensic Viewer, Incident Report, Explorer and Notepad flows | Each per-app spec's checks; a stage scenario per Stage 2 phase (1 to 5) |

Each milestone keeps `npm run test:upstream` and `npm run check:upstream` green.

## Deferred / planned later

- **CRT overlay**: scanlines, vignette, glow and flicker drawn in a layer inside `#screen-host` (the screen rect only), above `#os-root`, with `pointer-events: none` so hit-testing goes straight through to the desktop. Flicker and any animation are disabled under `prefers-reduced-motion`, with a user setting to turn the effects off. The DOM seam exists now: `div#crt-slot` sits in that position and is empty. Adding the overlay later means filling the slot and adding a stylesheet partial; no scene restructuring or pointer-remap change is needed.
- **Backdrop story order and preloading policy**: owned by the game spec, built on `ctx.scene.setBackdrop` and `ctx.scene.preloadBackdrop`.
- **Rebrand, asset replacement, upstream package trimming, gameplay layer**: see Open Questions.

## Architecture

### Project directory layout

The workspace currently contains `.kiro/` and the user's `assets/` folder. This is the target layout after the vendor import and the work in this spec. The user's image files stay where they are; nothing in this spec moves or renames them.

```text
webxorcism/
├── .kiro/                              Kiro specs, steering and hooks (committed; part of the hackathon submission)
│   └── specs/webxorcism-core/          this spec (design.md, later requirements.md and tasks.md)
├── .github/
│   └── workflows/
│       └── deploy.yml                  CI: npm ci, typecheck, tests (ours + upstream + asset checks), backdrop build, vite build, deploy dist/
├── assets/                             user-provided source assets (source of truth; never served directly, never modified by tools)
│   ├── background/                     8 backdrop PNGs, 1920x1080 RGBA, ~3 MB each, original work by the project author
│   │   ├── monitor_level_10_light.png
│   │   ├── monitor_level_10_light_crimson_blood_current.png
│   │   ├── monitor_level_10_light_deep_blood_current.png
│   │   ├── monitor_level_10_light_pure_blood_current.png
│   │   ├── monitor_level_6_light.png
│   │   ├── monitor_level_6_light_crimson_blood.png
│   │   ├── monitor_level_6_light_deep_blood.png
│   │   └── monitor_level_6_light_pure_blood.png
│   └── nokia_3310.png                  user asset for the Stage 1 SMS briefing overlay (M7); never modified
├── vendor/
│   ├── UPSTREAM.md                     upstream URL, pinned commit SHA, import date, numbered patch log (P-01..), re-sync procedure
│   ├── patches/                        one .patch file per upstream edit, generated with git diff against the import commit
│   └── win98/                          vendored wieslawsoltes/Win98, kept as close to upstream as possible
│       ├── LICENSE                     upstream MIT license (kept verbatim)
│       ├── README.md, ARCHITECTURE.md, COMPATIBILITY.md, VERIFICATION.md   upstream docs (kept verbatim)
│       ├── index.html                  upstream page; reference copy only, not the Vite entry
│       ├── main.js                     upstream host composition (sys object, boot()); patched at P-01, P-02, P-04
│       ├── package.json                upstream scripts: test, check (run via npm --prefix vendor/win98)
│       ├── serve.mjs                   upstream static dev server (standalone upstream runs only)
│       ├── favicon.svg                 upstream favicon
│       ├── .github/workflows/pages.yml upstream workflow (inert: GitHub only reads the root .github/)
│       ├── assets/                     upstream PNG icons, icons.js, asset-manifest.json, ASSET-SOURCES.md, fonts and their licenses
│       ├── packages/                   upstream apps and services, one folder per package (index.js, package.json, optional styles.css)
│       │   ├── core/                   path normalisation, case-insensitive volume, IndexedDB persistence, settings, escaping
│       │   ├── window-manager/         window geometry, focus, modality, taskbar buttons, pointer drag/resize
│       │   ├── ui/                     icons, menus, dialogs, prompts, status bars, classic.css, fonts/
│       │   ├── shell/                  desktop icons, taskbar, Start Menu, Run, shutdown
│       │   ├── explorer/               folder browsing, Recycle Bin, properties
│       │   ├── accessories/            Notepad, WordPad, calculator, DOS-style interpreter
│       │   ├── browser/ games/ graphics/ media/ paint/ system/ utilities/   remaining upstream apps (not trimmed yet)
│       ├── scripts/                    check.mjs, build-pages.mjs (upstream tooling, unchanged)
│       ├── styles/classic.css          upstream global Win98 stylesheet
│       └── tests/core.test.mjs         upstream tests (must keep passing)
├── public/
│   ├── backdrops/                      GENERATED by tools/optimize-backdrops.ts, gitignored: <key>.avif, <key>.webp, <key>.png
│   └── favicon.svg                     WEBXORCISM favicon
├── src/
│   ├── main.ts                         entry: mounts the scene, runs the boot FSM, loads the vendored desktop on power-on
│   ├── bridge/                         typed boundary to the vendored desktop
│   │   ├── host.ts                     loadDesktop(), extension-hook registration, typed accessors for window.win98
│   │   ├── host-events.ts              maps upstream wm/vfs/settings events onto our EventBus
│   │   └── volume-fs.ts                PosixFs adapter: POSIX paths onto the upstream volume
│   ├── core/                           pure, DOM-free TypeScript (unit + property tested)
│   │   ├── bus.ts                      EventBus
│   │   ├── store.ts                    Store<GameState>
│   │   ├── game-state.ts               GameState type, defaults, validation, setBackdrop reducer
│   │   ├── posix-path.ts               POSIX path resolution and POSIX <-> volume mapping
│   │   ├── boot.ts                     boot state machine
│   │   ├── persistence.ts              encode/decode/migrate of our save (not the volume)
│   │   ├── scene-fit.ts                containFit, computeSceneFit, computeScreenFit, OsMap, viewport <-> OS mapping
│   │   ├── backdrop.ts                 BackdropKey, key helpers, backdrop transition FSM
│   │   ├── audio-plan.ts               rate limiter, HDD burst planning
│   │   ├── deps.ts                     Clock and Rng interfaces and default implementations
│   │   └── shell/
│   │       ├── lexer.ts                tokenize(), quote()
│   │       ├── parser.ts               parse() recursive descent
│   │       ├── executor.ts             execute(), pipelines, redirects, && || ;
│   │       ├── registry.ts             CommandRegistry
│   │       └── commands/               built-ins (ls, cd, cat, grep, ...), one file per command or small group
│   ├── apps/
│   │   └── terminal/                   Terminal window view (DOM), registered via host.registerApp (more apps: see Application inventory)
│   ├── scene/
│   │   ├── scene.config.ts             SINGLE SOURCE OF TRUTH: IMAGE_SIZE, SCREEN_RECT, OS_SIZE, BACKDROP_SOURCES (key -> source file)
│   │   ├── scene.ts                    mountScene(): fit, render modes, empty #crt-slot (deferred), resize handling
│   │   ├── backdrop-view.ts            two <img> layers, format pick, preload on request, crossfade (drives the transition FSM)
│   │   ├── pointer-remap.ts            affine coordinate shim for scaled mode
│   │   └── boot-view.ts                power-on overlay and POST screen
│   ├── audio/
│   │   └── audio-controller.ts         Web Audio implementation of AudioController
│   ├── game/
│   │   ├── module.ts                   GameModule and GameContext types, installModules()
│   │   └── index.ts                    exports the module list (empty array in this spec)
│   ├── brand/                          seam for the deferred SeraOS rebrand (not wired into upstream yet)
│   │   ├── strings.ts                  product name, version string, prompt host name
│   │   └── asset-manifest.ts           logical asset ids -> URLs for our own non-backdrop assets
│   ├── styles/
│   │   ├── main.scss                   imports partials below
│   │   ├── _scene.scss                 #scene, backdrop layers, #screen-host, render modes, letterbox
│   │   ├── _os-root.scss               containment overrides for upstream CSS inside #os-root (viewport units, sizing)
│   │   └── _terminal.scss              terminal styling
│   └── types/
│       └── win98.d.ts                  ambient types for the upstream host contract and vendored modules we import
├── tests/
│   ├── core/                           *.test.ts and *.prop.test.ts for src/core
│   ├── bridge/                         PosixFs adapter tests against the real upstream VirtualFileSystem in Node
│   ├── scene/                          pointer remap, backdrop view and fit tests
│   ├── assets/                         backdrop manifest and screen-rect measurement checks (Node + sharp)
│   └── smoke/                          happy-dom integration: host boots, Terminal registers and opens
├── tools/
│   ├── win98-static.ts                 Vite plugin: serves/copies upstream document-relative assets (assets/, styles/, packages/*.css)
│   ├── optimize-backdrops.ts           one-shot/incremental: assets/background/*.png -> public/backdrops/<key>.{avif,webp,png}
│   └── measure-screen.ts               reports the bright-pixel bounding box of a backdrop (used by tests/assets and by hand)
├── index.html                          Vite entry: scene markup + upstream desktop markup nested in #os-root; preload of default backdrop
├── vite.config.ts                      base './', @win98/* aliases, win98-static plugin, assetsDir '_app'
├── tsconfig.json                       strict TS for src/, tests/, tools/; vendor/ excluded, allowJs off
├── vitest.config.ts                    node env for core/bridge/assets, happy-dom for scene/smoke
├── package.json                        scripts: dev, build, preview, test, test:upstream, check:upstream, typecheck, lint, assets
├── LICENSE                             MIT for WEBXORCISM's own code
├── THIRD_PARTY_NOTICES.md              upstream MIT notice, font CC BY-SA 3.0 attribution, icon provenance caveat
├── ASSETS.md                           origin and license of every non-code asset we add (backdrops: original work by the author)
└── README.md                           what the project is, disclosure of vendored work and its SHA, dev/test/build/deploy
```

### Component graph

```mermaid
graph TD
    subgraph Page["index.html (Vite entry)"]
        Main[src/main.ts] --> Scene[SceneLayout]
        Main --> BootFSM[Boot FSM]
        Main --> Kernel[Kernel / GameContext]
    end

    subgraph Ours["Kiro-built (TypeScript)"]
        Bus[EventBus]
        Store[Store&lt;GameState&gt;]
        Shell[Shell: lexer, parser, executor]
        Cmds[CommandRegistry]
        PFS[PosixFs adapter]
        Term[Terminal app view]
        Audio[AudioController]
        Remap[PointerRemap shim]
        Fit[scene-fit math]
        BdView[BackdropView]
        BdCore[backdrop.ts: keys, FSM]
        Game[GameModule slot]
    end

    subgraph Bridge["src/bridge"]
        Host[host.ts: loadDesktop, extension hook]
        HEv[host-events.ts]
    end

    subgraph Vendor["vendor/win98 (upstream JS, lightly patched)"]
        UMain[main.js: sys = DesktopHost]
        UVfs[core: VirtualFileSystem]
        UWm[window-manager]
        UShell[shell: desktop, taskbar, Start Menu]
        UApps[explorer, accessories/Notepad, ...]
        USet[core: Settings]
    end

    Kernel --> Bus & Store & Cmds & Audio & Game
    Scene --> Fit
    Scene --> Remap
    Scene --> BdView --> BdCore
    Store -- scene.backdrop --> BdView
    Game -- setBackdrop --> Store
    BootFSM -- POWER_ON --> Host
    Host -- dynamic import --> UMain
    UMain -- P-02 extension hook --> Host
    Host -- registerApp(terminal) --> UMain
    Term --> Shell --> Cmds --> PFS --> UVfs
    UWm -- change --> HEv
    UVfs -- events --> HEv
    USet -- subscribe --> HEv
    HEv --> Bus
    Bus --> Audio
    Bus --> Game
    Store --> Persist[(localStorage webxorcism:save)]
    UVfs --> IDB[(IndexedDB, renamed by P-03)]
    UShell --> UWm
    UApps --> UVfs
```

### Layering rules

1. `src/core/**` is DOM-free. It never imports from `vendor/`, `src/bridge/`, `src/apps/` or DOM modules in `src/scene/`, and never touches `document`, `window`, `localStorage` or `AudioContext`. Time and randomness are injected (`Clock`, `Rng`). The one allowed import from `src/scene/` is the DOM-free constants file `scene.config.ts`.
2. Only `src/bridge/**` touches upstream objects (`window.win98`, its `vfs`, `wm`, `settings`, `events`). Everything else talks to the bridge's typed interfaces. This keeps the coupling to upstream in three files.
3. Upstream code is edited only through numbered patches recorded in `vendor/UPSTREAM.md`. Our TypeScript never monkey-patches upstream modules; the one global shim (`PointerRemap`) patches DOM APIs, is scoped to elements inside `#os-root`, and is switched off in flat mode.
4. Cross-cutting reactions (sound, persistence of our state, game triggers, backdrop changes) go through `EventBus` events or `Store` subscriptions.
5. Backdrop file names appear only in `src/scene/scene.config.ts` (`BACKDROP_SOURCES`). Runtime code and game modules use `BackdropKey`s; generated files are named by key.

### Scene geometry

All constants live in `src/scene/scene.config.ts`:

```typescript
export const IMAGE_SIZE = { width: 1920, height: 1080 } as const;            // every backdrop
export const SCREEN_RECT = { x: 433, y: 166, width: 1097, height: 827 } as const; // measured: x 433..1529, y 166..992 inclusive
export const OS_SIZE = { width: 800, height: 600 } as const;                 // fixed logical desktop resolution
export const SCREEN_RECT_TOLERANCE_PX = 1;                                   // bottom edge has a ~1 px bevel
```

Derived values (computed by `scene-fit.ts`, never hard-coded elsewhere):

| Quantity | Formula | Value |
|---|---|---|
| OS scale in image space `osScale` | `min(1097/800, 827/600) = min(1.37125, 1.378333)` | `1.37125` (width-bound) |
| OS rendered size in image px | `800 × 1.37125`, `600 × 1.37125` | `1097 × 822.75` |
| Vertical letterbox inside screen rect | `(827 − 822.75) / 2` | `2.125` px top and bottom |
| OS origin in image px | `(433 + 0, 166 + 2.125)` | `(433, 168.125)` |
| Scene scale `sceneScale` | `min(vw/1920, vh/1080)` | e.g. `0.71111` at 1366×768 |
| Total OS scale | `sceneScale × osScale` | e.g. `0.97511` at 1366×768 |

The 2.125 px bands are filled with the screen-host background (`#000`, matching the black of the glass), so no backdrop pixel shows through between the OS and the glass edge.

**Scene fit is contain with letterbox.** `cover` would crop the backdrop on any viewport whose aspect differs from 16:9, and on tall or narrow viewports it would crop into the screen rectangle and hide part of the desktop. Contain keeps the whole monitor and the whole OS visible at every aspect ratio. The letterbox bands outside the 16:9 scene are filled with a near-black colour (`#050505`) that matches the backdrop's dark office edges.

### Visual layout

```mermaid
graph TD
    Root["#scene (position: fixed; inset 0; letterbox background)"] --> Stage["#stage (1920x1080 logical; transform: translate(ox,oy) scale(sceneScale); origin 0 0)"]
    Stage --> BgA["img.backdrop.layer-a (1920x1080)"]
    Stage --> BgB["img.backdrop.layer-b (1920x1080; crossfade partner)"]
    Stage --> Host["#screen-host (absolute; left 433, top 166, 1097x827; background #000; overflow hidden)"]
    Host --> OS["#os-root (800x600 logical px; top 2.125; transform: scale(1.37125); origin 0 0; contain: layout paint)"]
    OS --> D["main#desktop (upstream: canvas#wallpaper, #desktop-icons, #windows, #selection-box)"]
    OS --> TB["footer#taskbar (upstream: Start button, task buttons, tray)"]
    OS --> ML["#menu-layer (upstream menus)"]
    OS --> SU["#startup (upstream splash, removed when ready)"]
    OS --> BO["#boot-overlay (ours: power-on prompt, POST text)"]
    Host --> CRT["div#crt-slot (empty in this spec; above #os-root, inside screen rect; pointer-events: none)"]
```

`#os-root` has a transform, so it is the containing block for upstream `position: fixed` elements (startup screen, overlays, toasts after P-04). Upstream's `100vh` rules are overridden by `_os-root.scss` to `100%` of `#os-root`. Upstream window bounds already use `#windows.clientWidth/clientHeight` before falling back to `window.innerWidth`, so a sized container is enough for clamping; `clientWidth` is a layout value and is unaffected by the transform.

`#crt-slot` sits inside `#screen-host`, above `#os-root`, with `pointer-events: none`. It is empty in this spec and reserves the place of the deferred CRT overlay (see Deferred / planned later).

On window `resize` (rAF-throttled) the scene recomputes `sceneScale` and offsets and updates only the `#stage` transform; `osScale` is constant.

### Render modes

| Mode | Transforms | Pointer handling | Use |
|---|---|---|---|
| `scaled` | `#stage` scale(sceneScale) + `#os-root` scale(osScale), both with `transform-origin: 0 0` | `PointerRemap` with the composed affine `OsMap` | default |
| `flat` | none; `#os-root` moved out of `#stage` to the centre of `#scene` at 1:1 CSS px; backdrop dimmed behind it | native; `PointerRemap` off | debug, fallback when the self-test fails, viewports where the user prefers 1:1 pixels |

`settings.renderMode` is `'auto' | 'flat' | 'scaled'`. `auto` picks `scaled`, dropping to `flat` if the pointer self-test fails (Error Scenario 6). A perspective (`matrix3d`) mode is out of scope; it would only return if a future backdrop had a non-rectangular screen.

## Fork and vendoring strategy

### Options considered

| Option | Clone experience | Edit workflow | Provenance clarity | Verdict |
|---|---|---|---|---|
| Git submodule | `git clone` yields an empty folder unless `--recursive`; GitHub Pages build needs extra checkout config; edits need a separate fork repo | awkward | clear | rejected: judges cloning the repo would get a broken checkout |
| Git subtree (`--squash`) | normal clone | edits in place; `git subtree pull` for updates | clear if the squash commit is kept separate | acceptable alternative |
| Vendored copy + patch log | normal clone | edits in place; updates by re-copy and re-applying `vendor/patches/` | clear: one import commit, then one commit per patch | **chosen** |

The vendored copy needs no git knowledge beyond normal commits, and produces the same history shape as a squashed subtree. If upstream updates become frequent, switching to `git subtree` later is cheap because the folder already sits at a single prefix.

### Import procedure

1. Record the upstream commit SHA (`git ls-remote https://github.com/wieslawsoltes/Win98 HEAD`).
2. Copy the upstream tree (excluding `.git/`) into `vendor/win98/` unchanged and commit it alone: `Import upstream wieslawsoltes/Win98 @ <SHA> (unmodified)`.
3. Commit `vendor/UPSTREAM.md`, `THIRD_PARTY_NOTICES.md`, and the README disclosure separately.
4. Apply each patch below as its own commit `vendor: P-0N <title>`, and regenerate `vendor/patches/` with `git diff <import-commit> -- vendor/win98`.
5. Verify upstream still works standalone: `npm --prefix vendor/win98 test`, `npm --prefix vendor/win98 run check`, and `node vendor/win98/serve.mjs` smoke check in a browser.

### Patch log (planned, minimal)

| Id | File | Change | Why |
|---|---|---|---|
| P-01 | `main.js` | Replace the hard-coded `document.querySelector('#…')` root lookups with lookups scoped to `document.querySelector('#os-root') ?? document` | Lets the same markup run nested inside `#os-root`; unchanged behaviour when run standalone. |
| P-02 | `main.js` | In `boot()`, after `registerBrowser(sys)` and before `installShell(sys)`, run `for (const ext of globalThis.__WEBXORCISM_EXTENSIONS__ ?? []) await ext(sys)` with errors caught and pushed to `sys.errors` | Our apps (Terminal) must be registered before the shell builds the Start Menu and desktop. No-op when the global is absent. |
| P-03 | `packages/core/index.js` | IndexedDB name `windows98-local-machine` → `webxorcism-volume`; settings key `win98-settings` → `webxorcism-win98-settings` | GitHub Pages sites of one user share an origin (`user.github.io`), so an upstream deployment on the same account would otherwise share the disk and settings. |
| P-04 | `main.js` (`notify`, `startScreensaver`, `printHTML`) | Append toasts and the screensaver overlay to the OS root instead of `document.body` | Keeps these overlays inside the monitor glass and inside the scaled coordinate space. `printHTML` keeps its off-screen iframe on `document.body`. |

No window-manager patch is planned: the pointer approach chosen in Component 10 needs none. A patch is added only if the S12 manual checklist finds an app the shim cannot fix, and then only for that app. Any patch that changes behaviour when upstream runs standalone is not allowed; each patch must leave `vendor/win98/index.html` runnable via `serve.mjs`.

### Licensing and disclosure

- Upstream code: MIT, kept verbatim at `vendor/win98/LICENSE` and summarised in `THIRD_PARTY_NOTICES.md`.
- Fonts (bitmap MS Sans Serif recreation by lou): CC BY-SA 3.0. Attribution goes in `THIRD_PARTY_NOTICES.md`; share-alike applies to the font files only.
- Icons: historical Windows artwork with unclear redistribution rights, as upstream's `assets/ASSET-SOURCES.md` states. They stay for now so the fork works; replacing them is part of the deferred rebrand spec. This is a known risk for public deployment (see Open Questions).
- Backdrops (`assets/background/*.png`): original work by the project author. `ASSETS.md` records this; they fall under the repository license unless the author chooses a separate asset license.
- WEBXORCISM's own code: MIT in the root `LICENSE` (OSI-approved, detected by GitHub).
- README states that `vendor/win98/` is pre-existing third-party work created before the hackathon (upstream repository dated 2026-10-04), names the pinned SHA and the import commit, and lists our patches, so judges can separate Kiro-built work from imported work.

## Build integration

### Vite configuration

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import { win98Static } from './tools/win98-static';   // small local plugin (~40 lines)

const pkgs = ['core', 'window-manager', 'ui', 'shell', 'explorer', 'graphics', 'accessories',
              'paint', 'games', 'media', 'browser', 'system', 'utilities'];

export default defineConfig({
  base: './',                                    // works on https://<user>.github.io/<repo>/ and any static host
  publicDir: 'public',                           // contains generated public/backdrops/
  resolve: {
    alias: Object.fromEntries(pkgs.map(p => [`@win98/${p}`, `/vendor/win98/packages/${p}/index.js`])),
  },
  build: {
    target: 'es2022',
    assetsDir: '_app',                           // avoid colliding with upstream's document-relative ./assets/ URLs
    rollupOptions: { output: { manualChunks: { win98: ['/vendor/win98/main.js'] } } },
  },
  plugins: [win98Static({ root: 'vendor/win98', prefixes: ['assets/', 'styles/', 'packages/', 'favicon.svg'] })],
});
```

- Upstream `index.html` uses an import map for `@win98/*`. Vite does not apply import maps when bundling, so the same specifiers are mapped with `resolve.alias`.
- Upstream `main.js` loads six packages with `import('./packages/' + name + '/index.js')`. Vite's dynamic-import-vars support handles relative string concatenation ending in `.js` and emits one chunk per package. The build must show those chunks; a smoke test asserts every package registers (`sys.errors` has no `module` entries).
- Upstream may reference icons, fonts and CSS by document-relative URL strings that Vite cannot see. The `win98Static` plugin serves those prefixes from `vendor/win98/` in dev (middleware) and copies them to the same relative paths in `dist/` on build. `assetsDir: '_app'` keeps Vite's hashed output away from `dist/assets/`.
- **URL collision with our root `assets/` folder**: in dev, Vite serves files under the project root, so a request for `./assets/icons/x.png` could hit our `assets/` folder instead of upstream's. `win98Static` registers its middleware directly in `configureServer` (not in the returned post-hook), so it runs before Vite's static handler and wins for the `assets/` prefix. Our root `assets/` is never referenced by URL; its files reach the browser only through `tools/optimize-backdrops.ts` → `public/backdrops/`. In `dist/`, `assets/` therefore contains only upstream files.
- Upstream stylesheets are linked from our `index.html` with the same relative order as upstream's `index.html`; Vite processes and rebases their `url()` references.

### Backdrop asset pipeline

The source PNGs are about 3 MB each (24 MB for all eight), too heavy for a public URL. `tools/optimize-backdrops.ts` (run with `tsx`, uses `sharp`) generates web formats and keeps the originals untouched:

```typescript
// tools/optimize-backdrops.ts (outline)
import sharp from 'sharp';
import { BACKDROP_SOURCES, IMAGE_SIZE } from '../src/scene/scene.config';

for (const [key, file] of Object.entries(BACKDROP_SOURCES)) {
  const src = `assets/background/${file}`;
  const img = sharp(src);
  const meta = await img.metadata();
  assert(meta.width === IMAGE_SIZE.width && meta.height === IMAGE_SIZE.height, `${file}: wrong size`);
  const opaque = (await img.stats()).isOpaque;                // drop alpha when fully opaque: smaller files
  const base = opaque ? img.clone().removeAlpha() : img.clone();
  await writeIfStale(src, `public/backdrops/${key}.avif`, () => base.clone().avif({ quality: 55, effort: 6 }));
  await writeIfStale(src, `public/backdrops/${key}.webp`, () => base.clone().webp({ quality: 82 }));
  await writeIfStale(src, `public/backdrops/${key}.png`,  () => base.clone().png({ compressionLevel: 9 }));
}
// writeIfStale: skips when the output's mtime is newer than the source's, so repeated runs are fast.
```

- Scripts: `assets` = `tsx tools/optimize-backdrops.ts`; `predev` and `prebuild` run `assets`. `public/backdrops/` is in `.gitignore`; CI generates it before `vite build`.
- Output names are `BackdropKey`s (`l10-none.avif`, `l6-pure.webp`, …), so the source naming inconsistency (`_current` suffix on level 10 blood variants only) never reaches runtime code. Renaming the sources is optional (Open Question 5); only `BACKDROP_SOURCES` would change.
- Quality settings are starting points. The target is ≤ 300 KB per AVIF/WebP file; the script prints each output size so the settings can be tuned once against the real images. The resolution stays 1920×1080; smaller responsive variants are not generated until measured load times show a need.
- Milestone staging: in M1 the script runs in copy-only mode for `l10-none` (source PNG copied unchanged to `public/backdrops/l10-none.png`), and `BACKDROP_FORMATS` in `scene.config.ts` is `['png']`, so the format probe and the preload link are skipped. M3 enables encoding for all keys and sets `BACKDROP_FORMATS` to `['avif', 'webp', 'png']`.
- Format choice at runtime (M3): `backdrop-view.ts` tries the formats in `BACKDROP_FORMATS` order; it decodes a 1×1 AVIF data URI once at startup; if that fails it tries WebP; otherwise PNG. All later URLs use the chosen format. Current Chrome, Firefox and Safari 16+ decode AVIF, so the PNG fallback exists only for old browsers.
- Initial load (M3): `index.html` contains `<link rel="preload" as="image" type="image/avif" href="backdrops/l10-none.avif" fetchpriority="high">`. Browsers without AVIF skip a typed preload. If the save selects another backdrop, `backdrop-view.ts` requests it immediately and the preloaded default is unused (one wasted ~300 KB fetch, accepted).

### TypeScript configuration

- `strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`, `checkJs: false`, `include: ["src", "tests", "tools"]`, `exclude: ["vendor", "dist"]`.
- `src/types/win98.d.ts` declares the host contract (`DesktopHost`, `AppDefinition`, `DesktopWindow`, `VirtualFileSystem` subset, `Settings` subset) and `declare module` entries for the few vendored modules our tests import directly (for example `vendor/win98/packages/core/index.js`).
- The vendored desktop is loaded by side-effect import (`await import('../vendor/win98/main.js')`) and reached through `window.win98`, which upstream sets. Our code never imports upstream internals at runtime except through this entry.

### Scripts and why Vite replaces upstream tooling

| Script | Command | Notes |
|---|---|---|
| `dev` | `vite` | developer runs this manually; `predev` runs `assets` |
| `build` | `tsc --noEmit && vite build` | outputs `dist/`; `prebuild` runs `assets` |
| `preview` | `vite preview` | serve the built site |
| `assets` | `tsx tools/optimize-backdrops.ts` | regenerates stale files in `public/backdrops/` |
| `test` | `vitest --run` | our unit, property, asset and smoke tests |
| `test:upstream` | `npm --prefix vendor/win98 test` | upstream `tests/core.test.mjs`, must stay green |
| `check:upstream` | `npm --prefix vendor/win98 run check` | upstream `scripts/check.mjs` |
| `typecheck` | `tsc --noEmit` | |
| `lint` | `eslint src tests tools` | bans `innerHTML` assignment in `src/`; bans `assets/background` string literals outside `scene.config.ts` and `tools/` |

Upstream `serve.mjs` and `build-pages.mjs` are kept unmodified so the vendored tree can still be run and verified on its own (step 5 of the import procedure). They are not used for WEBXORCISM's dev server or deploy because they cannot compile TypeScript or SCSS, and two build pipelines would produce two different sites. The upstream `.github/workflows/pages.yml` stays in the vendored folder, where GitHub ignores it.

## Sequence Diagrams

### Boot to desktop

```mermaid
sequenceDiagram
    participant U as User
    participant M as main.ts
    participant P as Persistence (ours)
    participant S as SceneLayout / BackdropView
    participant B as Boot FSM
    participant A as AudioController
    participant V as BootView
    participant H as bridge/host.ts
    participant W as vendor main.js (sys)

    M->>P: loadSave(localStorage)
    P-->>M: SaveData | null
    M->>M: createKernel()
    M->>S: mountScene(store): fit, show store.scene.backdrop
    S->>S: pickFormat(), load + decode backdrop
    B-->>V: phase "off" -> power-on prompt
    U->>V: click / key (user gesture)
    V->>A: unlock()
    V->>B: POWER_ON -> "post"
    A->>A: startHum(), hddSeek()
    V-->>U: POST text (skippable)
    V->>B: POST_DONE -> "splash"
    M->>H: loadDesktop(kernel)
    H->>H: globalThis.__WEBXORCISM_EXTENSIONS__ = [installSera]
    H->>W: import('vendor/win98/main.js')
    W->>W: vfs.init(), registerExplorer, registerBrowser
    W->>H: P-02 hook: installSera(sys)
    H->>W: sys.registerApp(terminal), seed files, bind events
    W->>W: installShell, register packages, remove #startup, body.dataset.ready = "true"
    H-->>M: host ready
    M->>S: runPointerSelfTest() (scaled mode)
    M->>B: SPLASH_DONE -> "desktop"
```

### Backdrop change

```mermaid
sequenceDiagram
    participant G as GameModule (later spec)
    participant St as Store<GameState>
    participant BV as BackdropView
    participant F as backdrop FSM (pure)
    participant D as DOM (layer-a / layer-b)

    G->>St: scene.setBackdrop('l6-crimson')  (reducer: setBackdrop)
    St-->>BV: select(scene.backdrop) fires
    BV->>F: step(view, request l6-crimson)
    F-->>BV: [load l6-crimson]
    BV->>D: hidden layer.src = backdrops/l6-crimson.avif; await decode()
    BV->>F: step(view, loaded l6-crimson)
    alt prefers-reduced-motion
        F-->>BV: [swap l6-crimson]
        BV->>D: hidden layer opacity 1, visible layer opacity 0 (no transition)
    else
        F-->>BV: [fade l6-crimson 600ms]
        BV->>D: opacity transition 600 ms
        D-->>BV: transitionend
        BV->>F: step(view, fade-done l6-crimson)
    end
```

### Terminal command execution

```mermaid
sequenceDiagram
    participant U as User
    participant T as Terminal view
    participant S as Shell
    participant R as CommandRegistry
    participant F as PosixFs adapter
    participant V as upstream vfs
    participant E as EventBus
    participant A as AudioController

    U->>T: "cat notes.txt | grep ghost > out.txt" + Enter
    T->>S: run(line, session)
    S->>S: tokenize -> parse -> Script
    S->>R: get("cat"), get("grep")
    S->>F: readFile("/home/op/notes.txt")
    F->>V: stat/read "C:/home/op/notes.txt"
    F->>E: fs:read
    E->>A: hddSeek()
    S->>F: writeFile("/home/op/out.txt", stdout)
    F->>V: write "C:/home/op/out.txt"
    F->>E: fs:write
    S-->>T: ExecResult
    alt exitCode != 0
        T->>E: sys:error
        E->>A: beep(800)
    end
    T-->>U: output rendered with textContent
```

### Window drag in scaled mode

```mermaid
sequenceDiagram
    participant U as User
    participant R as PointerRemap (capture listener on window)
    participant WM as upstream WindowManager
    participant D as DOM

    U->>D: pointerdown on .titlebar (browser hit-tests through the scale transforms)
    D->>R: capture phase: event target inside #os-root
    R->>R: (lx, ly) = viewportToOs(map, clientX, clientY); define own clientX/clientY on event
    R-->>WM: event continues to title bar listener
    WM->>WM: start = { pointerX: e.clientX (OS px), ... }
    loop pointermove (captured)
        R->>R: remap clientX/clientY
        WM->>WM: dx, dy in OS logical px; rAF applyRect
    end
    U->>D: pointerup
```

## Components and Interfaces

### Component 1: DesktopHost bridge (`src/bridge/host.ts`, `src/types/win98.d.ts`)

**Purpose**: Typed access to the vendored desktop, its load lifecycle, and the registration hook.

**Interface**:
```typescript
// src/types/win98.d.ts (subset we rely on; upstream documents the full contract in ARCHITECTURE.md)
export interface DesktopWindow {
  id: string; el: HTMLElement; body: HTMLElement; title: string;
  rect: { x: number; y: number; width: number; height: number };
  appId: string | null; closed: boolean; minimized: boolean; maximized: boolean;
  onBeforeClose: null | (() => boolean | Promise<boolean>);
  setTitle(title: string): void; close(): Promise<boolean>; focus(): void; addCleanup(fn: () => void): void;
}
export interface AppDefinition {
  id: string; title: string; icon: string;
  open(args?: Record<string, unknown>): DesktopWindow | Promise<DesktopWindow>;
}
export interface Win98Settings {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
  subscribe(listener: (change: { key: string }) => void): void;
}
export interface Win98Volume extends EventTarget {
  init(): Promise<unknown>;
  stat(path: string): Win98Entry | null;
  exists(path: string): boolean;
  list(path: string): Win98Entry[];
  write(path: string, content: string): unknown;
  flush(): Promise<void>;
  lastError?: unknown;
  // mkdir/delete/move/copy/read method names are confirmed against vendor/win98/packages/core at import
  // time and declared here; PosixFs depends only on this file.
}
export interface Win98Entry {
  path: string; name: string; type: 'file' | 'directory';
  content?: string; mime?: string; size?: number; created?: number; modified?: number;
  flags?: Record<string, unknown>;
}
export interface DesktopHost {
  apps: Map<string, AppDefinition>; events: EventTarget; vfs: Win98Volume; settings: Win98Settings;
  wm: Win98WindowManager; errors: { app?: string; module?: string; message: string }[];
  registerApp(app: AppDefinition): void;
  open(id: string, args?: Record<string, unknown>): Promise<DesktopWindow | null>;
  openPath(path: string): Promise<unknown>;
  execute(command: string): Promise<unknown>;
  icon(name: string, size?: number): string;
  dialog(options: Record<string, unknown>): Promise<unknown>;
  notify(message: string): void;
}
export interface Win98WindowManager extends EventTarget {   // dispatches 'change'
  list(): DesktopWindow[];
  focus(win: DesktopWindow): void;
  applyRect(win: DesktopWindow): void;
}
declare global { interface Window { win98?: DesktopHost } }
```

```typescript
// src/bridge/host.ts
export type HostExtension = (sys: DesktopHost) => void | Promise<void>;

export function loadDesktop(extensions: HostExtension[], opts: { timeoutMs: number }): Promise<Result<DesktopHost, HostError>>;
export function windowFactory(host: DesktopHost): (opts: WindowOptions) => DesktopWindow; // wraps upstream wm window creation
export type HostError = { code: 'LOAD_FAILED' | 'TIMEOUT' | 'PACKAGE_FAILED'; message: string };
```

**Responsibilities**:
- Set `globalThis.__WEBXORCISM_EXTENSIONS__` before the dynamic import so patch P-02 runs our extensions in the right boot slot.
- Resolve when `document.body.dataset.ready === 'true'` (upstream's own ready signal) or reject with `TIMEOUT` (default 15 s) or `LOAD_FAILED` (upstream replaced `#startup` with its error panel).
- Report upstream `sys.errors` entries with a `module` field as `PACKAGE_FAILED` warnings without failing the boot.
- Provide `windowFactory`, the single place that knows how upstream creates a window (the exact `wm` creation method is confirmed at import and wrapped here).

### Component 2: Host event bridge (`src/bridge/host-events.ts`)

**Purpose**: Translate upstream events into typed `EventBus` events for the game layer and audio.

**Interface**:
```typescript
export function bindHostEvents(host: DesktopHost, bus: EventBus<SeraEvents>): Unsubscribe;
export function diffWindows(prev: WindowSnapshot[], next: WindowSnapshot[]): WindowDelta[];   // pure
export interface WindowSnapshot { id: string; appId: string | null; minimized: boolean; active: boolean }
export type WindowDelta =
  | { type: 'wm:open'; id: string; appId: string | null }
  | { type: 'wm:close'; id: string }
  | { type: 'wm:focus'; id: string | null }
  | { type: 'wm:minimize'; id: string };
```

**Responsibilities**:
- On each upstream `wm` `change` event, snapshot `wm.list()`, run `diffWindows`, emit the deltas in the order open, focus/minimize, close.
- Forward upstream volume events (at least `storageerror`; any change event upstream exposes) as `fs:external-change` / `sys:storage-error`.
- Forward upstream `settings` changes of `muted` and `volume` to the `AudioController`.

### Component 3: PosixFs adapter (`src/bridge/volume-fs.ts`, `src/core/posix-path.ts`)

**Purpose**: Present the upstream case-insensitive, drive-letter volume as a POSIX tree for Terminal and the game layer.

**Mapping decision**:
- POSIX `/` is the root of drive `C:`. `/a/b` ↔ `C:/a/b`. Segments map one to one; spaces and display case are preserved.
- Other drives, if the upstream volume has any, appear as `/mnt/<letter>` (`/mnt/a/x` ↔ `A:/x`). The top-level name `mnt` on `C:` is reserved and hidden from Terminal.
- Backslashes never appear in POSIX paths. Upstream paths returned to the shell are converted with `toPosix` before display.
- Home is `/home/op` (`C:/home/op`). It is created on first boot by the seed step, so Explorer shows it as `C:\home\op`.

**Case-insensitivity implications** (the volume compares case-insensitively and preserves display case):
- `touch README` when `readme` exists updates the existing file; its display name stays `readme`. `mkdir Docs` when `docs` exists fails with `EEXIST`.
- `mv readme README` is a case-only rename, which upstream supports; the adapter passes it through instead of treating it as a no-op.
- `ls` sorts by display name with a case-insensitive comparison, then by code unit, to give a stable order.
- Tab completion matches prefixes case-insensitively and completes to the stored display case.
- `resolvePath` stays purely lexical and case-preserving; equality checks between paths use `samePath(a, b)` (case-folded) wherever the adapter decides "same node".

**Interface**:
```typescript
// pure (src/core/posix-path.ts)
export function resolvePath(cwd: AbsPath, input: string, home: AbsPath): AbsPath;
export function toVolume(p: AbsPath): Result<VolumePath, PathError>;  // '/home/op' -> 'C:/home/op'; '/mnt/a/x' -> 'A:/x'
export function toPosix(v: string): Result<AbsPath, PathError>;       // accepts '/' or '\\', any drive letter case
export function samePath(a: AbsPath, b: AbsPath): boolean;            // case-insensitive canonical comparison
export function isValidSegment(s: string): boolean;

// adapter (src/bridge/volume-fs.ts)
export interface PosixFs {
  stat(path: AbsPath): Result<NodeInfo, FsError>;
  exists(path: AbsPath): boolean;
  readdir(path: AbsPath): Result<NodeInfo[], FsError>;
  readFile(path: AbsPath): Result<string, FsError>;
  writeFile(path: AbsPath, content: string, opts?: { append?: boolean }): Result<void, FsError>;
  mkdir(path: AbsPath, opts?: { parents?: boolean }): Result<void, FsError>;
  remove(path: AbsPath, opts?: { recursive?: boolean }): Result<void, FsError>;   // upstream delete -> Recycle Bin
  move(from: AbsPath, to: AbsPath): Result<void, FsError>;
  setReadOnly(path: AbsPath, readOnly: boolean): Result<void, FsError>;           // only if upstream exposes a flag setter
  flush(): Promise<void>;
}
export function createPosixFs(vol: Win98Volume, bus: EventBus<SeraEvents>): PosixFs;
```

**Responsibilities**:
- Convert paths, call the upstream volume, convert upstream exceptions or `null` results into `FsError` codes, never throw.
- Emit `fs:read`, `fs:write`, `fs:mkdir`, `fs:remove`, `fs:move` after successful operations and `fs:denied` when upstream rejects a write to a read-only file.
- Treat binary entries (content that is a `data:` URL) as binary: `readFile` returns `EBINARY`, and `cat` prints `cat: NAME: binary file` instead of the data URL.
- Replace the old rwx permission model: the only permission is upstream's read-only flag. There is a single user (`op`); `root` is cosmetic.
- `remove` uses upstream delete, which moves the subtree into one recoverable Recycle Bin group. This matches the desktop's behaviour and is safer for players.

### Component 4: Shell (Terminal engine, `src/core/shell/`)

**Purpose**: Tokenise, parse and execute Bash-like command lines against `CommandRegistry` and `PosixFs`.

**Interface**:
```typescript
export function tokenize(line: string, env: Env): Result<Token[], ShellSyntaxError>;
export function parse(tokens: Token[]): Result<Script, ShellSyntaxError>;
export function quote(arg: string): string;
export async function execute(script: Script, session: ShellSession, deps: ShellDeps): Promise<ExecResult>;

export interface ShellSession {
  user: string; hostname: string; cwd: AbsPath; home: AbsPath;
  env: Env;            // USER, HOME, PWD, HOSTNAME, SHELL, ?
  history: string[];
}
export interface ShellDeps { commands: CommandRegistry; fs: PosixFs; bus: EventBus<SeraEvents>; store: Store<GameState>; host: HostApi }
export interface ExecResult { exitCode: number; stdout: string; stderr: string; session: ShellSession; clear: boolean; exit: boolean }
```

**Supported grammar**: words with single quotes, double quotes, backslash escapes; `$VAR`, `${VAR}`, `$?` expansion (not inside single quotes); pipelines `|`; lists `;`, `&&`, `||`; redirections `>` and `>>` (stdout only). Globs, subshells, here-docs and job control are out of scope; `*`, `?`, `(`, `)`, `<`, `&` are literal word characters unless part of `&&` or `||`.

**Responsibilities**: Bash-like syntax errors with a column (`bash: syntax error near unexpected token '|'`); string-buffered pipelines; exit codes `0` ok, `1` error, `2` usage/syntax, `126` permission denied, `127` command not found.

### Component 5: CommandRegistry and built-ins

```typescript
export interface CommandContext {
  argv: string[]; stdin: string;
  out(text: string): void; err(text: string): void;
  session: Readonly<ShellSession>;
  setCwd(path: AbsPath): void; setEnv(key: string, value: string | null): void;
  fs: PosixFs; bus: EventBus<SeraEvents>; store: Store<GameState>;
  host: HostApi;                   // narrow: open(appId, args), openPath(posixPath), closeSelf()
}
export interface CommandDef {
  name: string; summary: string; usage: string; hidden?: boolean;
  run(ctx: CommandContext): number | Promise<number>;
  complete?(argIndex: number, partial: string, ctx: CommandContext): string[];
}
export interface CommandRegistry {
  register(def: CommandDef): Unsubscribe;   // same name shadows; unsubscribe restores previous
  get(name: string): CommandDef | undefined;
  list(opts?: { includeHidden?: boolean }): CommandDef[];
}
```

**Core built-ins**: `help`, `ls [-a] [-l]`, `cd`, `pwd`, `cat`, `echo [-n]`, `mkdir [-p]`, `touch`, `rm [-r]`, `mv`, `grep [-i] [-v] PATTERN [FILE]` (fixed string), `head [-n N]`, `clear`, `history`, `whoami`, `hostname`, `uname [-a]`, `date`, `chmod +w|-w FILE` (maps to the read-only flag; prints `chmod: not supported` if the upstream volume has no flag setter), `open FILE|APP` (POSIX path → `host.openPath(toVolume(p))`, otherwise `host.open(id)`, so `open notes.txt` launches upstream Notepad), `exit` (closes the Terminal window).

`uname -a` prints `SeraOS sera-ws01 i586 SeraOS`. These strings come from `src/brand/strings.ts`.

These are the core built-ins of M2. The walkthrough needs more: volume commands added to this set, and system commands registered by a game module. Both lists are in "Application inventory" (Terminal notes).

### Component 6: Terminal app (`src/apps/terminal/`)

**Purpose**: Terminal window registered with the upstream host.

```typescript
export function terminalApp(deps: { host: DesktopHost; kernel: KernelCtx; makeWindow: ReturnType<typeof windowFactory> }): AppDefinition;
// id: 'terminal', title: 'Terminal', icon: an existing upstream icon name for now (rebrand deferred)
```

**Responsibilities**:
- `open(args)` creates a window through `windowFactory`, builds the terminal DOM in `win.body`, starts in `args.cwd` (POSIX) or `$HOME`, and calls `win.addCleanup` to dispose subscriptions.
- Prompt `op@sera-ws01:~$`; history with Up/Down; Tab completion for commands and paths; Ctrl+C cancels the line; Ctrl+L clears.
- Output is appended as text nodes, capped at 2,000 lines.
- Keyboard events are handled on the terminal element and `stopPropagation` is called for keys the terminal consumes, so upstream global shortcuts (F6 window switching) still work when the terminal does not consume them.
- A desktop shortcut and Start Menu entry come from upstream's own registration of apps in `sys.apps`; if the shell needs a file-based shortcut, the seed step writes an upstream `.lnk` file (`{"target":"terminal"}`) on the desktop folder.

### Component 7: EventBus (`src/core/bus.ts`)

```typescript
export interface SeraEvents {
  'boot:phase': { from: BootPhase; to: BootPhase };
  'host:ready': { packagesFailed: string[] };
  'fs:read': { path: AbsPath; bytes: number };
  'fs:write': { path: AbsPath; bytes: number; created: boolean };
  'fs:remove': { path: AbsPath; kind: NodeKind };
  'fs:move': { from: AbsPath; to: AbsPath };
  'fs:mkdir': { path: AbsPath };
  'fs:denied': { path: AbsPath; op: FsOp };
  'fs:external-change': { path: AbsPath | null };    // changes made by upstream apps (Notepad, Explorer)
  'wm:open': { id: string; appId: string | null };
  'wm:close': { id: string };
  'wm:focus': { id: string | null };
  'wm:minimize': { id: string };
  'term:command': { line: string; exitCode: number; cwd: AbsPath };
  'scene:backdrop-shown': { key: BackdropKey };      // fired when a backdrop transition completes
  'scene:mode': { mode: RenderMode; reason: string };
  'sys:error': { message: string };
  'sys:storage-error': { message: string };
  'game:flag': { key: string; value: FlagValue };
  'bus:handler-error': { event: string; error: unknown };
}
export interface EventBus<E extends Record<string, unknown>> {
  on<K extends keyof E>(type: K, handler: (payload: E[K]) => void): Unsubscribe;
  once<K extends keyof E>(type: K, handler: (payload: E[K]) => void): Unsubscribe;
  onAny(handler: <K extends keyof E>(type: K, payload: E[K]) => void): Unsubscribe;
  emit<K extends keyof E>(type: K, payload: E[K]): void;
  listenerCount<K extends keyof E>(type: K): number;
  clear(): void;
}
```

**Responsibilities**: synchronous delivery in registration order to a snapshot of handlers; handler errors isolated and reported on `bus:handler-error`; re-entrant depth capped at `MAX_EMIT_DEPTH = 32`.

### Component 8: Store<GameState> (`src/core/store.ts`)

```typescript
export interface Store<S> {
  getState(): S;
  update(recipe: (prev: S) => S): void;
  subscribe(listener: (next: S, prev: S) => void): Unsubscribe;
  select<T>(selector: (s: S) => T, listener: (next: T, prev: T) => void, equals?: (a: T, b: T) => boolean): Unsubscribe;
}
```

Atomic replacement; notify only when `next !== prev`; `select` fires only when the slice changes under `equals`; deep-frozen state in development builds. Window state is not part of `GameState` because upstream owns it.

### Component 9: AudioController (`src/audio/`, `src/core/audio-plan.ts`)

**Reuse decision**: Upstream has `sys.sound.play()` (short sine-note system sounds created ad hoc in `main.js`) and a shared audio engine in `packages/media` for recording and playback. Neither provides the continuous hum bed, filtered noise clicks, square-wave PC-speaker beep, rate limiting or voice caps we need, and the media engine's API is not part of the documented host contract. We keep a separate `AudioController` with its own `AudioContext`, and leave upstream audio untouched. Both obey the same settings: our controller reads upstream `settings.get('muted')` and `settings.get('volume')` (0–100) and subscribes to changes, so the upstream tray volume control also controls our sounds.

```typescript
export interface AudioController {
  unlock(): Promise<void>;          // create/resume AudioContext inside a user gesture
  setMuted(muted: boolean): void;
  setVolume(v: number): void;       // 0..1 master gain (upstream volume / 100)
  startHum(): void; stopHum(): void;
  click(): void;
  beep(freqHz?: number, ms?: number): void;   // default 800 Hz square, 250 ms
  hddSeek(bytes: number): void;
  dispose(): void;
}
export function bindAudio(audio: AudioController, bus: EventBus<SeraEvents>, settings: Win98Settings | null): Unsubscribe;
```

| Sound | Graph | Envelope |
|---|---|---|
| CRT hum | 60 Hz sine + 120 Hz sine (−12 dB) + 15.7 kHz sine (−30 dB) + noise through lowpass 400 Hz | fade in 1.5 s to −32 dBFS |
| Click | 5 ms white-noise buffer → bandpass 3 kHz, Q 2 | attack 1 ms, decay 25 ms |
| PC speaker beep | square `OscillatorNode` 800 Hz → gain | 250 ms, 5 ms release |
| HDD seek | 1–6 noise bursts (3 ms) → bandpass 1.2–2.5 kHz, gaps 20–70 ms | per-burst decay 15 ms |

**Responsibilities**: no-op before `unlock()` (calls dropped, not queued); `MAX_VOICES = 12`; `hddSeek` at most once per 120 ms, `click` at most once per 15 ms; disconnect nodes on `ended`. Clicks are triggered by our pointer-down listener on `#os-root` (capture, passive), not by upstream code.

### Component 10: SceneLayout, scene-fit math and PointerRemap (`src/scene/`, `src/core/scene-fit.ts`)

**Purpose**: Contain-fit the 1920×1080 scene to the browser viewport, place the 800×600 `#os-root` on the measured screen rectangle with a uniform scale, and keep pointer input correct for the unmodified upstream code.

```typescript
// src/core/scene-fit.ts (pure)
export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
export interface Fit { scale: number; offsetX: number; offsetY: number }      // outer = offset + inner * scale
export interface OsMap { scale: number; originX: number; originY: number }  // viewport = origin + os * scale

export function containFit(outer: Size, inner: Size): Fit;                    // uniform, maximal, centred
export function computeSceneFit(viewport: Size, image?: Size): Fit;           // image px -> viewport px
export function computeScreenFit(screen: Rect, os: Size): Fit;                // OS px -> image px (offsets in image px)
export function composeOsMap(scene: Fit, screen: Fit): OsMap;                 // OS px -> viewport px
export function imageToViewport(scene: Fit, p: Point): Point;
export function viewportToImage(scene: Fit, p: Point): Point;
export function osToViewport(m: OsMap, p: Point): Point;
export function viewportToOs(m: OsMap, p: Point): Point;
export function osRectInImage(screen: Fit, os: Size): Rect;                   // for containment checks and CSS

// src/scene/scene.ts
export type RenderMode = 'flat' | 'scaled';
export function mountScene(root: HTMLElement, store: Store<GameState>, bus: EventBus<SeraEvents>): SceneHandle;
export interface SceneHandle {
  osRoot: HTMLElement;
  mode(): RenderMode;
  osMap(): OsMap | null;                          // null in flat mode
  setBackdrop(key: BackdropKey): void;            // store.update(s => setBackdrop(s, key))
  preloadBackdrop(key: BackdropKey): Promise<void>;
  runPointerSelfTest(): boolean;
  dispose(): void;
}

// src/scene/pointer-remap.ts
export function installPointerRemap(osRoot: HTMLElement, getMap: () => OsMap | null): Unsubscribe;
```

**Pointer-coordinate risk**: Upstream code reads `event.clientX/clientY` and `getBoundingClientRect()` and assumes they share an untransformed coordinate space with CSS `left/top`. For example, the window manager drags by `start.x + (latest.clientX - start.pointerX)`, context menus open at `e.clientX, e.clientY` inside `#menu-layer`, and the desktop rubber band and Paint compute `e.clientX - rect.left`. With a total scale `k = sceneScale × osScale ≠ 1`, a pointer delta of `d` viewport px moves a window by `d` OS px, which renders as `d × k` viewport px, so the window drifts away from the cursor; absolute positions are off by the scene and screen offsets as well. Browser hit-testing is correct through CSS transforms, so clicks land on the right element; only coordinate arithmetic is wrong.

**Options re-evaluated for a pure uniform 2D scale**:

| Option | What it fixes | Caveats | Verdict |
|---|---|---|---|
| CSS `zoom: k` on `#os-root` | Layout-level scaling; fixed-position children size correctly | `zoom` is in all current engines (Firefox only since 126; Chrome changed to the standardized behaviour in [Chrome 128](https://developer.chrome.com/release-notes/128), which realigned several JS geometry APIs with the spec). Under the standardized model, event `clientX` and `getBoundingClientRect()` are reported in viewport px while `style.left` and `offsetLeft` stay in the element's own unzoomed px, so upstream's `left += Δ clientX` still drifts by factor `k`. Older Chromium and Safari report geometry inside zoomed subtrees differently, so results would vary by browser version. `zoom` also does not make `#os-root` a containing block for `position: fixed` children. Content was rephrased for compliance with licensing restrictions. | rejected: does not remove the arithmetic error and adds cross-browser variance |
| `transform: scale` + patch upstream `window-manager` drag/resize to divide deltas by `k` | Window drag and resize | Fixes only those two call sites. Menus, rubber band, Paint, Minesweeper, icon drag and drop and every other `clientX` user stay wrong unless each is patched, which means patches across many packages | rejected: too many patches for incomplete coverage |
| `transform: scale` + affine `PointerRemap` shim | Every upstream reader of `clientX/Y`, `getBoundingClientRect`, `elementFromPoint` inside `#os-root` | Global DOM API wrapping, scoped to `#os-root`; needs a self-test | **primary** |
| `flat` mode (no scaling) | Everything, natively | OS is 800×600 CSS px and not aligned with the monitor glass | **fallback** |

The previous design's shim had to invert a homography and walk offset chains. With a pure scale the map is affine, exact, and the same for every point, so the shim reduces to arithmetic:

1. Capture-phase listeners on `window` for `pointer*`, `mouse*`, `click`, `dblclick`, `contextmenu`, `wheel` and `drag*` events. If `event.target` is inside `#os-root`, the shim defines own properties `clientX`, `clientY`, `x`, `y`, `pageX`, `pageY` on the event instance with `viewportToOs(map, native)`, and `movementX/Y` divided by `map.scale`. The native values remain as `event.__clientX/__clientY`.
2. `Element.prototype.getBoundingClientRect` and `getClientRects` are wrapped: for elements inside `#os-root`, each native rect is mapped with `viewportToOs` (corner-wise; exact because the map is a uniform scale plus translation). Elements outside `#os-root` get native values.
3. `document.elementFromPoint` and `elementsFromPoint` are wrapped: a point inside `[0, 800] × [0, 600]` that came from remapped coordinates is converted with `osToViewport` before native hit-testing. Our own scene code keeps saved references to the native functions.
4. `installPointerRemap` runs before upstream is imported, so the capturing `window` listener runs before any upstream listener (upstream listens on descendants or `document`).

**Self-test** (`runPointerSelfTest`, after `host:ready`, scaled mode only):
- The wrapped `getBoundingClientRect()` of `#taskbar` equals its expected OS layout box `(0, 572, 800, 28)` within 0.5 px.
- A synthetic `pointerdown` dispatched at `osToViewport(map, (400, 300))` on `#os-root` is observed by a test listener with `clientX/clientY ≈ (400, 300)` within 0.5 px.
- `elementFromPoint(400, 586)` (taskbar centre, OS px) returns `#taskbar` or a descendant.
- On failure the scene switches to `flat`, emits `scene:mode` with the reason, and logs a console warning.

**Text and icon sharpness**: no `will-change: transform` on `#stage` or `#os-root`, so Chromium re-rasterises content at the final scale after resize instead of stretching a cached bitmap. Upstream pixel icons may soften at non-integer scales; `image-rendering: pixelated` on upstream icon `img`s is an optional tweak, tested in S12.

### Component 11: Backdrop manager (`src/core/backdrop.ts`, `src/scene/backdrop-view.ts`, `src/scene/scene.config.ts`)

**Purpose**: Show the backdrop selected by `GameState.scene.backdrop`, preload backdrops when a caller asks for them, and crossfade between variants. The order in which backdrops are shown, and therefore which ones are worth preloading, is decided by the game spec.

```typescript
// src/core/backdrop.ts (pure)
export const LIGHT_LEVELS = [10, 6] as const;                         // 10 = brighter, 6 = dimmer; enumeration order only
export const BLOOD_VARIANTS = ['none', 'crimson', 'deep', 'pure'] as const;   // enumeration order only; no story order implied
export type LightLevel = (typeof LIGHT_LEVELS)[number];
export type BloodVariant = (typeof BLOOD_VARIANTS)[number];
export type BackdropKey = `l${LightLevel}-${BloodVariant}`;           // 'l10-none' | 'l10-crimson' | ... | 'l6-pure'
export const BACKDROP_KEYS: readonly BackdropKey[];                   // all 8, light-major order
export const DEFAULT_BACKDROP: BackdropKey = 'l10-none';

export function backdropKey(light: LightLevel, blood: BloodVariant): BackdropKey;
export function parseBackdropKey(key: BackdropKey): { light: LightLevel; blood: BloodVariant };
export function isBackdropKey(x: unknown): x is BackdropKey;

// transition state machine, driven by backdrop-view.ts
export interface BackdropView { shown: BackdropKey; loading: BackdropKey | null; fading: BackdropKey | null }
export type BackdropEvent =
  | { t: 'request'; key: BackdropKey }
  | { t: 'loaded'; key: BackdropKey }
  | { t: 'load-failed'; key: BackdropKey }
  | { t: 'fade-done'; key: BackdropKey };
export type BackdropCmd =
  | { t: 'load'; key: BackdropKey }
  | { t: 'fade'; key: BackdropKey; ms: number }
  | { t: 'swap'; key: BackdropKey }
  | { t: 'shown'; key: BackdropKey };
export const CROSSFADE_MS = 600;
export function backdropStep(v: BackdropView, ev: BackdropEvent, reducedMotion: boolean): [BackdropView, BackdropCmd[]];

// src/scene/scene.config.ts (DOM-free data; the only place source file names appear)
export const BACKDROP_SOURCES: Readonly<Record<BackdropKey, string>> = {
  'l10-none':    'monitor_level_10_light.png',
  'l10-crimson': 'monitor_level_10_light_crimson_blood_current.png',
  'l10-deep':    'monitor_level_10_light_deep_blood_current.png',
  'l10-pure':    'monitor_level_10_light_pure_blood_current.png',
  'l6-none':     'monitor_level_6_light.png',
  'l6-crimson':  'monitor_level_6_light_crimson_blood.png',
  'l6-deep':     'monitor_level_6_light_deep_blood.png',
  'l6-pure':     'monitor_level_6_light_pure_blood.png',
};
export type BackdropFormat = 'avif' | 'webp' | 'png';
export const BACKDROP_FORMATS: readonly BackdropFormat[] = ['png'];   // M1; M3 sets ['avif', 'webp', 'png']
export const backdropUrl = (key: BackdropKey, fmt: BackdropFormat) => `backdrops/${key}.${fmt}`;
```

**Responsibilities**:
- `BackdropView` owns two stacked `<img>` layers in `#stage`, below `#screen-host`. It subscribes with `store.select(s => s.scene.backdrop, …)` and feeds `request` events to `backdropStep`, then executes the returned commands.
- `load`: set the hidden layer's `src` and `await img.decode()`. On decode failure it retries once with the next format (`avif → webp → png`) before reporting `load-failed`; the current backdrop stays visible.
- `fade`: CSS `opacity` transition of `CROSSFADE_MS` on both layers; `transitionend` (or a timeout of `CROSSFADE_MS + 100` ms) reports `fade-done`. `swap`: change opacity without transition. `shown`: emit `scene:backdrop-shown`.
- Reduced motion: `matchMedia('(prefers-reduced-motion: reduce)')` is read on every `loaded` event, so a change in OS settings applies to the next transition.
- Preloading on request: `preloadBackdrop(key)` (exposed as `ctx.scene.preloadBackdrop`) fetches the key with `new Image()` + `decode()` at idle (`requestIdleCallback`, falling back to `setTimeout`). The view does not guess which backdrop comes next; callers (the game spec) decide what to preload. A `request` for a key already in the cache skips the network fetch. Decoded images are kept in a small LRU (3 entries) to cap memory (a decoded 1920×1080 RGBA image is about 8 MB).
- Game modules change the backdrop only through `ctx.scene.setBackdrop(key)` or by updating `scene.backdrop` in the store. Story triggers are out of scope for this spec.

### Component 12: Boot state machine (`src/core/boot.ts`)

```typescript
export type BootPhase = 'off' | 'post' | 'splash' | 'desktop' | 'shutdown' | 'halted' | 'panic';
export type BootEvent = 'POWER_ON' | 'POST_DONE' | 'SPLASH_DONE' | 'SHUTDOWN' | 'SHUTDOWN_DONE' | 'PANIC' | 'RESET';

export const BOOT_TRANSITIONS: Readonly<Record<BootPhase, Partial<Record<BootEvent, BootPhase>>>> = {
  off:      { POWER_ON: 'post' },
  post:     { POST_DONE: 'splash', PANIC: 'panic' },
  splash:   { SPLASH_DONE: 'desktop', PANIC: 'panic' },
  desktop:  { SHUTDOWN: 'shutdown', PANIC: 'panic' },
  shutdown: { SHUTDOWN_DONE: 'halted' },
  halted:   { POWER_ON: 'post' },
  panic:    { RESET: 'post' },
};
export function bootStep(phase: BootPhase, ev: BootEvent): BootPhase;   // invalid event -> same phase
```

- `splash` covers the upstream load: our phase stays `splash` while upstream shows its own `#startup` screen, and `SPLASH_DONE` fires when `loadDesktop` resolves. A `LOAD_FAILED` or `TIMEOUT` result fires `PANIC`.
- The vendored desktop is imported only once per page. `RESET` from `panic` and `POWER_ON` from `halted` reload the page (`location.reload()`) after our state is saved, because upstream `main.js` boots as a module side effect and cannot be re-run.
- Upstream "Shut Down" calls `sys.shutdown()`. Our extension wraps `sys.shutdown` (assigned on the `sys` object, not a file patch) to fire `SHUTDOWN` before delegating, and fires `SHUTDOWN_DONE` when upstream shows its session-end screen.
- `panic` is our own amber-on-black "SeraOS Fatal Exception" screen in `#boot-overlay`, a hook for the game layer.
- Stage 2 Phase 1 adds phases for the `Press F8` prompt, the distorted logo and hang, the F8 menu and a Safe Mode boot (M8). They are designed in the boot spec of M8; the selected boot mode is stored in the sim model (`SimState.bootMode`).
- The backdrop is visible from phase `off` onward; the screen rect shows black until `post`.

### Component 13: Persistence of our state (`src/core/persistence.ts`)

```typescript
export const SAVE_KEY = 'webxorcism:save';
export const SAVE_VERSION = 2;               // v2: no filesystem snapshot, no window layout; adds scene.backdrop
export interface SaveData { version: number; savedAt: number; state: PersistedState }
export function encodeSave(state: GameState, now: number): string;
export function decodeSave(raw: string): Result<SaveData, SaveError>;
export function migrate(data: unknown): Result<SaveData, SaveError>;
export function bindAutosave(store: Store<GameState>, storage: Storage, debounceMs?: number): Unsubscribe;
```

The upstream volume persists itself to IndexedDB (renamed by P-03) and upstream settings persist to their own `localStorage` key. Our save holds only the session (cwd, history capped at 200), our settings, the selected backdrop and game flags. `GameModule.seed` therefore cannot run "when there is no saved FS"; seeding is guarded by the flag `core:seeded` plus a marker file `/etc/sera-release` (if either is missing, the seed runs and only creates files that do not already exist). An unknown `scene.backdrop` value in a save decodes to `DEFAULT_BACKDROP`.

### Component 14: Kernel and GameModule extension point (`src/game/module.ts`)

```typescript
export interface SceneApi {
  setBackdrop(key: BackdropKey): void;
  preloadBackdrop(key: BackdropKey): Promise<void>;
  current(): BackdropKey;                       // store value (target), not necessarily finished fading
}
export interface GameContext {
  bus: EventBus<SeraEvents>;
  store: Store<GameState>;
  fs: PosixFs;
  commands: CommandRegistry;
  host: DesktopHost;            // registerApp, open, openPath, dialog, notify
  audio: AudioController;
  scene: SceneApi;
  clock: Clock; rng: Rng;
}
export interface GameModule {
  id: string;
  seed?(fs: PosixFs): Result<void, FsError>;    // idempotent: only creates missing files
  install(ctx: GameContext): Disposable;         // register commands, apps, listeners
}
export function createKernel(opts: { save: SaveData | null; modules: GameModule[]; clock: Clock; rng: Rng; storage: Storage | null }): Kernel;
export function installSera(kernel: Kernel): HostExtension;   // run by P-02: core seed, register Terminal, bind events, install modules
```

Modules install in array order after core built-ins, so a module can shadow a core command. Apps added by modules go through `host.registerApp` inside the P-02 hook so they appear in the shell.

### Component 15: Brand seam (`src/brand/`, deferred work)

`strings.ts` holds product name, release string, hostname and prompt pieces used by **our** code. `asset-manifest.ts` maps logical ids (for example `icon.terminal`) to URLs of our own non-backdrop assets; backdrops have their own typed manifest (`BACKDROP_SOURCES`). Upstream strings ("Microsoft", "Sera Workserver 2002" in `index.html`'s startup brand, dialog titles "Windows") and upstream icons/fonts are not changed in this spec. The deferred rebrand spec will route upstream strings and `assets/asset-manifest.json` through this seam (likely via patches to `ui/icons.js` and `index.html`).

## Data Models

### Paths and results

```typescript
export type AbsPath = string & { readonly __brand: 'AbsPath' };     // POSIX canonical: leading '/', no '', '.', '..' segments, no trailing '/' except root
export type VolumePath = string & { readonly __brand: 'VolumePath' }; // upstream form: 'C:/a/b' (forward slashes, uppercase drive letter)
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type FsErrorCode = 'ENOENT' | 'ENOTDIR' | 'EISDIR' | 'EEXIST' | 'ENOTEMPTY' | 'EACCES' | 'EINVAL' | 'EBUSY' | 'EBINARY' | 'EIO';
export type FsOp = 'read' | 'write' | 'mkdir' | 'remove' | 'move' | 'chmod' | 'list';
export interface FsError { code: FsErrorCode; path: AbsPath; op: FsOp; detail?: string }
export type PathError = { code: 'EINVAL'; input: string; reason: 'no-drive' | 'bad-drive' | 'bad-segment' | 'reserved' };
export type NodeKind = 'file' | 'dir';

export interface NodeInfo {
  path: AbsPath; name: string; kind: NodeKind; size: number;
  mtime: number; readOnly: boolean; hidden: boolean; binary: boolean; mime: string | null;
}
```

**Validation rules**:
- A segment is 1–255 UTF-16 code units, not `.` or `..`, and contains none of `/ \ \0`. Upstream may enforce stricter Windows-style name rules (for example `: * ? " < > |`); the adapter surfaces those rejections as `EINVAL` with upstream's message in `detail`.
- `toVolume('/')` is `C:/`. `toVolume('/mnt')` is `EINVAL reserved`. `toPosix` accepts `c:\a\b`, `C:/a/b`, `C:\`; any other drive maps under `/mnt/<lowercase letter>`.
- `EBUSY` for removing or moving `/` or `/mnt/<letter>`.
- `EIO` when upstream throws an unrecognised error; `detail` holds its message.

### Upstream entry → NodeInfo

| Upstream field | NodeInfo field |
|---|---|
| `path` | `toPosix(path)` |
| `name` | `name` (display case) |
| `type: 'file' \| 'directory'` | `kind: 'file' \| 'dir'` |
| `size` (or `content.length` if absent) | `size`; directories report child count |
| `modified` | `mtime` |
| `flags` read-only / hidden markers (exact keys confirmed at import) | `readOnly`, `hidden`; names starting with `.` are also `hidden` |
| `content` starts with `data:` | `binary: true` |
| `mime` | `mime` |

### Seeded files (created by the core seed only if missing)

```text
C:/ (POSIX /)
├── etc/
│   ├── sera-release     "SeraOS"   (seed marker)
│   ├── motd             welcome text
│   └── hostname         "sera-ws01"
├── home/op/
│   ├── .profile
│   └── readme.txt
├── var/log/
├── var/www/             content provided by the game layer
└── tmp/
```

Upstream's own default folders (for example its documents and desktop folders) are left as upstream creates them.

### Scene configuration and backdrop manifest

```typescript
// src/scene/scene.config.ts (see "Scene geometry" and Component 11)
IMAGE_SIZE  = { width: 1920, height: 1080 }
SCREEN_RECT = { x: 433, y: 166, width: 1097, height: 827 }
OS_SIZE     = { width: 800, height: 600 }
BACKDROP_SOURCES: Record<BackdropKey, string>   // 8 entries, file names relative to assets/background/
```

**Validation rules** (checked by `tests/assets/backdrops.test.ts`, Properties 39–40):
- `Object.keys(BACKDROP_SOURCES)` equals `BACKDROP_KEYS` as a set; values are unique.
- Every source file exists, is a PNG, and is exactly 1920×1080.
- `SCREEN_RECT` lies inside `IMAGE_SIZE`; `OS_SIZE` is positive.
- After `npm run assets`, every key has `public/backdrops/<key>.{avif,webp,png}`.

### GameState

```typescript
export type FlagValue = boolean | number | string;
export interface GameState {
  boot: { phase: BootPhase };
  host: { ready: boolean; packagesFailed: string[] };
  session: { user: 'op'; hostname: string; cwd: AbsPath; home: AbsPath; env: Record<string, string>; history: string[] };
  settings: { renderMode: 'auto' | 'flat' | 'scaled'; skipPost: boolean };   // a CRT effects toggle is added with the deferred overlay
  scene: { backdrop: BackdropKey };               // target backdrop; BackdropView handles the transition
  flags: Readonly<Record<string, FlagValue>>;     // "moduleId:key"
}
export type PersistedState = Pick<GameState, 'session' | 'settings' | 'scene' | 'flags'>;

export function setBackdrop(s: GameState, key: unknown): GameState;   // reducer, see Algorithmic Pseudocode
```

**Validation rules**: `session.cwd`, `session.home` canonical; history ≤ 200 entries; flag keys match `/^[a-z0-9-]+:[A-Za-z0-9_.-]+$/`; `scene.backdrop` is a `BackdropKey` (unknown values decode to `DEFAULT_BACKDROP`); a saved `renderMode` of `'perspective'` (never released, but tolerated) decodes to `'auto'`. Mute and volume are not in `GameState`; they live in upstream settings.

### Shell AST

```typescript
export type Token =
  | { t: 'word'; value: string; col: number }
  | { t: 'op'; value: '|' | '&&' | '||' | ';' | '>' | '>>'; col: number };
export interface SimpleCommand { argv: string[]; redirects: { op: '>' | '>>'; target: string }[] }
export interface Pipeline { commands: SimpleCommand[] }                      // length >= 1
export interface AndOr { first: Pipeline; rest: { op: '&&' | '||'; pipeline: Pipeline }[] }
export interface Script { items: AndOr[] }
export interface ShellSyntaxError { message: string; col: number }
export type Env = Readonly<Record<string, string>>;
```

## Algorithmic Pseudocode

The project uses TypeScript, so algorithms are written in TypeScript.

### POSIX path resolution

```typescript
export function resolvePath(cwd: AbsPath, input: string, home: AbsPath): AbsPath {
  let raw = input;
  if (raw === '~') raw = home;
  else if (raw.startsWith('~/')) raw = home + raw.slice(1);
  const joined = raw.startsWith('/') ? raw : `${cwd}/${raw}`;
  const out: string[] = [];
  // Invariant: `out` holds only non-empty segments that are neither '.' nor '..'
  for (const seg of joined.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }   // '..' at root stays at root
    out.push(seg);
  }
  return ('/' + out.join('/')) as AbsPath;
}
```

**Preconditions:** `cwd`, `home` canonical; `input` any string (empty resolves to `cwd`).
**Postconditions:** canonical result; independent of `cwd` for absolute non-`~` input; pure; case preserved.
**Loop Invariants:** every element of `out` is a valid non-dot segment; `out` is the canonical path of the segments consumed so far.

### POSIX ↔ volume mapping

```typescript
const DRIVE_RE = /^([A-Za-z]):(?:[\\/](.*))?$/;

export function toVolume(p: AbsPath): Result<VolumePath, PathError> {
  const segs = p === '/' ? [] : p.slice(1).split('/');
  if (segs[0]?.toLowerCase() === 'mnt') {
    const letter = segs[1];
    if (!letter || !/^[a-z]$/i.test(letter) || letter.toLowerCase() === 'c')
      return err({ code: 'EINVAL', input: p, reason: 'reserved' });
    return ok(`${letter.toUpperCase()}:/${segs.slice(2).join('/')}` as VolumePath);
  }
  return ok(`C:/${segs.join('/')}` as VolumePath);
}

export function toPosix(v: string): Result<AbsPath, PathError> {
  const m = DRIVE_RE.exec(v);
  if (!m) return err({ code: 'EINVAL', input: v, reason: 'no-drive' });
  const drive = m[1]!.toUpperCase();
  const segs: string[] = [];
  // Invariant: `segs` holds only valid, non-dot segments in order
  for (const seg of (m[2] ?? '').split(/[\\/]/)) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { segs.pop(); continue; }
    if (!isValidSegment(seg)) return err({ code: 'EINVAL', input: v, reason: 'bad-segment' });
    segs.push(seg);
  }
  if (drive === 'C' && segs[0]?.toLowerCase() === 'mnt') return err({ code: 'EINVAL', input: v, reason: 'reserved' });
  const prefix = drive === 'C' ? [] : ['mnt', drive.toLowerCase()];
  const all = [...prefix, ...segs];
  return ok(('/' + all.join('/')) as AbsPath);
}

export function samePath(a: AbsPath, b: AbsPath): boolean {
  return a.toLowerCase() === b.toLowerCase();   // upstream folds case the same way (ASCII + toLowerCase); confirmed at import
}
```

**Preconditions:** `toVolume` receives a canonical `AbsPath`.
**Postconditions:** `toPosix(toVolume(p))` returns `p` for every canonical `p` not under the reserved name; `toVolume(toPosix(v))` names the same volume entry as `v` under case-insensitive comparison; both are pure.
**Loop Invariants:** see comment in `toPosix`.

### Adapter write (representative of all adapter operations)

```typescript
writeFile(path: AbsPath, content: string, opts: { append?: boolean } = {}): Result<void, FsError> {
  if (path === '/') return fail('EISDIR', path, 'write');
  const v = toVolume(path); if (!v.ok) return fail('EINVAL', path, 'write');
  const parent = vol.stat(toVolume(dirname(path)).value!);
  if (!parent) return fail('ENOENT', path, 'write');
  if (parent.type !== 'directory') return fail('ENOTDIR', path, 'write');
  const existing = vol.stat(v.value);
  if (existing?.type === 'directory') return fail('EISDIR', path, 'write');
  if (existing && isReadOnly(existing)) { bus.emit('fs:denied', { path, op: 'write' }); return fail('EACCES', path, 'write'); }
  if (existing && isBinary(existing) && opts.append) return fail('EBINARY', path, 'write');
  const next = opts.append && existing ? (existing.content ?? '') + content : content;
  try { vol.write(v.value, next); }
  catch (e) { return fail(classifyUpstreamError(e), path, 'write', String((e as Error)?.message ?? e)); }
  bus.emit('fs:write', { path, bytes: content.length, created: !existing });
  return ok(undefined);
}
```

**Postconditions:** on success `readFile(path)` returns `next`; exactly one `fs:write`; on failure the volume is unchanged (all checks happen before `vol.write`, and upstream writes are atomic per entry) and no mutation event is emitted. Persistence to IndexedDB is upstream's job; the terminal calls `fs.flush()` after each command line that mutated the volume.

### Shell tokenizer

```typescript
export function tokenize(line: string, env: Env): Result<Token[], ShellSyntaxError> {
  const tokens: Token[] = [];
  let i = 0;
  // Invariant: line[0..i) is fully converted into `tokens`; no partial word pending
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === ' ' || ch === '\t') { i++; continue; }
    const op = matchOperator(line, i);            // longest of '&&','||','>>','|',';','>'
    if (op) { tokens.push({ t: 'op', value: op, col: i }); i += op.length; continue; }
    const start = i;
    let word = '';
    // Inner invariant: `word` is the unquoted/expanded text of line[start..i)
    while (i < line.length && !isBlank(line[i]!) && !matchOperator(line, i)) {
      const c = line[i]!;
      if (c === '\\') {
        if (i + 1 >= line.length) return fail('unexpected end of line after \\', i);
        word += line[i + 1]; i += 2;
      } else if (c === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) return fail('unterminated single quote', i);
        word += line.slice(i + 1, end); i = end + 1;
      } else if (c === '"') {
        i++;
        while (i < line.length && line[i] !== '"') {
          if (line[i] === '\\' && i + 1 < line.length && '"\\$'.includes(line[i + 1]!)) { word += line[i + 1]; i += 2; }
          else if (line[i] === '$') { const [v, n] = expandVar(line, i, env); word += v; i = n; }
          else { word += line[i]; i++; }
        }
        if (i >= line.length) return fail('unterminated double quote', start);
        i++;
      } else if (c === '$') { const [v, n] = expandVar(line, i, env); word += v; i = n; }
      else { word += c; i++; }
    }
    tokens.push({ t: 'word', value: word, col: start });
  }
  return ok(tokens);
}
```

**Preconditions:** `line` has no newline. **Postconditions:** token `col`s strictly increase; unknown variables expand to `''`; `''` and `""` yield an empty word; never throws.

### Shell parser

```typescript
// script   := andor (';' andor)* ';'?
// andor    := pipeline (('&&' | '||') pipeline)*
// pipeline := command ('|' command)*
// command  := (WORD | redirect)+   with at least one WORD
// redirect := ('>' | '>>') WORD
export function parse(tokens: Token[]): Result<Script, ShellSyntaxError> {
  const p = new Cursor(tokens);
  const items: AndOr[] = [];
  while (!p.done()) {
    const a = parseAndOr(p); if (!a.ok) return a;
    items.push(a.value);
    if (p.peekOp(';')) p.next();
    else if (!p.done()) return p.unexpected();
  }
  return ok({ items });
}
```

**Postconditions:** empty input → `{ items: [] }`; every pipeline has ≥ 1 command; every command has ≥ 1 argv word.

### Script execution

```typescript
export async function execute(script: Script, session: ShellSession, deps: ShellDeps): Promise<ExecResult> {
  let s = session, out = '', errOut = '', status = Number(session.env['?'] ?? 0), clear = false, exit = false;
  for (const item of script.items) {
    if (exit) break;
    let r = await runPipeline(item.first, s, deps);
    ({ s, status } = r); out += r.stdout; errOut += r.stderr; clear ||= r.clear; exit ||= r.exit;
    for (const { op, pipeline } of item.rest) {
      if (exit) break;
      if ((op === '&&' && status !== 0) || (op === '||' && status === 0)) continue;
      r = await runPipeline(pipeline, s, deps);
      ({ s, status } = r); out += r.stdout; errOut += r.stderr; clear ||= r.clear; exit ||= r.exit;
    }
  }
  s = { ...s, env: { ...s.env, '?': String(status) } };
  return { exitCode: status, stdout: out, stderr: errOut, session: s, clear, exit };
}

async function runPipeline(pl: Pipeline, s: ShellSession, deps: ShellDeps) {
  let stdin = '', stderr = '', status = 0, clear = false, exit = false;
  // Invariant: stdin holds the stdout of the previous command ('' for the first)
  for (const cmd of pl.commands) {
    const def = deps.commands.get(cmd.argv[0]!);
    if (!def) { stderr += `bash: ${cmd.argv[0]}: command not found\n`; status = 127; stdin = ''; continue; }
    const buf = { out: '', err: '' };
    const ctx = makeContext(cmd, stdin, buf, s, deps, next => { s = next; }, () => { clear = true; }, () => { exit = true; });
    try { status = await def.run(ctx); }
    catch (e) { console.error(e); buf.err += `${cmd.argv[0]}: internal error\n`; status = 1; }
    const redir = applyRedirects(cmd.redirects, buf.out, s, deps);   // PosixFs.writeFile with append for '>>'
    if (!redir.ok) { buf.err += formatFsError(redir.error); status = 1; }
    stdin = redir.ok && cmd.redirects.length > 0 ? '' : buf.out;
    stderr += buf.err;
  }
  return { s, status, stdout: stdin, stderr, clear, exit };
}
```

**Postconditions:** pipeline status = last command's status; POSIX short-circuit for `&&`/`||`; `$?` = final status; commands change session only via `setCwd`/`setEnv`.

### Window diff (host event bridge)

```typescript
export function diffWindows(prev: WindowSnapshot[], next: WindowSnapshot[]): WindowDelta[] {
  const before = new Map(prev.map(w => [w.id, w])), after = new Map(next.map(w => [w.id, w]));
  const out: WindowDelta[] = [];
  for (const w of next) if (!before.has(w.id)) out.push({ type: 'wm:open', id: w.id, appId: w.appId });
  for (const w of next) { const b = before.get(w.id); if (b && !b.minimized && w.minimized) out.push({ type: 'wm:minimize', id: w.id }); }
  const pa = prev.find(w => w.active)?.id ?? null, na = next.find(w => w.active)?.id ?? null;
  if (pa !== na) out.push({ type: 'wm:focus', id: na });
  for (const w of prev) if (!after.has(w.id)) out.push({ type: 'wm:close', id: w.id });
  return out;
}
```

**Postconditions:** pure; `diffWindows(x, x)` is empty; ids in `wm:open` are exactly `next \ prev`, in `wm:close` exactly `prev \ next`.

### Scene fit and coordinate mapping

```typescript
export function containFit(outer: Size, inner: Size): Fit {
  const scale = Math.min(outer.width / inner.width, outer.height / inner.height);
  return {
    scale,
    offsetX: (outer.width - inner.width * scale) / 2,
    offsetY: (outer.height - inner.height * scale) / 2,
  };
}

export const computeSceneFit = (viewport: Size, image: Size = IMAGE_SIZE): Fit => containFit(viewport, image);

export function computeScreenFit(screen: Rect, os: Size): Fit {
  const f = containFit(screen, os);                       // offsets relative to the screen rect
  return { scale: f.scale, offsetX: screen.x + f.offsetX, offsetY: screen.y + f.offsetY };   // now in image px
}
// With the constants: { scale: 1.37125, offsetX: 433, offsetY: 168.125 }

export function composeOsMap(scene: Fit, screen: Fit): OsMap {
  return {
    scale: scene.scale * screen.scale,
    originX: scene.offsetX + screen.offsetX * scene.scale,
    originY: scene.offsetY + screen.offsetY * scene.scale,
  };
}

export const imageToViewport = (f: Fit, p: Point): Point => ({ x: f.offsetX + p.x * f.scale, y: f.offsetY + p.y * f.scale });
export const viewportToImage = (f: Fit, p: Point): Point => ({ x: (p.x - f.offsetX) / f.scale, y: (p.y - f.offsetY) / f.scale });
export const osToViewport = (m: OsMap, p: Point): Point => ({ x: m.originX + p.x * m.scale, y: m.originY + p.y * m.scale });
export const viewportToOs = (m: OsMap, p: Point): Point => ({ x: (p.x - m.originX) / m.scale, y: (p.y - m.originY) / m.scale });

export function osRectInImage(screen: Fit, os: Size): Rect {
  return { x: screen.offsetX, y: screen.offsetY, width: os.width * screen.scale, height: os.height * screen.scale };
}
```

**Preconditions:** all sizes have finite width and height > 0; `screen` rect has finite coordinates.
**Postconditions:** `containFit` scales uniformly, the scaled inner box fits in `outer` with equality on at least one axis, and margins are equal on opposite sides; `viewportToOs ∘ osToViewport = id` (up to floating point); `osToViewport(m, p) = imageToViewport(scene, imageOf(p))`, i.e. composing the two fits equals `composeOsMap`; all functions are pure.
**Loop Invariants:** N/A.

CSS application (scaled mode): `#stage { transform: translate(${scene.offsetX}px, ${scene.offsetY}px) scale(${scene.scale}) }`, `#os-root { left: 0; top: ${screen.offsetY - SCREEN_RECT.y}px; transform: scale(${screen.scale}) }` inside `#screen-host` positioned at `SCREEN_RECT`; all with `transform-origin: 0 0`. The values come only from `computeSceneFit` and `computeScreenFit`.

### Backdrop selection reducer and transition FSM

```typescript
export function setBackdrop(s: GameState, key: unknown): GameState {
  if (!isBackdropKey(key) || s.scene.backdrop === key) return s;      // same reference: no store notification
  return { ...s, scene: { ...s.scene, backdrop: key } };
}

export function backdropStep(v: BackdropView, ev: BackdropEvent, reducedMotion: boolean): [BackdropView, BackdropCmd[]] {
  const target = v.loading ?? v.fading ?? v.shown;
  switch (ev.t) {
    case 'request':
      if (ev.key === target) return [v, []];                                  // already heading there
      if (ev.key === v.shown) return [{ shown: v.shown, loading: null, fading: null }, [{ t: 'swap', key: v.shown }]];  // cancel
      return [{ ...v, loading: ev.key }, [{ t: 'load', key: ev.key }]];        // latest request wins
    case 'loaded':
      if (ev.key !== v.loading) return [v, []];                               // stale load
      if (reducedMotion) return [{ shown: ev.key, loading: null, fading: null }, [{ t: 'swap', key: ev.key }, { t: 'shown', key: ev.key }]];
      return [{ shown: v.shown, loading: null, fading: ev.key }, [{ t: 'fade', key: ev.key, ms: CROSSFADE_MS }]];
    case 'load-failed':
      if (ev.key !== v.loading) return [v, []];
      return [{ ...v, loading: null }, []];                                   // keep current backdrop; view logs a warning
    case 'fade-done':
      if (ev.key !== v.fading) return [v, []];
      return [{ shown: ev.key, loading: null, fading: null }, [{ t: 'shown', key: ev.key }]];
  }
}
```

**Preconditions:** `v` satisfies the view invariant: `loading !== shown`, `fading !== shown`, and `loading`, `fading` are never both non-null with equal keys.
**Postconditions:** the invariant holds on the returned view; `setBackdrop` returns `s` itself for invalid or unchanged keys and otherwise changes only `scene.backdrop`; once all requested loads and fades have completed, `shown` equals the last requested key; stale `loaded`/`fade-done` events are no-ops; pure.
**Loop Invariants:** N/A.

When a fade is running and a new key finishes loading, `backdrop-view.ts` treats the partially faded layer as the new "front" image: it snaps the fading layer to opacity 1 only after the new image is decoded, then fades again. Visually this is at most one extra 600 ms fade, never a flash of an undecoded image.

### Pointer remap (event part)

```typescript
const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout',
  'pointerenter', 'pointerleave', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu',
  'wheel', 'dragstart', 'drag', 'dragover', 'drop', 'dragend'] as const;

export function installPointerRemap(osRoot: HTMLElement, getMap: () => OsMap | null): Unsubscribe {
  const onEvent = (e: Event) => {
    const map = getMap();
    if (!map || !(e instanceof MouseEvent) || !(e.target instanceof Node) || !osRoot.contains(e.target)) return;
    if (Object.prototype.hasOwnProperty.call(e, '__clientX')) return;    // already remapped (re-dispatch)
    const nx = e.clientX, ny = e.clientY, l = viewportToOs(map, { x: nx, y: ny });
    const own = (k: string, value: number) => Object.defineProperty(e, k, { value, configurable: true });
    own('__clientX', nx); own('__clientY', ny);
    own('clientX', l.x); own('clientY', l.y); own('x', l.x); own('y', l.y); own('pageX', l.x); own('pageY', l.y);
    own('movementX', e.movementX / map.scale); own('movementY', e.movementY / map.scale);
  };
  for (const t of POINTER_EVENTS) window.addEventListener(t, onEvent, { capture: true, passive: true });
  const restoreRects = wrapRectApis(osRoot, getMap);   // rects: map corners with viewportToOs; elementFromPoint(s): osToViewport
  return () => { for (const t of POINTER_EVENTS) window.removeEventListener(t, onEvent, { capture: true }); restoreRects(); };
}
```

**Preconditions:** called once after `#os-root` exists and before upstream is imported.
**Postconditions:** every listener inside `#os-root` sees OS-px coordinates; events outside `#os-root` are untouched; `Unsubscribe` restores all wrapped APIs; with `getMap() === null` (flat mode) every event and API is native.

### Audio planning (pure)

```typescript
export function createRateLimiter(minIntervalMs: number): { tryAcquire(now: number): boolean } {
  let last = -Infinity;
  return { tryAcquire(now) { if (now - last < minIntervalMs) return false; last = now; return true; } };
}

export function planHddBursts(bytes: number, rng: Rng): number[] {
  const count = clamp(1 + Math.floor(Math.log2(1 + bytes / 512)), 1, 6);
  const offsets: number[] = [];
  let t = 0;
  // Invariant: offsets is strictly increasing, starts at 0, gaps in [20, 70]
  for (let i = 0; i < count; i++) { offsets.push(t); t += 20 + Math.floor(rng.next() * 51); }
  return offsets;
}
```

### Event dispatch

```typescript
export function createEventBus<E extends Record<string, unknown>>(): EventBus<E> {
  const map = new Map<keyof E, Set<Entry>>();
  let depth = 0;
  const bus: EventBus<E> = {
    on(type, handler) {
      const entry = { handler, active: true };
      (map.get(type) ?? map.set(type, new Set()).get(type)!).add(entry);
      return () => { entry.active = false; map.get(type)?.delete(entry); };   // idempotent
    },
    emit(type, payload) {
      if (depth >= MAX_EMIT_DEPTH) { reportOverflow(type); return; }
      const snapshot = [...(map.get(type) ?? [])];
      depth++;
      try {
        // Invariant: every active handler before the current one was invoked exactly once
        for (const entry of snapshot) {
          if (!entry.active) continue;
          try { entry.handler(payload); }
          catch (error) { if (type !== 'bus:handler-error') bus.emit('bus:handler-error' as keyof E, { event: String(type), error } as E[keyof E]); }
        }
        for (const any of anyHandlers.slice()) safeCall(any, type, payload);
      } finally { depth--; }
    },
    // once, onAny, listenerCount, clear omitted
  } as EventBus<E>;
  return bus;
}
```

### Screen-rect measurement (asset check)

```typescript
// tools/measure-screen.ts
export async function measureScreen(file: string, threshold = 200): Promise<Rect | null> {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  // Invariant: [minX..maxX] x [minY..maxY] is the bounding box of bright pixels among rows scanned so far
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * 3;
    const lum = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    if (lum > threshold) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}
```

**Postconditions:** for `monitor_level_10_light.png` and `monitor_level_6_light.png` returns `{ 433, 166, 1097, 827 }` (±1 px) as measured. Blood variants may tint the screen below the luminance threshold or add bright pixels outside it; for those files the test compares against the base image of the same light level instead (see Property 40).

## Key Functions with Formal Specifications

### toVolume() / toPosix()
```typescript
function toVolume(p: AbsPath): Result<VolumePath, PathError>
function toPosix(v: string): Result<AbsPath, PathError>
```
**Preconditions:** `p` canonical. **Postconditions:** round trips as stated above; `/mnt` and `/mnt/c` are reserved; results use `/` separators and uppercase drive letters. **Loop Invariants:** segment list stays canonical.

### PosixFs.mkdir()
```typescript
mkdir(path: AbsPath, opts?: { parents?: boolean }): Result<void, FsError>
```
**Postconditions:** an existing entry with a case-insensitively equal name → `EEXIST` (unless `parents` and it is a directory); missing parent without `parents` → `ENOENT`; with `parents`, one `fs:mkdir` per created directory, top-down. **Loop Invariants (parents):** all ancestors up to the current depth exist and are directories.

### PosixFs.remove()
```typescript
remove(path: AbsPath, opts?: { recursive?: boolean }): Result<void, FsError>
```
**Postconditions:** `/` and `/mnt/<x>` → `EBUSY`; non-empty directory without `recursive` → `ENOTEMPTY`; read-only file → `EACCES`; on success `exists(path) === false` and the subtree is in one upstream Recycle Bin group; one `fs:remove`.

### PosixFs.move()
```typescript
move(from: AbsPath, to: AbsPath): Result<void, FsError>
```
**Postconditions:** `from` is `/` → `EBUSY`; `to` inside `from` (case-insensitive prefix) → `EINVAL`; an existing directory `to` means "move into" (`to/basename(from)`); case-only rename allowed; upstream preflight failures map to `EEXIST`/`EISDIR`/`EACCES`; on failure the volume is unchanged.

### tokenize() / parse() / quote()
**Postconditions:** `quote` returns the argument unchanged if it matches `/^[A-Za-z0-9_@%+=:,./-]+$/`, else single-quotes it with `'` encoded as `'\''`; `''` for the empty string. `tokenize(argv.map(quote).join(' '), {})` yields words equal to `argv`.

### containFit() / computeScreenFit() / composeOsMap()
```typescript
function containFit(outer: Size, inner: Size): Fit
function computeScreenFit(screen: Rect, os: Size): Fit
function composeOsMap(scene: Fit, screen: Fit): OsMap
```
**Preconditions:** positive, finite sizes. **Postconditions:** `inner × scale` fits inside `outer`, touching on at least one axis; margins equal on opposite sides; `computeScreenFit(SCREEN_RECT, OS_SIZE)` = `{ scale: 1.37125, offsetX: 433, offsetY: 168.125 }`; `composeOsMap(scene, screen).scale = scene.scale × screen.scale`. **Loop Invariants:** N/A.

### setBackdrop() / backdropStep()
**Postconditions:** see "Backdrop selection reducer and transition FSM". `setBackdrop` is total over `unknown` keys and never throws.

### bootStep()
**Postconditions:** returns `BOOT_TRANSITIONS[phase][ev] ?? phase`; total.

### loadDesktop()
```typescript
function loadDesktop(extensions: HostExtension[], opts: { timeoutMs: number }): Promise<Result<DesktopHost, HostError>>
```
**Preconditions:** called at most once per page; `#os-root` contains the upstream markup; `installPointerRemap` already ran. **Postconditions:** on `ok`, every extension ran exactly once inside the P-02 slot, `window.win98 === value`, and `body.dataset.ready === 'true'`; an extension that throws is recorded in `sys.errors` and does not stop boot.

### encodeSave() / decodeSave()
**Postconditions:** `decodeSave(encodeSave(s, t))` succeeds with `state` deep-equal to the persisted projection of `s`; invalid JSON, unknown future version or schema failure → `{ ok: false }`, never throws; v1 saves (previous design, with `fs` and `wm`) migrate by dropping those fields and adding `scene: { backdrop: DEFAULT_BACKDROP }`.

## Example Usage

```typescript
// src/main.ts
import './styles/main.scss';
import { createKernel } from './core/kernel';
import { loadSave } from './core/persistence';
import { mountScene } from './scene/scene';
import { runBoot } from './scene/boot-view';
import { loadDesktop } from './bridge/host';
import { installSera } from './game/module';
import { systemClock, mathRng } from './core/deps';
import { modules } from './game';

const save = loadSave(window.localStorage);
const kernel = createKernel({ save, modules, clock: systemClock, rng: mathRng, storage: window.localStorage });
const scene = mountScene(document.getElementById('scene')!, kernel.store, kernel.bus);   // installs PointerRemap in scaled mode
kernel.attachScene(scene);                                                                // GameContext.scene

runBoot(kernel, scene, {
  loadDesktop: () => loadDesktop([installSera(kernel)], { timeoutMs: 15_000 }),
});
```

```typescript
// Inside installSera (runs in the P-02 slot of upstream boot())
export const installSera = (kernel: Kernel): HostExtension => async (sys) => {
  const fs = createPosixFs(sys.vfs, kernel.bus);
  seedCore(fs);                                                        // only missing files
  sys.registerApp(terminalApp({ host: sys, kernel: { ...kernel, fs }, makeWindow: windowFactory(sys) }));
  kernel.disposables.push(bindHostEvents(sys, kernel.bus), bindAudio(kernel.audio, kernel.bus, sys.settings));
  installModules(kernel.modules, { ...kernel.ctx, fs, host: sys });
};
```

```typescript
// Scene fit at a 1366x768 viewport
const scene = computeSceneFit({ width: 1366, height: 768 });   // { scale: 0.71111, offsetX: 0.333, offsetY: 0 }
const screen = computeScreenFit(SCREEN_RECT, OS_SIZE);          // { scale: 1.37125, offsetX: 433, offsetY: 168.125 }
const map = composeOsMap(scene, screen);                        // { scale: 0.97511, originX: 308.24, originY: 119.56 }
viewportToOs(map, osToViewport(map, { x: 400, y: 300 }));       // ≈ { x: 400, y: 300 }
```

```typescript
// Backdrop changes from game code (story triggers belong to the later GameModule spec)
ctx.scene.setBackdrop('l10-crimson');                // crossfades (or swaps under reduced motion)
ctx.store.update(s => setBackdrop(s, 'l6-deep'));    // equivalent store-driven form
ctx.scene.setBackdrop('nope' as BackdropKey);        // ignored: state unchanged
```

```typescript
// Path mapping
toVolume('/home/op/notes.txt' as AbsPath);   // ok 'C:/home/op/notes.txt'
toPosix('c:\\Home\\OP\\Notes.TXT');          // ok '/Home/OP/Notes.TXT' (display case preserved)
toPosix('A:/disk1/readme');                  // ok '/mnt/a/disk1/readme'
samePath('/home/op' as AbsPath, '/HOME/Op' as AbsPath);   // true
```

```typescript
// Shell, interacting with upstream apps
const r = await runLine(`echo "boo $USER" > ~/ghost.txt && open ~/ghost.txt`, session, deps);
// r.exitCode === 0; upstream Notepad opens C:/home/op/ghost.txt showing "boo op"
```

```typescript
// Game module (future layer)
export const hauntingModule: GameModule = {
  id: 'haunt',
  seed: (fs) => fs.exists('/var/www/index.html' as AbsPath) ? ok(undefined)
                : fs.writeFile('/var/www/index.html' as AbsPath, '<!-- something is wrong -->'),
  install(ctx) {
    const offCmd = ctx.commands.register({ name: 'exorcise', summary: '???', usage: 'exorcise PID', hidden: true,
      run: c => { c.out('the process resists.\n'); ctx.bus.emit('sys:error', { message: 'resisted' }); return 1; } });
    const offWin = ctx.bus.on('wm:open', ({ appId }) => {
      if (appId === 'notepad') ctx.store.update(s => ({ ...s, flags: { ...s.flags, 'haunt:openedNotepad': true } }));
    });
    return { dispose() { offCmd(); offWin(); } };
  },
};
```

## Correctness Properties

Properties are universally quantified statements (∀ means "for any"). Each maps to one fast-check property test in Vitest, except Properties 39 and 40, which are exhaustive checks over the eight real image files. They cover only WEBXORCISM's own code and assets; upstream behaviour is covered by upstream's tests plus the smoke checks below. Groups: POSIX paths and mapping (1–8), PosixFs adapter (9–15), shell (16–22), event bus (23–27), store (28–29), host event bridge (30–31), scene fit and pointer mapping (32–37), backdrops (38–43), boot, persistence and audio planning (44–48).

### Property 1: Canonical output

∀ canonical `cwd`, `home`, ∀ string `input`: `resolvePath(cwd, input, home)` starts with `/`, contains no `//`, has no `.` or `..` segment, and ends with `/` only if it equals `/`.

### Property 2: Idempotence

∀ canonical `p`, ∀ `cwd`, `home`: `resolvePath(cwd, p, home) === p`.

### Property 3: Absolute independence

∀ absolute `input` not starting with `~`, ∀ `cwd1`, `cwd2`: `resolvePath(cwd1, input, h) === resolvePath(cwd2, input, h)`.

### Property 4: Relative composition

∀ `cwd`, relative `a`, `b` (no leading `/` or `~`): `resolvePath(resolvePath(cwd, a, h), b, h) === resolvePath(cwd, a + '/' + b, h)`.

### Property 5: POSIX → volume → POSIX round trip

∀ canonical `p` with valid segments and not under the reserved `/mnt` name except `/mnt/<letter ≠ c>/…`: `toPosix(toVolume(p).value)` is `ok` and equals `p` exactly (case preserved).

### Property 6: Volume → POSIX → volume round trip

∀ volume paths `v` with drive letter `[A-Za-z]`, either separator, mixed case and dot segments (generated), whose `toPosix` is `ok`: `toVolume(toPosix(v).value).value` equals upstream `normalizePath(v)` under case-insensitive comparison.

### Property 7: Mapping is total and pure

∀ strings `v`: `toPosix(v)` returns a `Result` and never throws; ∀ canonical `p`: `toVolume(p)` never throws and its `ok` value starts with `[A-Z]:/` and contains no `\`.

### Property 8: samePath is an equivalence consistent with the volume

∀ canonical `a`, `b`: `samePath(a, b) === samePath(b, a)`, `samePath(a, a)`, and `samePath(a, b)` iff upstream `normalizePath(toVolume(a))` and `normalizePath(toVolume(b))` compare equal under upstream's case folding.

### Property 9: Write/read round trip

∀ path `p` with an existing, writable parent, ∀ string `c` not starting with `data:`: after `writeFile(p, c)` succeeds, `readFile(p)` returns `c` and `stat(p).value.kind === 'file'`.

### Property 10: Append

∀ `c1`, `c2`: `writeFile(p, c1)` then `writeFile(p, c2, { append: true })` ⇒ `readFile(p)` returns `c1 + c2`.

### Property 11: Failed operations are pure

∀ random operation sequences, if an adapter operation returns `{ ok: false }`, the upstream volume's exported entry set before and after are deep-equal and no `fs:*` mutation event was emitted.

### Property 12: Case-insensitive identity

∀ existing file `p`, ∀ case variant `p'` of `p` (`samePath(p, p')`): `readFile(p') === readFile(p)`, writing via `p'` changes the content seen via `p`, and `readdir(dirname(p))` still lists exactly one entry with the original display name.

### Property 13: Adapter model conformance

∀ random sequences of `mkdir`/`writeFile`/`remove`/`move` over a small pool of paths (so collisions and case variants occur), run against the real upstream `VirtualFileSystem` in Node: after every step, the adapter's view (`readdir`/`readFile` from `/`) equals a simple case-insensitive `Map` model, and sibling names are unique case-insensitively.

### Property 14: Remove

∀ successful `remove(p, { recursive: true })`: `exists(p) === false` and no path with prefix `p + '/'` (case-insensitive) exists.

### Property 15: No move into self

∀ directory `a`, ∀ path `b` inside `a` (including case variants): `move(a, b)` returns `EINVAL` and the volume is unchanged.

### Property 16: Quote round trip

∀ arrays of arbitrary strings `argv` (length ≥ 1, no `\n`): `tokenize(argv.map(quote).join(' '), {})` succeeds with word values equal to `argv`.

### Property 17: Tokenizer totality

∀ strings without `\n`: `tokenize` returns a `Result` and never throws; on success `col`s strictly increase.

### Property 18: Parser totality and shape

∀ token lists: `parse` never throws; on success every pipeline has ≥ 1 command and every command has ≥ 1 argv word.

### Property 19: Short-circuit

∀ commands `a`, `b` with fixed exit codes: `a && b` runs `b` iff `a` exits 0; `a || b` runs `b` iff `a` exits non-zero; the exit code is that of the last command run and is stored in `$?`.

### Property 20: Pipeline data flow

∀ strings `s`: `echo -n QUOTED(s) | cat` outputs `s`.

### Property 21: Redirect equivalence

∀ strings `s`, `t` (not starting with `data:`): after `echo -n QUOTED(s) > f`, `cat f` outputs `s`; after `echo -n QUOTED(t) >> f`, `cat f` outputs `s + t`; and the upstream volume entry for `toVolume(f)` has content `s + t`.

### Property 22: Registry shadowing

∀ sequences of `register`/unsubscribe calls for one name: `get(name)` returns the most recently registered still-subscribed definition, or `undefined` if none remain.

### Property 23: Delivery order

∀ handler lists for a type: one `emit` calls each exactly once in registration order.

### Property 24: Unsubscribe

∀ handlers: after `Unsubscribe` (any number of times), the handler is never invoked again; others are unaffected.

### Property 25: Snapshot semantics

∀ emits: handlers added during an `emit` are not called for that emit; handlers removed during an `emit` and not yet reached are not called.

### Property 26: Error isolation

∀ handler lists where an arbitrary subset throws: every non-throwing handler is called, and one `bus:handler-error` is emitted per throw.

### Property 27: once

∀ numbers of emits: a `once` handler runs at most once.

### Property 28: Selective notification

∀ update sequences: a `select` listener fires iff the selected value changed under its `equals`, with correct `(next, prev)`.

### Property 29: No-op updates

∀ states: an updater returning `prev` triggers no listeners.

### Property 30: Window diff soundness

∀ snapshot pairs `(prev, next)` with unique ids and at most one `active`: ids in `wm:open` deltas equal `ids(next) \ ids(prev)`, ids in `wm:close` deltas equal `ids(prev) \ ids(next)`, a `wm:focus` delta occurs iff the active id changed, and `diffWindows(x, x)` is empty.

### Property 31: Window diff composition

∀ snapshot sequences `s0, s1, s2`: the set of ids opened and not later closed across `diff(s0,s1) ++ diff(s1,s2)` equals `ids(s2) \ ids(s0)`.

### Property 32: Contain fit is contained and maximal

∀ positive sizes `outer`, `inner` (including the real `IMAGE_SIZE` and `OS_SIZE` and random viewports from 200×200 to 7680×4320): with `f = containFit(outer, inner)`, `inner.width × f.scale ≤ outer.width + ε` and `inner.height × f.scale ≤ outer.height + ε`, with equality (within ε) on at least one axis; no larger uniform scale fits.

### Property 33: Contain fit is centred

∀ positive `outer`, `inner`: `f.offsetX ≥ −ε`, `f.offsetY ≥ −ε`, and `f.offsetX × 2 + inner.width × f.scale ≈ outer.width` and `f.offsetY × 2 + inner.height × f.scale ≈ outer.height` (equal margins on opposite sides).

### Property 34: OS rect contained in the screen rect with aspect preserved

∀ screen rects `r` (random positions, sizes 100–4000 px) and ∀ OS sizes `o`, and for the real constants: `osRectInImage(computeScreenFit(r, o), o)` lies inside `r` (within ε); its width/height ratio equals `o.width / o.height` within 1e-9 relative error; it touches `r` on both sides of at least one axis; and its margins inside `r` are equal on opposite sides.

### Property 35: Viewport ↔ OS round trip

∀ viewports, ∀ points `p` in `[0, 800] × [0, 600]` and ∀ viewport points `q`: `viewportToOs(m, osToViewport(m, p)) ≈ p` and `osToViewport(m, viewportToOs(m, q)) ≈ q` within 1e-9 × max(viewport size), where `m = composeOsMap(computeSceneFit(viewport), computeScreenFit(SCREEN_RECT, OS_SIZE))`; and `osToViewport(m, p)` equals `imageToViewport(sceneFit, imageOf(screenFit, p))` (composition consistency).

### Property 36: Mapping is monotonic

∀ maps `m` as above, ∀ points `a`, `b`: `a.x < b.x ⇒ osToViewport(m, a).x < osToViewport(m, b).x`, the same for `y`, and the same for `viewportToOs`; x and y are mapped independently (changing `a.y` never changes the mapped x).

### Property 37: Drag delta consistency

∀ maps `m`, ∀ viewport points `a`, `b`: `viewportToOs(m, b) − viewportToOs(m, a) = (b − a) / m.scale` within ε, and a window dragged by the remapped delta renders `osToViewport`-displaced by exactly `b − a`, so it moves with the cursor.

### Property 38: Backdrop key set

`BACKDROP_KEYS` has 8 unique elements equal to `LIGHT_LEVELS × BLOOD_VARIANTS`; ∀ `k ∈ BACKDROP_KEYS`: `backdropKey(parseBackdropKey(k)) === k`; ∀ values `x`: `isBackdropKey(x)` iff `x ∈ BACKDROP_KEYS`.

### Property 39: Backdrop manifest totality (asset check)

∀ `k ∈ BACKDROP_KEYS`: `BACKDROP_SOURCES[k]` is defined, the values are pairwise distinct, `assets/background/BACKDROP_SOURCES[k]` exists and decodes as a 1920×1080 PNG; after `npm run assets`, `public/backdrops/k.avif`, `k.webp` and `k.png` exist and decode at 1920×1080. No other file in `assets/background/` is required to be listed (unused files produce a warning, not a failure).

### Property 40: All backdrops share SCREEN_RECT (asset check)

∀ `k ∈ BACKDROP_KEYS`: `measureScreen(source(k))` equals `SCREEN_RECT` within `SCREEN_RECT_TOLERANCE_PX` on every edge, OR, when the blood tint makes the luminance measure fail, the variant's pixels in a 4 px band just outside `SCREEN_RECT` (the bezel) differ from the base image of the same light level by a mean absolute error below 8/255 per channel. A variant that fails both is a test failure; the fix is either correcting the image or adding a per-variant rect to `scene.config.ts`. If the band test proves too noisy on the real images, this property is downgraded to a documented manual check (overlay `SCREEN_RECT` on each image with `tools/measure-screen.ts --overlay`) recorded in `ASSETS.md`.

### Property 41: Backdrop reducer

∀ `GameState`s `s`, ∀ values `x`: if `x` is not a `BackdropKey` or equals `s.scene.backdrop`, `setBackdrop(s, x) === s` (same reference, so no listener fires); otherwise the result has `scene.backdrop === x` and every other top-level slice is reference-equal to `s`'s; `setBackdrop` is idempotent (`setBackdrop(setBackdrop(s, x), x)` equals `setBackdrop(s, x)`).

### Property 42: Backdrop transition: latest request wins

∀ sequences of `request` events with random keys, interleaved with `loaded`, `load-failed` and `fade-done` events for arbitrary keys (including stale ones) and arbitrary `reducedMotion` flags: the view invariant (`loading ≠ shown`, `fading ≠ shown`) holds after every step; and if the sequence ends by delivering `loaded` and then `fade-done` for the last requested key `k`, then `shown === k`, `loading === null` and `fading === null`.

### Property 43: Backdrop transition: reduced motion and stale events

∀ views and keys: with `reducedMotion = true`, `loaded` for the pending key yields `shown = key` and commands contain no `fade`; ∀ `loaded`/`fade-done` events whose key is not the pending/fading key, `backdropStep` returns the view unchanged and no commands.

### Property 44: Boot FSM closure

∀ event sequences from `off`: the phase is always a `BootPhase`, and `desktop` is reachable only via `post → splash → desktop`.

### Property 45: Save round trip

∀ generated `GameState`s: `decodeSave(encodeSave(s, t))` succeeds and equals the persisted projection (`session`, `settings`, `scene`, `flags`).

### Property 46: Decode totality

∀ arbitrary strings: `decodeSave` never throws, and any successful result has `scene.backdrop ∈ BACKDROP_KEYS`.

### Property 47: Rate limiter

∀ sorted timestamp sequences: acquired timestamps are pairwise ≥ `minIntervalMs` apart, and each rejected timestamp is < `minIntervalMs` after the last acquired one.

### Property 48: HDD plan bounds

∀ `bytes ≥ 0`, ∀ seeded RNG: `planHddBursts` returns 1–6 strictly increasing offsets starting at 0 with gaps in [20, 70] ms.

### Property 49: Checkpoint list validity
∀ checkpoint lists accepted by `validateCheckpoints`: ids are unique and match the id pattern, `order` is strictly increasing, every flag key matches the flag-key pattern, every path is canonical, every `backdrop` is a `BackdropKey`, and every `appId` in `open` is non-empty. ∀ lists with a violation of any one rule: validation fails and reports an error naming that checkpoint.

### Property 50: Resolution is a fold of the deltas
∀ valid lists and ∀ `i`: the resolved flags of checkpoint `i` equal the flags of checkpoint `i-1` overridden by the delta of `i`, plus `core:checkpoint = id(i)`; the same holds for `files`. ∀ resolved checkpoints, every flag of the previous checkpoint is still present unless the delta overrides its value.

### Property 51: Jump replaces state
∀ game states `s` and ∀ resolved checkpoints `cp`: `applyCheckpoint(s, cp).flags` deep-equals `cp.flags` (no stale flags from `s`), `.scene.backdrop === cp.backdrop`, `.session.cwd === cp.cwd`, and fields not set by a checkpoint (history, settings) equal those of `s`.

### Property 52: Apply is idempotent and valid
∀ `s`, `cp`: `applyCheckpoint(applyCheckpoint(s, cp), cp)` deep-equals `applyCheckpoint(s, cp)`, and the result passes `GameState` validation (encoding then decoding it returns the same value).

### Property 53: Progress is monotonic
∀ valid lists, ∀ states, ∀ ids `a`, `b`: after `reach(a)` then `reach(b)`, `core:checkpoint` is the id with the larger `order`. `reach` with an unknown id returns the state unchanged.

### Property 54: Stage parameter parsing
∀ query strings: `parseStageParam(search, false, list)` returns `null`; with `enabled = true` it returns the id only if the id is in the list, returns an error for an unknown or malformed id, and never throws. ∀ strings containing characters outside `[a-z0-9-]`: the result is an error, not an id.

### Example-based and smoke checks for the fork

These run as fixed-example tests (Vitest with happy-dom unless noted) or as a documented manual checklist.

- **S1 Upstream unchanged-behaviour**: `npm run test:upstream` and `npm run check:upstream` pass after every vendor patch (CI gate).
- **S2 Standalone upstream**: `node vendor/win98/serve.mjs` still boots the unembedded desktop (manual, after each patch).
- **S3 Host boot**: in happy-dom with `fake-indexeddb`, `loadDesktop` resolves, `window.win98.apps` contains `terminal`, `explorer` and `notepad`, and `sys.errors` has no `module` entries.
- **S4 Extension slot**: the P-02 hook runs before `installShell` (spy on `sys.registerApp` order) and an extension that throws leaves boot successful with one `sys.errors` entry.
- **S5 Cross-app visibility**: Terminal `echo hi > ~/a.txt` makes `sys.vfs.stat('C:/home/op/a.txt').content === 'hi\n'`; a file written with `sys.vfs.write('C:/home/op/b.txt', 'x')` (as Notepad would) is readable with `cat ~/b.txt`.
- **S6 open command**: `open ~/a.txt` calls `sys.openPath('C:/home/op/a.txt')`, which opens the `notepad` app.
- **S7 Storage isolation**: the IndexedDB database name is `webxorcism-volume` (P-03).
- **S8 Containment**: with `#os-root` sized 800×600, upstream `wm.bounds()` reports 800 × (600 − 28) and a maximised window fits inside `#os-root`.
- **S9 Unknown command**: exits 127 with `bash: NAME: command not found`.
- **S10 cd edge cases**: `cd` into a file exits 1 with `cd: PATH: Not a directory`; `cd` alone goes to `$HOME`.
- **S11 Re-entrancy bound**: a handler re-emitting its own event stops at depth 32 without a stack overflow.
- **S12 Manual pointer checklist**: in `scaled` and `flat` modes at 1366×768, 1920×1080, 2560×1440 and a portrait 768×1024 window, in Chromium, Firefox and Safari: drag a window by its title bar to all four screen corners and check it stays under the cursor, resize from each edge, open a desktop and a taskbar context menu at the cursor, select desktop icons with the rubber band, draw in Paint, play Minesweeper. Record any app that misbehaves under the shim in `vendor/UPSTREAM.md` with the fallback chosen.
- **S13 Real constants**: `computeScreenFit(SCREEN_RECT, OS_SIZE)` returns scale `1.37125`, offsets `(433, 168.125)`, and `osRectInImage` gives `1097 × 822.75`.
- **S14 Pointer self-test**: in happy-dom with a stubbed `getBoundingClientRect`, the self-test passes with a correct map and fails (switching to `flat` and emitting `scene:mode`) with a deliberately wrong map.
- **S15 Backdrop view**: with a fake `Image.decode`, a store change to `l6-deep` sets the hidden layer's `src` to `backdrops/l6-deep.<fmt>`, fades, emits `scene:backdrop-shown`; with `prefers-reduced-motion: reduce` no CSS transition is applied.

- **S16 Stage jump**: in Chromium, opening `/?stage=desktop` on a dev server boots the desktop with `window.__webxorcism.store.get().flags['core:checkpoint'] === 'desktop'`, and the stage save key and volume database names carry the `stage` suffix while the normal save is untouched.
- **S17 Production ignores stages**: in a production build, `/?stage=desktop` boots as a normal session, `window.__webxorcism` is undefined, and no `webxorcism-stage:` key is created.
- **S18 Scenario conformance**: every scenario in `tests/stages/` passes, and after its steps the state covers the resolved checkpoint named in `reaches`.

## Error Handling

### Error Scenario 1: Upstream desktop fails to load
**Condition**: The dynamic import rejects, upstream's `boot()` replaces `#startup` with its "could not start" panel, or ready is not signalled within 15 s.
**Response**: `loadDesktop` returns `LOAD_FAILED` or `TIMEOUT`; the boot FSM fires `PANIC` and shows our fatal-exception screen with the error message rendered as text.
**Recovery**: "Restart" reloads the page after saving our state.

### Error Scenario 2: An upstream package fails
**Condition**: One of the dynamically imported packages rejects (upstream records `{ module, message }` in `sys.errors`).
**Response**: Boot continues (upstream already uses `Promise.allSettled`); `host:ready` carries `packagesFailed`; a console warning names the package.
**Recovery**: None needed for the core; affected apps are missing from the Start Menu.

### Error Scenario 3: Filesystem operation failure
**Condition**: Missing entry, wrong kind, read-only file, invalid name, case collision, or upstream preflight rejection.
**Response**: `PosixFs` returns `FsError` (never throws). Commands print Bash-style messages (`cat: /etc/x: No such file or directory`, `rm: notes.txt: Permission denied`) and exit 1. `fs:denied` fires for read-only rejections.
**Recovery**: Volume unchanged; prompt returns.

### Error Scenario 4: Durable storage unavailable
**Condition**: IndexedDB denied or quota exhausted; upstream emits `storageerror` and shows its own toast.
**Response**: The bridge emits `sys:storage-error`; Terminal prints a one-line warning on next prompt. Our `localStorage` save failing disables autosave with a console warning.
**Recovery**: Upstream keeps the volume in memory for the session and offers backup export.

### Error Scenario 5: Shell syntax error or command throws
**Condition**: Unterminated quote, trailing backslash, dangling operator or redirect; or a command throws.
**Response**: Syntax: `bash: syntax error near unexpected token 'X'`, exit 2, nothing runs. Throw: `NAME: internal error`, exit 1, remaining `;` items still run. `sys:error` triggers the 800 Hz beep.
**Recovery**: The line stays in history.

### Error Scenario 6: Pointer mapping failure
**Condition**: The post-boot pointer self-test fails, or the computed fit is not finite (for example a 0×0 viewport while the window is minimised).
**Response**: A failed self-test switches the scene to `flat`, emits `scene:mode` with the reason and logs a console warning. A non-finite fit skips the transform update and keeps the last valid one until the next `resize`.
**Recovery**: The player can choose a mode manually; the choice is saved in `settings.renderMode`.

### Error Scenario 7: Backdrop fails to load
**Condition**: A generated backdrop file is missing (for example `npm run assets` was not run) or fails to decode in the chosen format.
**Response**: `backdrop-view.ts` retries with the next format (`avif → webp → png`); if all fail, `backdropStep` receives `load-failed`, the current backdrop stays visible, and a console warning names the key. If the initial backdrop fails, `#stage` shows the letterbox colour and the OS still runs inside the screen rect.
**Recovery**: The next `setBackdrop` tries again. CI prevents missing files through Property 39.

### Error Scenario 8: Audio unavailable
**Condition**: No `AudioContext`, or `resume()` rejects.
**Response**: `AudioController` becomes a no-op. Upstream system sounds handle their own failures (they already catch).
**Recovery**: Fully playable without sound.

### Error Scenario 9: Corrupt or incompatible save
**Condition**: Our save is not JSON, fails validation, or has a future version.
**Response**: Start from defaults; copy the raw value to `webxorcism:save:corrupt`; console warning. The upstream volume is unaffected.
**Recovery**: Next autosave overwrites the key.

### Error Scenario 10: Event handler failure / feedback loop
**Condition**: A bus handler throws or emission depth exceeds 32.
**Response**: Reported on `bus:handler-error` and `console.error`; excess recursion dropped.
**Recovery**: Other handlers continue.

## Testing Strategy

### Unit Testing Approach

Vitest (`vitest --run`). `node` environment for `src/core/**`, `src/bridge/volume-fs.ts` and `tests/assets/**`; `happy-dom` for `src/scene/**`, `src/apps/**` and `tests/smoke/**`. Example tests cover each built-in command's normal and error output, `ls -l` formatting, case-insensitive behaviours (`touch README` over `readme`), binary file handling in `cat`, boot FSM transitions, save migration v1 → v2, Terminal key handling (Up/Down/Tab/Ctrl+C/Ctrl+L), the pointer shim's wrapping and restoring of DOM APIs, the real scene constants (S13), and the backdrop view (S15). Target ≥ 90% line coverage on `src/core/**` and `src/bridge/**`.

### Property-Based Testing Approach

**Property Test Library**: fast-check (`fc.assert` inside Vitest `it`, or `@fast-check/vitest`).

- Generators: `arbSegment` (valid names incl. spaces, unicode, leading dots, mixed case), `arbAbsPath`, `arbRelPath` (`.`, `..`, `//`), `arbVolumePath` (drive letters, both separators, case noise), `arbFsOp` over a small path pool with case variants, `arbArgv` (unicode incl. quotes, `$`, backslashes, operators), `arbSize` (positive doubles, plus the real constants as fixed cases), `arbRect`, `arbViewport`, `arbBackdropKey`, `arbBackdropEvents` (requests, loads, failures, fades with stale keys), `arbWindowSnapshots`.
- Adapter properties (9–15) run against the **real upstream `VirtualFileSystem`** imported from `vendor/win98/packages/core/index.js` in Node, the same way upstream's own `tests/core.test.mjs` exercises it, with `fake-indexeddb` if `init()` needs IndexedDB.
- Model-based testing with `fc.commands` for the adapter (case-insensitive `Map` model) and for the backdrop transition FSM (model: "last requested key").
- Floating-point properties use a relative ε of 1e-9 and avoid degenerate sizes below 1e-6.
- Properties 39–40 are exhaustive loops over the 8 real files using `sharp`; they need no random generation and run in the `tests/assets` project.
- Each random property is one test; `numRuns` 200 locally, 1000 in CI via `FC_NUM_RUNS`. Failing seeds are pinned as regression examples.

### Integration Testing Approach

- Smoke checks S1–S8, S13–S15 run in CI (S2 and S12 are manual).
- A test `GameModule` verifies the extension contract: commands register and unregister, `seed` is idempotent across two boots, `dispose` returns `listenerCount` to baseline, and `ctx.scene.setBackdrop` updates `scene.backdrop`.
- Audio: a fake `AudioContext` records node creation; assert nothing is created before `unlock()`, voice cap, rate limits, and that upstream `settings.set('muted', true)` silences our controller.

## Performance Considerations

- Upstream already coalesces drag/resize into one `requestAnimationFrame` update. The pointer shim adds one capture listener call and four arithmetic operations per event; wrapped `getBoundingClientRect` adds one native call plus a corner mapping (constant time; no offset-chain walk).
- No `will-change` on scaled elements, so text is re-rasterised at the final scale. Window `resize` updates one transform on `#stage`, throttled to one per animation frame.
- Backdrops: from M3, one ≤ 300 KB AVIF (target, to be measured) on first load instead of a 3 MB PNG (M1 accepts the 3 MB PNG). Crossfades animate only `opacity` on two layers (compositor-only). Decoded images cost about 8 MB each, so at most the shown image, the fading image and a 3-entry preload LRU are kept.
- Upstream graphics uses WebGPU/WebGL2/Canvas2D for the wallpaper and pauses on hidden documents; inside the scaled container its canvas is composited by the browser.
- Terminal output capped at 2,000 lines; appended as text nodes. `fs.flush()` runs at most once per command line.
- Upstream volume commits copy the full record set (per upstream docs); the game layer should keep seeded content small (well under 1 MB of text).
- Bundle: upstream is loaded as one `win98` chunk plus one chunk per dynamically imported package; our code target < 60 KB gzipped.

## Security Considerations

- Static, client-only site; no backend; no network calls by our code after load other than same-origin backdrop fetches. Upstream's browser app can frame external sites in a sandboxed frame; that behaviour is unchanged.
- Our code renders user- and save-derived text with `textContent` / `createTextNode`, never `innerHTML` (lint rule). Upstream's convention, per its ARCHITECTURE.md, is to insert user filenames and text as text or through its `escapeHTML` helper, sanitise imported rich text, and show local HTML in a script-less sandbox; our code that builds markup for upstream helpers (menus, dialogs) passes plain strings and relies on those helpers, never pre-built HTML containing user data.
- Upstream uses `innerHTML` with static templates and escaped values (for example icon markup in task buttons). Our patches must keep that rule: any value we inject goes through `escapeHTML` or `textContent`.
- Backdrop URLs are built only from `BackdropKey` values validated by `isBackdropKey`, so save data cannot inject arbitrary URLs.
- No `eval`/`new Function`. CSP meta tag: `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; frame-src 'self' https:; media-src 'self' data: blob:`. `font-src 'self'` covers the self-hosted overlay font (see `webxorcism-stage2`). `img-src data:` covers the 1×1 AVIF format probe and upstream data-URL images. The `frame-src https:` entry exists only for upstream's browser app; it is listed in Open Questions for review.
- `decodeSave` validates every field and caps sizes (save ≤ 1 MB, history ≤ 200).
- The P-03 rename isolates our IndexedDB and settings from other apps on a shared `github.io` origin.
- The `PointerRemap` shim wraps global DOM APIs. It only changes results for elements inside `#os-root` and restores the originals on dispose; our scene code uses saved native references.
- In-game "permissions" (read-only flag, user `op`) are gameplay, not a security boundary.
- Trademarks and assets: the vendored desktop currently shows Microsoft/Windows names and historical Windows icons whose redistribution rights are unclear. This spec accepts that for local development and fork validation only; replacing them is the deferred rebrand spec. Whether a public GitHub Pages deployment may happen before the rebrand is an open question for the user.

## Dependencies

| Package / asset | Purpose | License |
|---|---|---|
| `vendor/win98` (wieslawsoltes/Win98 @ pinned SHA) | desktop, window manager, shell, volume, Notepad and other apps | MIT (code); fonts CC BY-SA 3.0; icons: provenance documented upstream, rights unclear |
| `assets/background/*.png` | 8 game-state backdrops, 1920×1080 | original work by the project author |
| `vite` | dev server and static build | MIT |
| `typescript` | `strict`, `noUncheckedIndexedAccess` | Apache-2.0 |
| `sass` (dart-sass) | SCSS for scene, CRT, os-root overrides, terminal | MIT |
| `sharp` (dev) | backdrop AVIF/WebP/PNG generation and screen-rect measurement | Apache-2.0 |
| `tsx` (dev) | runs `tools/*.ts` scripts | MIT |
| `vitest` | test runner (`vitest --run`) | MIT |
| `fast-check` (+ optional `@fast-check/vitest`) | property-based tests | MIT |
| `happy-dom` | DOM for scene/app/smoke tests | MIT |
| `fake-indexeddb` | IndexedDB for upstream volume in Node/happy-dom tests | Apache-2.0 |
| `eslint` + `typescript-eslint` | lint, `innerHTML` ban in `src/`, backdrop file-name ban outside `scene.config.ts` | MIT |

Removed from earlier designs: `98.css` (upstream `classic.css` replaces it), `tailwindcss` (no layout needs it; a CSS reset would also break upstream styles), and the homography/`matrix3d` perspective code (the screen is a flat rectangle).

Browser APIs: ES modules with dynamic import, Custom Events, Pointer Events with pointer capture, CSS transforms, `HTMLImageElement.decode()`, `requestIdleCallback` (with fallback), Web Audio API, IndexedDB (upstream), `localStorage`, `matchMedia` (`prefers-reduced-motion`). Node ≥ 20 for tooling and upstream tests.

### Deployment

`.github/workflows/deploy.yml` (root): `npm ci` → `npm run typecheck` → `npm run assets` → `npm test` → `npm run test:upstream` → `npm run build` → upload `dist/` with `actions/upload-pages-artifact` and publish with `actions/deploy-pages`. `base: './'` makes all URLs relative, so the site works at `https://<user>.github.io/<repo>/` and on any static host serving `dist/`. Upstream's own `pages.yml` and `build-pages.mjs` are not used. The source PNGs are committed (about 24 MB); if repository size becomes a concern, Git LFS is an option, but it is not adopted now because GitHub Pages builds then need LFS checkout.

## Open Questions

### Resolved

- **Backdrop source and license**: the backdrops are original work by the project author, stored in `assets/background/`; recorded in `ASSETS.md`.
- **OS resolution**: fixed 800×600 logical px, scaled by 1.37125 into the 1097×827 screen rect.
- **Perspective**: not needed; the screen is a flat, axis-aligned rectangle in every backdrop. The `matrix3d` mode is removed.
- **First milestone**: M1 is the Sera Workserver 2002 DOM shown and usable inside the monitor screen on the default backdrop; everything else follows (see Milestones).
- **CRT effects**: deferred out of this spec; `#crt-slot` reserves their place (see Deferred / planned later).
- **`assets/nokia_3310.png`**: used by the Stage 1 SMS briefing overlay in the outer scene (M7); the file itself is not modified.
- **CENTAURY SENTINEL and the Log Viewer**: they are separate apps. CENTAURY SENTINEL has no story role in this design; the Log Viewer is built for `access.log`.
- **Terminal name**: the terminal app is called "Terminal" (id `terminal`), not a SeraOS-branded name.
- **Backdrop escalation order**: deferred to the game spec. The core makes no order assumption and preloads only on request.
- **Date conflict in the plot**: Stage 2 is aligned to the Stage 1 anchor; last clean backup 12 Nov, salvage window 13 to 21 Nov, Shadow Copy cutoff 21 Nov 02:10.
- **Stage 2 scheduled task name**: `NetInterfaceCheck` (was `ApacheWatchdog`), distinct from Stage 1's `.apache-helper` cron watchdog.
- **How our Build apps are registered (was Open Question 17)**: through the P-02a `modules` list, the same path CENTAURY SENTINEL uses, with the app code living in `apps/` and mounted into the desktop by `tools/win98-static.ts`. The planned P-02 `__WEBXORCISM_EXTENSIONS__` hook is not used. Settled by the Log Viewer and Forensic Viewer implementations (see "Implementation status").
- **Incident Timeline slot count (was Open Question 9)**: **6 slots** — the five phases the plot names (Initial Access, Persistence, Account Creation, Defense Evasion, Wiper/Shutdown) plus an **Execution** slot for the 592 process-creation chain that plot section 2.2 treats as its own beat (`httpd.exe` → `.bat` → `.exe`). The slot list is data (`TIMELINE_SLOTS` in the Event Viewer package), so the count stays configurable; the game can supply its own slots with per-slot validation predicates.

### Open

1. **Upstream commit SHA**: which commit to pin. Default: upstream `main` HEAD on the import day, recorded in `vendor/UPSTREAM.md`.
2. **Trimming upstream packages**: games, paint, media, browser, graphics and others are kept for now. Trimming is deferred until the embedded fork works; it would cut bundle size and the surface exposed to the pointer shim, but every removal needs a patch to `main.js`'s module list.
3. **Rebrand and asset replacement (deferred spec)**: SeraOS strings, original icons replacing the historical Windows icons, and a font decision (keep the CC BY-SA bitmap font with attribution, or replace it). The seam is `src/brand/`; upstream touch points are `index.html`'s startup brand, dialog titles, `ui/icons.js` and `assets/asset-manifest.json`.
4. **Public deployment before rebrand**: is a public GitHub Pages build acceptable while Microsoft names and icons are still visible, or should deploy wait for the rebrand spec?
5. **Backdrop file names**: should the sources be normalised (for example drop the `_current` suffix on the level 10 blood variants)? Optional; only `BACKDROP_SOURCES` would change, because runtime code uses keys.
6. **Upstream volume API names**: the exact method names for mkdir, delete, move, copy, read-only flags and change events are taken from `vendor/win98/packages/core/index.js` at import time and written into `src/types/win98.d.ts`. If no flag setter exists, `chmod` is reduced to an informative error.
7. **CSP for upstream's browser app**: keep `frame-src https:` so upstream Internet Explorer-style browsing works, or restrict it and accept that the app shows only local HTML.
8. **Gameplay layer**: narrative, puzzles and backdrop story triggers are deferred to later specs built on `GameModule`. The app list is fixed in "Application inventory"; app internals go to per-app specs (M7, M8).
10. **CENTAURY SENTINEL on the desktop**: it is registered through P-02a and has no story role. Keep it on the desktop, hide it during play, or remove its registration?
11. **Terminal error prefix**: assumed `bash:` (for example `bash: foo: command not found`) because the plot describes a bash-style terminal. Confirm, since Stage 2 also uses SeraOS-style commands in the same terminal.
12. **Drive-letter paths and extra drives**: Stage 2 commands use paths such as `C:\SERA\Temp\wdog.exe` and drives `E:` and the DFIR Toolkit CD-R. Does the Terminal accept drive-letter paths next to POSIX paths, and does the upstream volume support extra drive letters (Component 3 maps them to `/mnt/<letter>` only "if the upstream volume has any")?
13. **Unused upstream apps**: should games, Paint, media, MS-DOS Prompt (`command`), Network Properties (`network`) and other upstream apps without a story role be hidden from the Start Menu and desktop during play? (The tray network icon already opens Network & Firewall instead of `network`.)
14. **Web server process name**: Stage 1 uses `apache2` / `apache-helper`; Stage 2 2.2 uses `httpd.exe` as the parent process. Are these the same process under two names (the SeraOS hybrid convention), or should one name be used?
15. **Settable timestamps**: `touch -r` (Stage 1 step 11) and `find -mtime` (step 17) need file modification times that the story can set. Whether the upstream volume lets our adapter set `modified` is confirmed at import with Open Question 6.
16. **Player requests in `access.log`**: are the player's own Browser requests (steps 2 and 13) appended to `access.log`, or does the log only hold the story's history?
