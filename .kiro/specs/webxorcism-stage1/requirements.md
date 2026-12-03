# Requirements Document: webxorcism-stage1

## Introduction

This spec covers the gameplay layer for Stage 1 of WEBXORCISM ("Incident Investigation and System Hijack", see `docs/game-plot.md`). It is written in the order it will be built:

1. **The haunting** (plot Phase F, steps 19 to 26, plus the new browser freeze): the web-folder lock, a Task Manager that shows processes, the malware's terminal reply, the fork bomb, error pop-ups, the glitch layer, the lockout and wiper, and the hold-to-force-shutdown quick time action (QTA). It ends on the state Stage 2 starts from.
2. **The Terminal investigation** (Phases C to E): plugin and webshell fixtures, settable file times, `touch -r`, `find -mtime`, `grep -r`.
3. **Logs and database** (Phases B and D): a generated `access.log`, the WordPress tables.
4. **The website** (Phases A and C step 13): blocked until the author provides the site and its cursed version.

Parts 3 and 4 are listed so the plan is complete. Only part 1 is detailed. Parts 2 and 3 are detailed when part 1 is accepted.

It builds on `webxorcism-core` and on `webxorcism-stage2` (objective engine, sim, story file, HUD, Terminal commands). Stage 1 uses the same engines with its own objectives, checkpoints and text.

Out of scope here: the website and its cursed version (author's work), the corrupted boot screen and the title sequence (author's work, `webxorcism-boot`), the Nokia SMS briefing content beyond its hook, and Stage 2.

## Glossary

- **Haunting**: plot Phase F. The malware answers the player's attempts to remove it.
- **Pop-up**: a Win98-style error dialog. Stage 1 only (decision S1-1).
- **Glitch layer**: the screen distortion over the desktop during the climax.
- **Not Responding**: the state of a window that ignores input. Only End Task clears it.
- **QTA**: quick time action. Here: hold one key to force the shutdown.
- **Lockout**: the Start menu and Shutdown button vanish and input stops working.
- **Wiper**: the malware phase that corrupts the OS. It leaves the `damage` list that Stage 2 repairs.

## Requirements

### Requirement 1: The browser freezes on the horror page

**User Story:** As a player, I want the browser to hang on the cursed page, so that I have to use Task Manager and feel the machine is no longer mine.

#### Acceptance Criteria

1. WHEN the Browser shows the horror version of the site and 4 to 8 seconds have passed since the first jump scare, THE game SHALL freeze the Browser window: its title gets "(Not Responding)" and it ignores pointer and key input, including its own close button.
2. WHILE the Browser is frozen, THE Task Manager SHALL list it with the status "Not Responding".
3. WHEN the player ends the Browser task, THE window SHALL close with no save prompt and the freeze SHALL clear.
4. WHEN the player opens the Browser again and loads the site, THE horror page SHALL appear again, because the virus modified the page source (decision S1-3). The freeze SHALL repeat while the site is still modified.
5. THE freeze SHALL be applied in `src/bridge/` only. No vendor file changes for it.
6. THE freeze SHALL start only after the horror page is on screen. A page that is not modified SHALL NOT freeze.

### Requirement 2: Task Manager

**User Story:** As a responder, I want a Task Manager that shows processes and windows, so that I can see what is holding the web folder and try to end it.

#### Acceptance Criteria

1. THE Task Manager SHALL be a build app (`apps/taskmanager`) that replaces the vendor one in the Start menu and for the End Task entry points. It SHALL show two lists: Applications (windows, with status Running, Minimized or Not Responding) and Processes (from the sim: image name, PID, user, CPU, memory).
2. THE Processes list SHALL read `sim.processes` through `sys.game`. It SHALL NOT read the DOM or the window manager for processes.
3. WHEN the player ends a process, THE app SHALL dispatch the sim action `proc/end` with `by: 'gui'`. A refused action SHALL show "Access is denied." in a Win98 dialog.
4. THE app SHALL show a CPU and a memory graph from sim values. During the climax the graphs SHALL rise to 100% (Requirement 6).
5. THE app SHALL work in Stage 2 unchanged, with the same list. Stage 2 Safe Mode shows its base processes.
6. End Task on an application window SHALL close the window through the window manager, with no save prompt when the window is Not Responding.

