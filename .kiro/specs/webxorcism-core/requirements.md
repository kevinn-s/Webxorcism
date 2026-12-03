# Requirements Document

## Introduction

WEBXORCISM is a browser game set on a fictional late-90s workstation (SeraOS) shown inside a dark office monitor backdrop. This spec, webxorcism-core, covers the platform the game runs on: the monitor scene, the vendored Sera Workserver 2002 style desktop (wieslawsoltes/Win98, MIT), the core runtime (state, events, save, boot), the Terminal engine and its access to the virtual disk, procedural audio, backdrop switching, the checkpoint mechanism, the extension point for the game layer, and the contract for the simulated system model.

In scope in full: milestones M1 to M5 (desktop inside the monitor, core runtime and Terminal, backdrop variants and asset pipeline, audio, extension point and deploy). The M6 to M8 platform contracts (simulated system model, game-app integration and game commands) are specified here only at the level of requirements. Their internals belong to the story model spec and the per-app specs.

Deferred and out of scope for this spec: the CRT overlay (only the empty slot is reserved), the SeraOS rebrand and asset replacement, trimming unused upstream packages, the story content and the Stage 1 and Stage 2 walkthrough, and the backdrop story order. Each of these belongs to a later spec.

## Glossary

- **Desktop**: the Sera Workserver 2002 style desktop provided by the vendored upstream project, including its window manager, taskbar, Start Menu and applications.
- **Upstream**: the open-source project wieslawsoltes/Win98 at the commit pinned in vendor/UPSTREAM.md.
- **Vendored desktop**: the copy of upstream kept in vendor/win98/ and served as plain ES modules.
- **Patch (P-xx)**: a numbered, logged change to a vendored file. Each patch is recorded in vendor/UPSTREAM.md and exported to vendor/patches/.
- **Monitor scene**: the 1920x1080 backdrop image plus the desktop iframe placed on its screen.
- **Screen rect**: the flat rectangle of the monitor screen in backdrop pixels, SCREEN_RECT = {x: 433, y: 166, width: 1097, height: 827}.
- **OS size**: the logical size of the desktop, 800x600 px.
- **Backdrop**: one of the eight monitor images, selected by a BackdropKey.
- **BackdropKey**: a typed identifier for one backdrop, from l10-none to l6-pure (two light levels times four blood variants).
- **Terminal**: the command-line application (id terminal) with a POSIX-style command language.
- **PosixFs**: the adapter that maps POSIX paths onto the upstream virtual volume.
- **Volume**: the upstream virtual disk, persisted in IndexedDB.
- **GameState**: the typed state object of the game, held by the Store.
- **Store**: the single owner of GameState, with subscribe and update functions.
- **EventBus**: the publish and subscribe channel used between core modules.
- **Save**: the versioned record of session and game state kept in localStorage.
- **Checkpoint**: a named point in the walkthrough, described as data, used for player progress and for developer stage jumps.
- **Stage jump**: opening the game at a checkpoint through the stage query parameter or the stage command. Development builds only.
- **Sim**: the simulated system model that holds processes, services, tasks, registry values, event logs, network state, web server state, database rows, drives and shadow copies.
- **SimAction**: a named change to the sim, applied only through simStep.
- **SimRule**: a story rule registered by the game layer that can answer or change a SimAction.
- **GameModule**: the extension point through which the game layer registers commands, seeds state and reacts to scene events.
- **Build app**: an app written for this project and registered through the desktop application API.
- **Extend app**: an upstream app changed by a numbered patch that adds a provider seam. Without a provider it behaves like upstream.
- **Reuse app**: an upstream app used without changes.
- **Provider seam**: a check in an Extend patch that reads sys.simulation.<name> when it exists and runs upstream code otherwise.

## Requirements

### Requirement 1: Desktop inside the monitor screen

**User Story:** As a player, I want the Sera Workserver 2002 style desktop to appear inside the monitor screen of the backdrop, so that the game looks like a real machine in a dark office.

