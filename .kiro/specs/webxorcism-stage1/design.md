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
| S1-10 | The operating system is "Sera Workserver 2002", and nothing on screen says Windows. The system folder is `C:\SERA`. Done as vendor patch P-06 plus a rename across the story, tests and text. Kept: the registry path `Microsoft\Windows\CurrentVersion`, browser user agents, "Microsoft Internet Explorer", and the word "windows" for GUI windows. `docs/game-plot.md` is the author's file and still says `C:\WINDOWS` in six places. | user, 3 Dec |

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

## Part 1 as built (S1-2 to S1-8): differences from the sketch

- **Two baselines, one checkpoint list.** `seedStage1Sim()` is the Stage 2 seed with the damage cleared and the machine in a normal boot. A jump to a Stage 1 checkpoint (order 1 to 99) starts from it; every other start uses `seedStage2Sim()`. The Stage 1 checkpoints add no sim actions, so the cumulative list serves both baselines. A test shows that the Stage 1 baseline, run through the haunting, equals the Stage 2 seed (S1-P5), and that replaying the saved log gives the same state.
- **`power/off` now stops every service and clears `lanAtPowerOn`.** Without this the end of Stage 1 would not equal the Stage 2 seed.
- **`damage/apply`** is the one new sim action for the wiper (a list of damaged system files, disk errors, the boot sector flag and locked directories). The runtime dispatches it with the story's `DAMAGE`, so the Stage 2 repair work starts from exactly what the wiper broke. A jump straight to the lockout writes it on resume.
- **Fork load.** A forked copy uses at least 4% CPU and 8 000 KB, so 60 copies saturate the Task Manager's graphs. The sim holds at most 200 processes.
- **The haunting is inert once Stage 1 is over.** It starts only on the first malware reply and only while `stage1:complete` is not set. A Stage 2 checkpoint sets that flag, so pop-ups and the wipe never appear in Stage 2 (decision S1-1), although `pkill` still prints the replies.
- **Glitch layer.** The look is an SVG filter set on the desktop iframe element (`#os`): displacement by row noise plus a red/blue channel split, so the real desktop picture tears. The iframe's contents are untouched. An overlay inside `#screen` adds scan lines, flicker and torn bands. Both stop at intensity 0. This changes requirement 5.2's "the desktop iframe SHALL NOT be altered": only the element's own `filter` style changes.
- **Input block.** An overlay inside `#screen` swallows pointer events. Keys are cancelled on the page and on the desktop's own document; the QTA key is reported to the runtime and not delivered. The prompt has the skin slot `data-slot="qta-skin"`.
- **Pop-ups** are non-modal desktop windows without a taskbar button, styled with the desktop's own dialog classes. Their text is the author's to edit in `popups.json`. The first four pop-ups are always system errors; the malware's own lines become more likely as the flood goes on (20% up to 70%).
- **Browser freeze trigger.** The vendored Browser loads local files in a sandbox with scripts off, so the page cannot say "I am the horror page". The vendor patch P-04 makes the Browser dispatch `browser:navigate` on `sys.events`, and `SITE_URL_PATTERNS` decides which addresses are the site. The Browser's app id is `internet`.
- **Not Responding** is a veil over the window content, an `onBeforeClose` that answers false (so the close button, the system menu and Alt+F4 do nothing), and the flag `win.notResponding` that the Task Manager shows. End Task closes with `force`.
- **Wiper look.** Eight steps over 12 seconds garble desktop icon, task and window titles, tear windows sideways, drop icons, and at the end blank the wallpaper. Start and Shut Down are hidden and `sys.shutdown` does nothing.
- **Reduced motion.** Pop-ups at half rate with a cap of 20, the glitch at most half strength, no bands or flicker. The timings that decide how long the stage lasts do not change.
- **Not done:** the real site address, and starting a normal run in Stage 1.

## The author's site as built (3 Dec)