### Requirement 3: The web folder lock and the first horror moment

**User Story:** As a player, I want deleting the web folder to fail for a reason I can chase, so that the haunting starts from something I did.

#### Acceptance Criteria

1. WHEN the player runs `sudo systemctl stop apache2`, THE service SHALL stop and the web server process SHALL leave the process list, but the `apache-helper` process SHALL stay (decision S1-4: the name follows Stage 2, `apache_helper.exe`).
2. WHEN the player runs `rm -rf /var/www/html` (or any form that removes it) while `apache_helper.exe` runs, THE command SHALL fail with `rm: cannot remove '/var/www/html': Operation not permitted` and nothing SHALL be removed.
3. WHEN the player tries End Task on `apache_helper.exe` in Task Manager, THE sim SHALL refuse with "Access is denied." (owner: root/SYSTEM).
4. WHEN the player runs `sudo pkill -9 apache` (any `pkill` or `kill -9` that targets the helper), THE command SHALL NOT end it and SHALL print the malware's reply instead (a scripted line from the text table).
5. THE first reply SHALL trigger the climax (Requirement 6) after a short delay that the author can set (default 3 seconds), and SHALL do so once per save.
6. Every message of the malware SHALL come from a string table. No sentence is written in code.

### Requirement 4: Error pop-ups

**User Story:** As a player, I want errors to flood the screen, some of them real system errors, so that the machine feels like it is dying and not only haunted.

#### Acceptance Criteria

1. THE game SHALL show pop-ups only in Stage 1 (decision S1-1). A normal boot in Stage 2 SHALL NOT start them.
2. A pop-up SHALL be a Win98-style message window created through `src/bridge/` with a title, icon (error, warning), text and an OK button. Closing one SHALL NOT stop the flood.
3. THE pop-up list SHALL be data in a string table: `kind` (`system` or `malware`), title, text, icon. A `system` pop-up SHALL be a genuine error of the kind Windows shows (a missing DLL, system files gone, a protection fault). A `malware` pop-up SHALL be in the malware's voice.
4. THE flood SHALL escalate: a few pop-ups at first, then an increasing rate, with a hard cap on open pop-ups (default 40) so the page stays responsive.
5. A pop-up SHALL be positioned in the screen rect and SHALL stay inside it.
6. THE schedule (counts, delays, order) SHALL be data and SHALL be replayable with an injected clock, so a test can run the whole flood in milliseconds.
7. WHEN `prefers-reduced-motion` is set, THE flood SHALL use the same pop-ups at a lower rate and without movement.

### Requirement 5: The glitch layer

**User Story:** As a player, I want the screen to distort during the climax, so that the desktop feels corrupted.

#### Acceptance Criteria

1. THE glitch layer SHALL be an overlay in the outer page, clipped to the screen rect, with intensity 0 to 1 set by the climax timeline.
2. THE effects SHALL be: scanline tear, RGB split, flicker and block displacement. Each SHALL be CSS or canvas on the overlay. The desktop iframe SHALL NOT be altered by it.
3. THE glitch layer SHALL NOT capture pointer input (it sets `pointer-events: none`), except where Requirement 7 says input is dead.
4. WHEN `prefers-reduced-motion` is set, THE intensity SHALL be capped and the flicker removed.
5. THE glitch layer SHALL be pure in its model (`intensity(t)`) and tested without a DOM.

### Requirement 6: The climax

**User Story:** As a player, I want the climax to build from the moment I fail to kill the process, so that it feels earned.

#### Acceptance Criteria

1. WHEN the climax starts, THE sim SHALL multiply `apache_helper.exe`: new processes appear in the Processes list at a rising rate (the fork bomb), to a cap (default 60), and CPU and memory rise to 100%.
2. THE multiplication SHALL be sim actions (`proc/spawn`), so the log replays it. Spawned processes SHALL be removed by the Stage 2 seed, which starts from the post-wipe state.
3. THE glitch layer and the pop-up flood SHALL start with the multiplication and rise with it.
4. THE order SHALL be: multiplication, pop-ups, glitch, lockout (Requirement 7). Each stage's delay SHALL be data.
5. THE timeline SHALL run from an injected clock and SHALL be skippable in a stage jump (Requirement 9).