#### Acceptance Criteria

1. The Monitor scene SHALL show the vendored desktop at a logical size of 800x600 px.
2. The Monitor scene SHALL scale the desktop by 1.37125 into the screen rect of the 1920x1080 backdrop.
3. The Monitor scene SHALL contain-fit the whole backdrop into the browser viewport and centre it, with letterboxing where the aspect ratios differ.
4. WHEN the player drags a window by its title bar, THE Monitor scene SHALL move the window so that it stays under the pointer at every supported viewport size.
5. WHEN the player clicks the Start button or a desktop icon, THE Monitor scene SHALL open the expected menu or application.
6. THE Monitor scene SHALL use the scaled render mode, so no fallback render mode is needed. The separate 4:3 view mode is specified in Requirement 22.

### Requirement 2: Scene fit and resize behaviour

**User Story:** As a player, I want the monitor to resize smoothly with my browser window, so that the picture stays sharp and aligned.

#### Acceptance Criteria

1. WHEN the browser viewport changes size, THE Monitor scene SHALL recompute the fit and update the stage transform at most once per animation frame.
2. IF the computed fit is not a finite number, THEN THE Monitor scene SHALL keep the last valid transform until the next resize.
3. THE Monitor scene SHALL compute its scale and offsets from the constants in scene-config only, with no duplicated numbers in other modules.
4. The Monitor scene SHALL keep the desktop visible and usable at 440x320 window size and above, as measured by the desktop window geometry.

### Requirement 3: Vendored upstream integrity

**User Story:** As a judge, I want to see clearly which code is third-party and unchanged, so that I can tell it apart from the work built for this project.

#### Acceptance Criteria

1. THE project SHALL record the pinned upstream commit SHA in vendor/UPSTREAM.md.
2. THE vendored desktop SHALL contain only the logged patches as changes relative to the pinned commit.
3. WHEN a patch is applied, THE project SHALL export it as a unified diff to vendor/patches/.
4. WHILE the vendored desktop is built into the project, THE project SHALL keep npm run test:upstream and npm run check:upstream passing.
5. WHEN the vendored desktop is served without the monitor scene, THE desktop SHALL still boot in standalone mode.

### Requirement 4: Patch and extension hooks

**User Story:** As a developer, I want every change to upstream to be small, named and reversible, so that upstream updates stay manageable.

#### Acceptance Criteria

1. THE project SHALL apply patches P-02a, P-02b and P-02c, each recorded in vendor/UPSTREAM.md with its file and purpose.
2. WHEN patch P-03 is applied, THE desktop SHALL use a database name and settings key that do not collide with other copies of the desktop on the same origin.
3. WHEN the page is opened with a db query parameter, THE desktop SHALL use that value as the database name, with webxorcism-volume as the default.
4. WHEN an Extend patch runs without a provider, THE affected upstream feature SHALL behave exactly as it does in the pinned commit.
5. THE project SHALL register no more than one extension mechanism for new applications, and SHALL document which one it uses.

### Requirement 5: Build, dev server and static serving

**User Story:** As a developer, I want one command to run the game locally and one to build it for hosting, so that testing and deployment are simple.

#### Acceptance Criteria

1. WHEN the developer runs npm run dev, THE dev server SHALL serve the monitor scene and the vendored desktop at /desktop/.
2. WHEN the developer runs npm run build, THE build SHALL write the scene to dist/ and copy the vendored desktop to dist/desktop/.
3. THE build SHALL use the relative base path ./ so that it works on a GitHub Pages project site and on any static host.
4. IF a request path resolves outside its root folder, THEN THE dev server and the preview server SHALL respond with status 403.
5. IF a requested file does not exist, THEN THE dev server and the preview server SHALL respond with status 404.

### Requirement 6: Backdrop variants and switching

**User Story:** As a player, I want the monitor backdrop to change as the story progresses, so that the room feels like it is decaying.

#### Acceptance Criteria