- **Serving.** The overlay `site` serves `assets/website/` next to the desktop (`/desktop/site/normal/...`, `/desktop/site/cursed/index.png`) in dev and preview, and the build copies it. Excluded: `design/`, `*.vectorcraft`, `normal/horror/` and `normal/images/666/` (abandoned drafts). A checkout without `assets/website/` still builds.
- **Showing it (P-07).** The Browser asks `sys.browserRoute(url)` before loading an address. `src/bridge/website.ts` answers for `SITE`: it fetches the author's `index.html` once, adds `<base href>` (so css, js and images load from the served folder) and a small link script, and returns it. The Browser shows it in a frame with `sandbox="allow-scripts"`: the site's own scripts run, the frame cannot reach the desktop, forms cannot submit and nothing can open a popup.
- **Links.** A frame like that cannot follow a link the game would see, so the link script stops each click and sends `postMessage({ type: 'browser:link', href })`; the Browser checks the sender is its own frame, resolves the link against the address bar, and navigates, which asks `browserRoute` again. `#section` links scroll inside the page; `mailto:` and `javascript:` links do nothing; `onclick="location.href='x'"` buttons are rewritten to links (`data-nav-href`). The address bar and Back work as on any site.
- **Routing** (`routeSite`, pure): main page normal until cursed; services and gallery curse it (Stage 1 only); everything else is an Apache-style 404 (`Apache/2.0.48 (Sera) Server at www.serasoft.local Port 80`). The cursed page title is `Centaury - Premium Construction 666666` (from the abandoned draft).
- **Stock photos.** `UNSHIPPED_IMAGES` (`images/photos/`) drops those images' `src` and hides them in place, so nothing is requested and nothing shows broken. Remove the rule when the photos are added.
- **The freeze** now takes `isHorrorPage(url)` from the website, so it hangs only on the cursed page. The placeholder HTML pages of the first pass are gone; `site.ts` keeps the delay and the flags.

## Part 2 and 4 as built

- **File times (P-05).** `VirtualFileSystem.setTimes(path, { modified, created })`. `PosixFs.setTimes` wraps it. A checkpoint may carry `times` (path to epoch ms, applied after the files are written, because a write stamps the current time) and `removed` (paths an earlier checkpoint wrote; they leave the folded `files` and `times`). `s2-isolate` removes the whole Stage 1 web root, so Stage 2 checkpoints do not inherit it.
- **Story clock.** `sys.terminal.setClock(fn)` (the bridge sets it) feeds `ctx.now` to the commands. It starts at 14:00 on 21 Nov 2003 (+0700) when the page starts and runs at real speed. `date` and `ls -l` print story wall time (+0700); `find -mtime` measures against it.
- **Future-dated files.** The plot dates the WordPress core files 2021, but the world is 2003. A file dated after the clock matches no `-mtime` test (`+N`, `-N` or `N`). Without this rule `find -mtime -1` would list every 2021 file as "new" and the puzzle would collapse. If you would rather date the core files in 2003, change `CORE_TIME` in `webroot.ts` and drop the rule.
- **Held folder.** `rm -rf /var/www/html` fails while the helper runs, as before; files and folders inside it are removable (the first version also held everything inside, which blocked plot steps 10, 12 and 18).
- **Placeholder site.** `renderSite` is a pure function of the web root. The bridge renders on every change of the disk and writes only changed pages. The vendored Browser shows a local file in a sandboxed frame with scripts off and cannot follow a link, so pages are reached by typing their address and the jump scares are CSS animations. The Browser's own page ("cannot be displayed") serves as the 404. The freeze now hangs only on the three horror pages, and only when the file exists (`pageExists`).
- **Things the plot leaves open (author).** (1) Step 18 deletes `avatar.jpg.php`, but Stage 2's evidence image still holds it (`up-avatar`). That reads as the image of the disk before the cleanup; if it should be the live disk, Stage 1 must not delete it. (2) The injected horror content lives in the database, so the home page still hangs the Browser after step 18; Stage 2's SQL restore is what ends it. (3) Part 3 (logs and database) is not built: the rogue admin's name and the injected post names are still needed.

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
