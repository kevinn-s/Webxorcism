# Design Document: webxorcism-stage1

Part 1 (the haunting) is designed here. Parts 2 to 4 are listed in `requirements.md` and designed when part 1 is accepted.

## Decision record

| # | Decision | Source |
|---|---|---|
| S1-1 | Error pop-ups appear in Stage 1 only. | user, 2 Dec |
| S1-2 | The corrupted boot screen is the author's own, shown separately (`webxorcism-boot`). The haunting does not draw it. | user |
| S1-3 | The horror page returns whenever the site loads, because the virus changed the page source. It is not a one-off. | user |
| S1-4 | One process, two names: plot `apache2` / `apache-helper` and Stage 2 `httpd.exe` / `apache_helper.exe` resolve to the same sim processes (Stage 2 decision 31). | proposed, confirm |
| S1-5 | The physical action (unplug) is removed from the plot. The way out is a QTA: hold one key. | user |
| S1-6 | The screen waits on the corrupted desktop for the QTA. At 60 seconds the PC powers off by itself. No failed state. Success and timeout end Stage 1 identically. | user |
| S1-7 | The browser freezes after a few seconds on the horror page, so the player must use Task Manager. The plot gets steps 2a and 2b (not renumbered, since code and docs cite step numbers). | user |
| S1-8 | Pop-up and malware text is written by the agent, then edited by the author. Some pop-ups are genuine system errors (missing DLLs, system files gone). | user |
| S1-9 | The Task Manager is a build app that reads sim processes; the vendor one lists windows only. | finding, 2 Dec |

## Where it fits

```
 sim (processes, damage)  <---- sim actions ----  haunting runner (src/game/stage1/haunting.ts, pure)
        |                                              |  emits effect commands from an injected clock
        v                                              v
 apps/taskmanager (sys.game)               src/bridge/haunting.ts (the only upstream touch)
                                              |- pop-ups: desktop message windows
                                              |- freeze:  Not Responding on a window
                                              |- lockout: hide Start/Shutdown
                                          outer page overlays (src/hud style, clipped to the screen rect)
                                              |- glitch layer (intensity 0..1)
                                              |- input block + QTA prompt
```

The runner is a pure state machine over time. It never touches the DOM. The bridge and overlays turn its output into effects, so every timing rule is testable with an injected clock.

## Haunting runner (`src/game/stage1/haunting.ts`)

```ts
type Phase = 'calm' | 'locked-folder' | 'reply' | 'climax' | 'wipe' | 'lockout' | 'done';
interface HauntingState { phase: Phase; since: number; spawned: number; popups: number; qta: { held: number | null; progress: number } }
type HauntingEvent =
  | { t: 'tick'; now: number }
  | { t: 'reply-shown'; now: number }      // the malware answered pkill
  | { t: 'key'; down: boolean; key: string; now: number };
function hauntingStep(s: HauntingState, ev: HauntingEvent, cfg: HauntingConfig): { state: HauntingState; effects: Effect[] };
```

`Effect` is data: `spawn(n)`, `popup(id)`, `glitch(intensity)`, `hide-start`, `hide-shutdown`, `damage(action)`, `block-input`, `qta-prompt`, `power-off`. The wiring layer maps each effect to a sim action or a bridge call. `cfg` holds every delay, rate and cap, so the author tunes the pacing in data.

Properties (numbering continues the Stage 2 list):

- **S1-P1**: the timeline is monotonic: phases only advance, and `done` is reached from any `lockout` state within 60 s plus one tick.
- **S1-P2**: releasing the QTA key resets progress; a hold of the configured time completes it; 60 s without a hold completes it too; both end in the same state.
- **S1-P3**: spawned processes never exceed the cap and popups never exceed the open-pop-up cap.
- **S1-P4**: the same seed and the same event list give the same effect list.
- **S1-P5**: the state at the end of Stage 1 equals the `s2-isolate` start state (flags and sim), apart from clocks.

## Sim additions

- `proc/spawn` `{ image, count }`: adds `count` processes with sources outside the autostart set, so they vanish at the next boot. Capped by the sim (60).
- `proc/end` already exists. A rule `stage1/helper-protected` refuses it for `apache_helper.exe` with code `access-denied` while the haunting runs, and `pkill` refuses with the malware reply (a command-layer reply, not a sim result).
- `lock/dir` is not needed: the web folder lock reuses `damage.lockedDirs` semantics but with a condition ("a process holds it"), so a story rule `stage1/web-folder-held` refuses removal of `/var/www/html` while a helper process exists.
- The wiper applies the Stage 2 seed's `damage` through existing repair-state fields. No new field.