1. THE backdrop manager SHALL define exactly eight BackdropKeys, from l10-none to l6-pure.
2. WHEN setBackdrop is called with a valid key, THE backdrop manager SHALL show that backdrop, and WHEN called with a key that is not valid, THE backdrop manager SHALL leave the current backdrop unchanged.
3. WHILE two requests arrive in quick succession, THE backdrop manager SHALL show the most recent request and ignore late load events for earlier keys.
4. WHERE the player has enabled reduced motion, THE backdrop manager SHALL switch backdrops without a crossfade.
5. WHEN preloadBackdrop is called, THE backdrop manager SHALL load that backdrop without changing the one on screen. The backdrop manager SHALL NOT preload any backdrop on its own.
6. IF a backdrop file fails to load in one format, THEN THE backdrop manager SHALL try the next format in the order avif, webp, png.
7. IF every format of a backdrop fails, THEN THE backdrop manager SHALL keep the current backdrop visible and SHALL log a warning that names the key.

### Requirement 7: Backdrop asset pipeline

**User Story:** As a developer, I want the large source images converted into web-friendly formats automatically, so that the first load stays fast and the originals stay untouched.

#### Acceptance Criteria

1. WHEN npm run assets runs, THE pipeline SHALL write AVIF, WebP and PNG versions of each backdrop to the public output folder.
2. THE pipeline SHALL NOT modify or delete any file in assets/background/.
3. THE project SHALL include a check that every BackdropKey maps to an existing source file.
4. THE project SHALL include a check that every backdrop has the same screen rect as the default backdrop, within one pixel.
5. THE project SHALL contain file names of backdrop sources only in the backdrop configuration module.

### Requirement 8: Core runtime, boot and fatal errors

**User Story:** As a player, I want the machine to start in a believable way and to report failures clearly, so that I know what happened.

#### Acceptance Criteria

1. THE core runtime SHALL deliver each event to subscribers in registration order, using a snapshot taken when the event is emitted.
2. IF an event handler throws, THEN THE EventBus SHALL report the error on bus:handler-error and SHALL continue delivering to the other handlers.
3. IF an event is emitted again from inside its own handler more than 32 levels deep, THEN THE EventBus SHALL drop the extra emissions and SHALL report the event on bus:handler-error.
4. WHEN the desktop does not signal ready within 15 seconds, THE boot state machine SHALL show the fatal screen with the error text rendered as plain text.
5. WHEN the player chooses Restart on the fatal screen, THE project SHALL save the current state and reload the page.
6. THE boot state machine SHALL show a power-on prompt and a POST screen before the desktop, and SHALL skip the POST screen when the setting skipPost is true.

### Requirement 9: Save data

**User Story:** As a player, I want my progress and settings to survive a page reload, so that I do not lose my place.

#### Acceptance Criteria

1. THE save SHALL store a version number and the session, settings, scene and flags parts of GameState.
2. WHEN a save is read, THE save decoder SHALL validate every field and SHALL return defaults for any field that is invalid.
3. IF a save is not valid JSON, is larger than 1 MB, or has a newer version than the code supports, THEN THE save decoder SHALL start from defaults, copy the raw value to webxorcism:save:corrupt, and log a warning.
4. THE save SHALL keep at most 200 history entries.
5. IF localStorage is unavailable or full, THEN THE project SHALL disable autosave and SHALL log a warning.
6. THE save SHALL NOT store the volume contents, because the volume persists itself in IndexedDB.

### Requirement 10: Terminal command language

**User Story:** As a player, I want the Terminal to behave like a real Linux shell, so that the investigation feels authentic.

#### Acceptance Criteria