### Requirement 7: Lockout and wiper

**User Story:** As a player, I want to lose control of the machine before the end, so that the final action is the only thing I can do.

#### Acceptance Criteria

1. THE Start menu and the Shutdown button SHALL vanish (hidden by the bridge, restored by nothing in Stage 1).
2. THE wiper SHALL then corrupt the desktop in steps (icons turn to garbage names, windows tear, system dialogs fail) and SHALL apply the sim `damage` of the Stage 2 seed through sim actions, so Stage 2 repairs exactly what the wiper broke.
3. WHEN the wiper finishes, THE desktop SHALL stop accepting input: pointer and keyboard are ignored, except the QTA key (Requirement 8). The screen stays on the corrupted desktop until the player acts.
4. THE input block SHALL be a full-screen overlay in the outer page that swallows pointer events over the screen rect, and a key handler that ignores every key but the QTA key.

### Requirement 8: Force shutdown (QTA)

**User Story:** As a player, I want the way out to be a physical action I perform, so that the stage ends on something I do, not a click on a button.

#### Acceptance Criteria

1. WHEN the input block is active, THE game SHALL show a prompt: hold the QTA key to force the shutdown (decision S1-5: a key to hold; default key Space, set in data).
2. WHILE the key is held, THE game SHALL show progress that fills over a hold time (default 3 seconds). Releasing it SHALL reset the progress.
3. WHEN the hold completes, THE power SHALL go off (`power/off`) and Stage 1 SHALL complete.
4. IF 60 seconds pass from the start of the input block without a completed hold, THEN THE power SHALL go off and Stage 1 SHALL complete the same way. There SHALL be no failed state, no retry and no different ending (decision S1-6).
5. THE QTA SHALL be driven by an injected clock and key events, so a test can run both endings.
6. THE prompt text SHALL come from a string table. Its look is an author skin slot, like the banner.

### Requirement 9: Checkpoints, save and handoff

**User Story:** As a developer, I want to jump into the haunting and out of it into Stage 2, so that each part is testable alone.

#### Acceptance Criteria

1. THE game SHALL add Stage 1 checkpoints in the order range 1 to 99 (core design). The first group: `s1-freeze` (browser freeze, before the web folder), `s1-haunting` (web folder, before the pkill), `s1-climax` (during the fork bomb), `s1-lockout` (input block, QTA waiting).
2. WHEN Stage 1 completes, THE game SHALL set the end-of-Stage-1 flags that the `s2-isolate` checkpoint sets today, and SHALL leave the sim in the state `s2-isolate` expects (machine off, wiper damage applied, no spawned processes, LAN plugged).
3. A test SHALL check that the state at the end of Stage 1 equals the state a jump to `s2-isolate` produces, apart from the clock.
4. THE save SHALL hold the timeline progress, so a reload inside the climax resumes at the last stage, not at its start.
5. THE objectives of Stage 1 SHALL use the Stage 2 objective engine, hints and HUD. The haunting objectives show no tracker during the climax (nothing to do but survive).

### Requirement 10: Rules that carry over

#### Acceptance Criteria

1. Story text SHALL render with `textContent`. No `innerHTML` for pop-ups, replies, prompts or the Task Manager.
2. Only `src/bridge/` SHALL touch upstream objects (windows, dialogs, Start menu).
3. A change to a vendor file SHALL be a numbered patch with a reason. This spec needs none.
4. A stage jump SHALL NOT touch the normal save.
5. THE random parts (pop-up order, glitch seeds) SHALL use the seeded `Rng` so a run replays.
6. THE bundle SHALL add no new dependency.

### Requirement 12: The investigation (Part 2, plot steps 9 to 18)

**User Story:** As a responder, I want the web root to hold what the plot says it holds, with dates that make the timestomping and `find -mtime` puzzles work, so that I can find and remove each piece with ordinary commands.

#### Acceptance Criteria