## S1-1 as built (differences from the sketch below)

- **`proc/spawn` is a fork:** `{ pid, count }` adds `count` copies of the process `pid` (same image, user, source, cpu and memory) with new pids and `parentPid = pid`. One action adds at most 50, and the sim holds at most 200 processes (`process-limit`). The runner's own cap (60) is separate and lower. A reboot clears the copies, because a boot rebuilds the process list.
- **Ending a process from an app:** `sys.game.endProcess(pid)` is the one sim action apps get. It calls `proc/end` with `by: 'gui'` and returns `{ ok: true }` or `{ ok: false, reason }`. The bridge takes the sim kernel as an optional dependency.
- **Replacing the upstream Task Manager without a vendor edit to its code:** the new app registers under the id `taskmanager`, which upstream's Start menu, Ctrl+Alt+Del and Ctrl+Shift+Esc already open. P-02a gains one entry in the module list (the loader needs it). Modules load in parallel, so `registerTaskManager` wraps `sys.registerApp` and ignores a later registration of that id by upstream's `registerSystem`.
- **Not Responding:** the app reads `win.notResponding` (a flag the freeze bridge in S1-7 sets) and, for such a window, End Task closes with `force` (no save prompt). Until S1-7 only the scenario sets the flag.
- **Dialog windows** (`taskbar: false`) are not listed as applications.
- **Not done yet:** a "New Task..." button (the upstream one lets the player run a program). Add it if the author wants it.

## Task Manager (`apps/taskmanager`, plain JS)

Tabs: Applications (windows) and Processes (sim). Reads `sys.game.select('processes')` and the window list from `sys.wm`. End Task on a process dispatches `proc/end` `{ by: 'gui' }`; a refusal shows a Win98 dialog. A window flagged Not Responding by the bridge shows that status and closes without a prompt. The vendor Task Manager entry points are pointed at this app by the registering code (no vendor change). The graphs read CPU and memory sums from `processes`.

## Browser freeze

`src/bridge/freeze.ts`: `freezeWindow(win)` adds a `not-responding` class (a veil that swallows pointer input), appends "(Not Responding)" to the title, and records the window id in a game flag so the Task Manager shows the status. `unfreeze` runs when the window closes. The trigger is `stage1:horror-page-shown` (a flag the site sets by message when it is ready; today a test page sets it), followed by a delay from config. Frozen windows are not repainted by us; the veil only blocks input, which is enough to read as hung.

## Pop-ups

`src/game/stage1/popups.ts` holds the schedule (data) and picks from `text/popups.json` (kind, title, text, icon). `src/bridge/popup.ts` creates one desktop message window per pop-up. The flood is spread over the screen rect with the seeded `Rng`; the open count is capped. A closed pop-up is removed from the count. Pop-up kinds: `system` (for example a missing `KERNEL32.DLL`, "Windows protection error", system files missing) and `malware` (the haunting voice).

## Glitch layer and input block

`src/hud/glitch.ts` (outer page, clipped to the screen rect like the HUD): a pure `glitchModel(t, intensity, seed)` returns shift offsets, band positions and colour split; a thin DOM layer paints them on a canvas with `mix-blend-mode`. `src/hud/input-block.ts` draws the veil and the QTA prompt, and a capture-phase key handler that lets only the QTA key through. Both obey `prefers-reduced-motion`.

## Text

New table `src/game/stage1/text/en.json` with the same loader and params rules as Stage 2: `popup.*`, `malware.reply.*`, `qta.*`, `taskmgr.*`, objective and hint text. The same string-table tests apply, including the banned-word rule for barks if Stage 1 uses them.

## Checkpoints

`s1-freeze` (10), `s1-haunting` (20), `s1-climax` (30), `s1-lockout` (40). They carry the sim state of their point and the flags. `s2-isolate` stays at 100. A scenario per checkpoint plays its part with the injected clock advanced by `__webxorcism.time.advance`.

## Open items

1. The default QTA key (Space) and hold time (3 s). Author's call.
2. The climax pacing numbers (reply delay 3 s, spawn rate, pop-up rate, wipe length). Defaults are in config and the author tunes them by playing.
3. Whether `systemctl` accepts only `stop`, `start`, `status` and `restart` for `apache2`, or also other units. Proposed: those four, for `apache2` and `mysql`.
4. Where the Task Manager opens from in the Stage 1 start state (Start menu entry and Ctrl+Alt+Del). Proposed: both.
5. The website trigger for the freeze (Requirement 1.1) when the real site exists.
6. `game-plot.md` steps 2a, 2b, 25 and 26 are rewritten by the author (browser freeze, QTA ending). This spec follows that text once it lands.