1. WHEN the player submits a line with an unterminated quote, a trailing backslash, or a dangling operator or redirect, THE Terminal SHALL print a syntax error, exit with status 2, and run nothing from that line.
2. WHEN the player types a command that does not exist, THE Terminal SHALL print a "command not found" message and exit with status 127.
3. WHEN a command throws an unexpected error, THE Terminal SHALL print an internal error message, exit with status 1, and still run the remaining items separated by semicolons.
4. THE Terminal SHALL support pipelines, the redirects > and >>, and the operators && || and ;.
5. THE Terminal SHALL provide the built-in commands ls, cd, pwd, cat, echo, grep, mkdir, touch, rm, mv, cp, head, tail, wc, clear, help and history, with error text in the same style as a Bash shell.
6. WHEN the player presses Up or Down, THE Terminal SHALL move through the command history. WHEN the player presses Tab, THE Terminal SHALL complete the file or command name where one unique match exists.
7. WHEN the player presses Ctrl+C, THE Terminal SHALL cancel the current line. WHEN the player presses Ctrl+L, THE Terminal SHALL clear the output.
8. THE Terminal SHALL keep at most 2000 output lines, removing the oldest lines first.
9. The Terminal SHALL print an error prefix on every error line. The exact prefix is decided by Open Question 11.

### Requirement 11: Volume access through PosixFs

**User Story:** As a developer, I want every Terminal command to reach the virtual disk through one adapter, so that files behave the same in the Terminal and in the desktop applications.

#### Acceptance Criteria

1. THE PosixFs adapter SHALL map POSIX paths onto the upstream volume through one documented mapping.
2. THE PosixFs adapter SHALL resolve names case-insensitively, and SHALL keep the case the file was created with.
3. THE PosixFs adapter SHALL return a result for each operation and SHALL NOT throw.
4. IF a file is read-only, THEN THE PosixFs adapter SHALL refuse writes with a "Permission denied" result.
5. IF the volume reports a storage error, THEN THE Terminal SHALL show a one-line warning at the next prompt.
6. THE PosixFs adapter tests SHALL run against the real upstream VirtualFileSystem, not a copy of it.

### Requirement 12: Procedural audio

**User Story:** As a player, I want the machine to sound like an old PC, so that the atmosphere is stronger.

#### Acceptance Criteria

1. THE AudioController SHALL provide a CRT hum, mechanical clicks, an 800 Hz error beep and disk seek clicks.
2. THE AudioController SHALL create no audio nodes before the player has made a user gesture.
3. THE AudioController SHALL limit the number of simultaneous voices and the rate of repeated sounds.
4. WHEN the upstream muted setting is true, THE AudioController SHALL produce no sound.
5. WHEN the upstream volume setting changes, THE AudioController SHALL apply the new volume to sounds that start after the change.
6. IF Web Audio is unavailable or resume fails, THEN THE AudioController SHALL do nothing and the game SHALL remain fully playable.

### Requirement 13: Checkpoints and stage jumps

**User Story:** As a developer, I want to start the game at any point of the walkthrough and check each part automatically, so that testing takes seconds instead of minutes.

#### Acceptance Criteria

1. THE checkpoint list SHALL have unique ids that match the id pattern, strictly increasing order values, and valid flag keys and backdrop keys. IF a list breaks any rule, THEN validation SHALL report the checkpoint that breaks it.
2. WHEN a checkpoint is resolved, THE checkpoint SHALL combine the deltas of all earlier checkpoints in order, and the result SHALL include the flag core:checkpoint with the checkpoint id.
3. WHEN a stage jump is applied, THE checkpoint SHALL replace the flags, backdrop and working directory with the resolved values, and SHALL NOT keep flags from the earlier state.
4. WHEN the game calls reach with a checkpoint, THE progress flag SHALL change only if the new checkpoint has a greater order than the current one.
5. WHILE the build is a production build, THE stage query parameter SHALL be ignored.
6. WHEN stage mode is on, THE project SHALL use the save key webxorcism-stage:save and the volume database webxorcism-volume-stage, so that a developer playthrough never overwrites a normal save.
7. WHEN the developer runs npm run stage, THE command SHALL list every checkpoint with its one-line summary. WHEN the developer gives an unknown id, THE command SHALL exit with status 1 and show the list.
8. WHEN a stage scenario finishes, THE scenario SHALL pass only if the resulting state contains every flag and file of the checkpoint it reaches.

