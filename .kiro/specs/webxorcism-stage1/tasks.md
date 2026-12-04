# Implementation Plan: webxorcism-stage1

Each increment ends with `npm run check` green and one commit. Stop and report after S1-1 and at the end of each part. If a requirement conflicts with the code or the plot, ask instead of choosing. Part 1 only is detailed.

- [ ] S1-0. Spec accepted by the author; `docs/game-plot.md` updated by the author (steps 2a, 2b, ending with the QTA)

## Part 1: the haunting

- [x] S1-1. Task Manager app (Requirement 2)
  - [x] 1.1 Add `proc/spawn` to the sim (actions, validation, step, arbitrary generator, tests)
  - [x] 1.2 `apps/taskmanager`: Applications, Processes and Performance tabs, End Process through `sys.game.endProcess` (`proc/end`, `by: 'gui'`), graphs from sim values
  - [x] 1.3 Register it under the id `taskmanager` (one line in vendor patch P-02a, no other vendor change), scenario `tests/stages/s2-taskmanager.scenario.mjs`
  - [ ] 1.4 STOP AND REPORT (waiting for the author's review)
- [x] S1-2. Web folder lock, `systemctl`, `pkill`, malware reply (Requirement 3). Commit 4548593
  - [x] 2.1 `systemctl` (`stop`, `start`, `restart`, `status`) with the `apache2` / `httpd.exe` alias; `sudo` added to the core commands; sim action `service/start`
  - [x] 2.2 The held web folder: `rm`, `del` and `rmdir` fail while `apache_helper.exe` runs (`Operation not permitted` for `rm`)
  - [x] 2.3 `pkill` and `kill` refuse the helper and print the reply; each reply is a discovery `haunt:reply:N`
  - [x] 2.4 Text table `src/game/stage1/text/en.json` (the malware's replies are the author's to edit)
- [x] S1-3. Haunting runner (Requirement 6, properties S1-P1 to S1-P4)
  - [x] 3.1 `hauntingStep` and its config (`src/game/stage1/haunting.ts`), property tests, mutation-checked
  - [x] 3.2 `createHauntingRuntime`: sim actions and handlers behind one `apply`; the phase is saved in the flag `stage1:haunting`
- [x] S1-4. Pop-ups (Requirement 4): `text/popups.json` (15 system errors, 9 malware lines, for the author to edit), `popupFor`, `src/bridge/popup.ts`
- [x] S1-5. Glitch layer (Requirement 5): `glitchFrame` (pure) and `src/hud/glitch.ts` (an SVG filter on the desktop iframe element plus an overlay in `#screen`)
- [x] S1-6. Lockout, wiper and QTA (Requirements 7 and 8, property S1-P2): `wipe.ts`, `src/bridge/desktop-lockout.ts`, `src/hud/input-block.ts`, sim action `damage/apply`
- [x] S1-7. Browser freeze (Requirement 1): `src/bridge/freeze.ts`, `freeze-start.ts`, vendor patch P-04 (`browser:navigate` event)
  - [x] 7.2 The real trigger: the cursed main page of the author's site (`website.isHorror`)
- [x] S1-8. Checkpoints, handoff and scenarios (Requirement 9, property S1-P5): `s1-freeze`, `s1-haunting`, `s1-climax`, `s1-lockout`; scenarios for each; the end of Stage 1 equals the Stage 2 seed (tested)
  - [ ] STOP AND REPORT (part 1 done, waiting for the author's review)
  - [ ] Wire a normal run to start in Stage 1 (today a normal run still starts from the Stage 2 seed; only stage jumps use `seedStage1Sim`). This needs the author's start screens and the Nokia SMS hook.

## Part 2: the Terminal investigation (Requirement 12)

- [x] P2-1 Settable file times: vendor patch P-05 (`VirtualFileSystem.setTimes`), `PosixFs.setTimes`, checkpoint `times` and `removed`
- [x] P2-2 Terminal: `touch -r` and `-d`, `grep -r -n -E -l -c`, `ls -l` and `date` in story time, the story clock, `find -mtime` against it
- [x] P2-3 Web-root fixture (`src/game/stage1/webroot.ts`): core files, plugin, backdoor, two webshells, honest grep hits; checkpoint `s1-freeze` writes it, `s2-isolate` takes it away
- [x] P2-4 The held rule covers the folder only, so plot steps 10, 12 and 18 work
- [x] P2-5 Scenario `s1-investigation` plays steps 9 to 13 and 17 to 18 on the live desktop
- [ ] Open (author): the plot dates the core files 2021 in a 2003 world; see design.md "Part 2 and 4 as built"

## Part 3: logs and database (detail after part 2)

- [x] `access.log` for Stage 1 already exists in the Log Viewer fixture (`apps/log-viewer/data/access-log.js`)
- [x] WordPress tables (`apps/story/wordpress.js`): rogue admin `wp_support` (registered 02:56:09), the front page (post 2) saved at 03:00:55, permalinks broken at 03:02:18. `mysql` answers `SHOW TABLES` and `SELECT ... FROM wp_users|wp_posts|wp_options` with `WHERE`, `ORDER BY`, `LIMIT`; the clean dump restores the rows

## Part 4: the website (Requirement 13)

- [x] P4-1 (first pass) Placeholder pages rendered from the web root. REPLACED by P4-4; only the step 13 status remains (`site-render.ts`, `startSiteWatch`)
- [x] P4-2 Step 13: the `stage1:features-disabled` flag from the web root
- [x] P4-4 The author's site: served as overlay `site` (`assets/website`, drafts and design sources excluded), shown at `SITE` through vendor patch P-07 (`sys.browserRoute`), links routed by `website.ts`, cursed main page with a jump scare, 404s, the turn saved, the freeze on the cursed page; scenario `s1-freeze` plays it to End Task and back
- [ ] Open (author): `assets/website/` is not committed yet (the author's files)