1. THE web root SHALL hold WordPress files dated 2021, the site's `wp-config.php` dated 2003, the vulnerable plugin `jsmol2wp` (its `jsmol.php` passes `$_GET['query']` to `file_get_contents`), a backdoor in `wp-content/plugins/hello.php`, and two webshells in `wp-content/uploads/2003/11/`.
2. THE backdoor SHALL carry the exact modified time of a core file, be much larger than its sibling plugin files, and hide a base64 blob that it `eval`s. THE second webshell (`avatar.jpg.php`) SHALL carry a core file's time too. THE first webshell (`tmp_up.php`) SHALL keep its true time inside the attack window.
3. A few honest files SHALL match the dangerous-function pattern (a library that decodes base64, a comment that mentions `system()`), so `grep -rnE` returns noise as well as the real files.
4. THE file times SHALL be settable (vendor patch P-05). A checkpoint SHALL be able to give files times and to take away files an earlier checkpoint wrote (`times`, `removed`), so Stage 2 checkpoints do not inherit the Stage 1 web root.
5. THE Terminal SHALL provide `touch -r REF FILE` (copies the time exactly) and `touch -d "YYYY-MM-DD HH:MM"` (story wall clock, +0700), `grep` with `-r -n -E -l -c -i -v`, `ls -l` and `date` in story time, and `find -mtime` measured against the story clock.
6. THE story clock SHALL start at 14:00 on 21 Nov 2003 (+0700) when the page starts and run at real speed. A file dated after the clock SHALL match no `-mtime` test, so a 2021 date on a 2003 machine does not look new.
7. THE web folder itself SHALL stay held while the helper runs (plot step 20), but files and folders inside it SHALL be removable (steps 10, 12 and 18).

### Requirement 13: The construction site and the turn (Part 4, plot step 2)

**User Story:** As a player, I want to browse the company's site and have it turn into the cursed page under me, so that the haunting starts from something I did.

#### Acceptance Criteria

1. THE Browser SHALL show the author's site (`assets/website/normal/`) at the story's address (`SITE`, `http://www.serasoft.local`). Its scripts SHALL run; it SHALL have no access to the desktop.
2. THE links of the site SHALL go through the game: the main page (`/`, `index.html`) is the normal page; `services.html` and `gallery.html` (with any `#section`) SHALL turn the site into the cursed main page (`assets/website/cursed/index.png`); `about.html`, `blog.html`, `contact.html` and every other path SHALL be the server's 404. A button that sets `location.href` SHALL behave like a link.
3. THE turn SHALL be saved (`stage1:site-cursed`). From then on the main page SHALL be the cursed page whenever the site loads (decision S1-3). The cursed page SHALL show the picture full width with a jump scare about 1.6 seconds after it appears; with `prefers-reduced-motion` only a short dim.
4. THE Browser SHALL hang 4 to 8 seconds after the cursed page appears (Requirement 1). A 404 or the normal main page SHALL NOT hang it.
5. THE turn SHALL happen in Stage 1 only. After Stage 1, `services.html` and `gallery.html` SHALL be 404 like the other pages.
6. THE stock photos the pages refer to (`images/photos/`) are not shipped (author's decision, 3 Dec): they SHALL not be requested and SHALL keep their space on the page. The abandoned horror drafts (`normal/horror/`, `normal/images/666/`) and the design sources SHALL be neither served nor built.
7. Plot step 13 (the web root no longer depends on the plugin) SHALL still be read from the web root on the disk (`stage1:features-disabled`); the Browser does not show it.

### Requirement 11: Blocked and later parts

#### Acceptance Criteria

1. WHEN the author provides the website, THE spec SHALL add requirements for plot Phase A steps 2 and 13 and for the freeze trigger (the page signals "horror content shown").
2. UNTIL then, THE freeze SHALL be triggered by a stand-in: a flag `stage1:horror-page-shown`, set by a test hook or by the placeholder page (a local test page marked as modified).
3. THE rogue admin's name and the injected post names SHALL be asked before Phase D is built (the same open question as Stage 2 11c).
4. File times SHALL be settable before Phase C is built (Stage 2 tasks, "Stage 1 items recorded here").