### Requirement 14: Simulated system model contract

**User Story:** As a developer, I want all the apps to show the same facts about the simulated machine, so that a process, a timestamp or a port cannot disagree between two windows.

#### Acceptance Criteria

1. THE sim SHALL change only through simStep with a named SimAction.
2. WHEN a SimAction is applied, THE sim SHALL use the first SimRule that matches it, and SHALL use the default reducer when no rule matches.
3. WHEN a SimAction changes the sim, THE kernel SHALL emit sim:changed with the action type. WHEN a SimAction is refused, THE kernel SHALL emit sim:denied with the reason.
4. THE sim SHALL be part of GameState, so that saves and checkpoints include it.
5. WHEN the machine is started in safe mode, THE sim SHALL start no autostart item (service, scheduled task or Run key).
6. THE generated logs, database rows and file timestamps SHALL come from one story file, and the same story file and seed SHALL produce the same output.
7. THE apps SHALL read the sim only through the selector functions, and SHALL NOT read the sim state object directly.

### Requirement 15: App kinds and integration

**User Story:** As a developer, I want each game app to be added in a known way, so that the desktop changes stay predictable.

#### Acceptance Criteria

1. THE Build apps SHALL register through the desktop application API and SHALL read game data only through the sim selectors.
2. THE Extend apps SHALL read simulation data only through sys.simulation providers declared in src/types/win98.d.ts.
3. THE Reuse apps SHALL be used without any change to their upstream files.
4. THE providers SHALL be built only in src/bridge/, so that no other module touches upstream objects.

### Requirement 16: Game commands in the Terminal

**User Story:** As a player, I want the forensic and system commands to work in the Terminal, so that the investigation uses the tools real responders use.

#### Acceptance Criteria

1. THE core Terminal SHALL NOT contain system or game commands. Those commands SHALL be registered by a game module.
2. WHEN a game module registers a command, THE Terminal SHALL run it like a core command, and WHEN the module unregisters it, THE Terminal SHALL stop running it.
3. WHEN a SimRule answers a command, THE Terminal SHALL print the text the rule returns and use the exit status the rule returns.

### Requirement 17: Game module extension point

**User Story:** As a game developer, I want a clear place to add story logic without changing the core, so that the story can grow safely.

#### Acceptance Criteria

1. THE GameModule SHALL register and unregister commands through its context.
2. WHEN the game boots twice on the same save, THE seed of a GameModule SHALL run once and SHALL leave the state the same on the second boot.
3. WHEN a GameModule is disposed, THE listener count of the EventBus SHALL return to its value before the module was installed.
4. WHEN a GameModule calls ctx.scene.setBackdrop, THE scene.backdrop value in GameState SHALL change to that key.

### Requirement 18: Security of rendered content

**User Story:** As a developer, I want the game to be safe to run, so that a save file or a story text cannot inject code into the page.

#### Acceptance Criteria

1. THE project SHALL render user-derived and save-derived text with textContent or with the escapeHTML helper, and SHALL NOT insert it with innerHTML.
2. THE project SHALL build backdrop URLs only from keys that pass the isBackdropKey check.
3. THE project SHALL NOT use eval or new Function.
4. THE page SHALL include the Content Security Policy from the design, with img-src, style-src, script-src, frame-src and media-src set as listed.
5. THE project SHALL NOT wrap global DOM APIs, because the pointer shim is not used.

### Requirement 19: Testing and quality gates

**User Story:** As a developer, I want automated checks that catch regressions, so that each milestone can be trusted.

#### Acceptance Criteria

1. THE project SHALL include unit tests for the core modules and property tests written with fast-check, running 200 cases locally and 1000 cases in CI.
2. THE core and bridge modules SHALL reach at least 90 percent line coverage.
3. THE project SHALL include smoke checks S1 to S8 and S13 to S15 that run in CI.
4. WHEN a pull request is merged, THE CI workflow SHALL run the typecheck, the tests, the upstream tests and the build, and SHALL fail if any of them fails.

### Requirement 20: Deployment and disclosure

**User Story:** As a judge and as the author, I want the public copy to be built automatically and to state clearly which work is third-party, so that the submission is honest and reproducible.

#### Acceptance Criteria

1. THE project SHALL include a GitHub Pages workflow that builds dist/ and deploys it.
2. THE README SHALL state that the vendored desktop is pre-existing third-party work and SHALL name its licence.
3. THE project SHALL NOT publish a public deployment that shows Microsoft or Windows names and icons until Open Question 4 is decided by the author.
4. THE project SHALL record the licence and attribution of each font and icon asset in its notices file.

### Requirement 21: Deferred scope

**User Story:** As a reviewer, I want the scope of this spec to be explicit, so that deferred work is not mistaken for missing work.

#### Acceptance Criteria

1. THE project SHALL keep the empty crt-slot element as the only CRT seam in this spec, and SHALL NOT implement scanlines, vignette, glow or flicker.
2. THE project SHALL NOT rebrand the vendored desktop or replace its icons and fonts in this spec.
3. THE project SHALL NOT remove any upstream package in this spec.
4. THE project SHALL NOT define the story content, the Stage 1 or Stage 2 walkthrough steps, or the backdrop story order in this spec.

### Requirement 22: View modes (monitor and 4:3)

**User Story:** As a player, I want to switch between the monitor view and a plain 4:3 view of the desktop, so that I can choose between the office atmosphere and a larger desktop.

#### Acceptance Criteria

1. THE game SHALL provide two view modes: monitor mode (the backdrop with the desktop inside the screen rect) and 4:3 mode (a black surround with the desktop at the largest 4:3 size that fits the viewport, centred).
2. WHILE in 4:3 mode, THE game SHALL scale the 800x600 desktop by min(viewportWidth / 800, viewportHeight / 600) and SHALL NOT show the backdrop or the monitor frame.
3. WHEN the player switches view mode, THE game SHALL change the layout without reloading the desktop and without closing any of its windows.
4. THE game SHALL save the chosen view mode in the settings and SHALL restore it at the next start, with monitor mode as the default.
5. WHILE in 4:3 mode, THE desktop SHALL receive pointer input at the position under the pointer, as it does in monitor mode.
6. WHILE a story step needs a scene hotspot that exists only in monitor mode (for example the power cable), THE game SHALL NOT leave the player unable to complete the step in 4:3 mode. The mechanism (a forced switch or an on-screen action) is decided in the game spec.
7. THE outer-page overlays (haunting effects and the SMS briefing) SHALL position correctly in both view modes.

### Requirement 23: 4:3 picture filter (light)

**User Story:** As a player, I want an optional soft, faded "low quality photo" look in 4:3 mode, so that the desktop feels like an old recording while the text stays readable.

#### Acceptance Criteria

1. THE game SHALL provide a picture filter with two settings, off and light, with light as the default in 4:3 mode.
2. WHEN the filter is set to light, THE game SHALL apply to the desktop area the CSS filter chain blur(0.4px) contrast(0.95) saturate(0.85) brightness(0.97), a grain overlay at 0.10 opacity, and a vignette at 0.25 opacity.
3. WHILE in monitor mode, THE game SHALL NOT apply the filter.
4. THE filter SHALL apply to the desktop and to the haunting effects drawn over it. THE filter SHALL NOT apply to the black surround or to the SMS briefing overlay.
5. THE grain and vignette overlays SHALL ignore pointer events, so that they never block input to the desktop.
6. THE grain SHALL be static. IF animated grain is added later, THEN it SHALL change fewer than three times per second and SHALL be off when the player has chosen reduced motion.
7. THE game SHALL save the filter setting and SHALL let the player turn it off.
8. THE filter SHALL leave the desktop menu and label text readable, as checked on a screenshot of the 4:3 desktop at 1920x1080.
