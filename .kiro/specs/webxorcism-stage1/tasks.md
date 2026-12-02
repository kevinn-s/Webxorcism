# Implementation Plan: webxorcism-stage1

Each increment ends with `npm run check` green and one commit. Stop and report after S1-1 and at the end of each part. If a requirement conflicts with the code or the plot, ask instead of choosing. Part 1 only is detailed.

- [ ] S1-0. Spec accepted by the author; `docs/game-plot.md` updated by the author (steps 2a, 2b, ending with the QTA)

## Part 1: the haunting

- [x] S1-1. Task Manager app (Requirement 2)
  - [x] 1.1 Add `proc/spawn` to the sim (actions, validation, step, arbitrary generator, tests)
  - [x] 1.2 `apps/taskmanager`: Applications, Processes and Performance tabs, End Process through `sys.game.endProcess` (`proc/end`, `by: 'gui'`), graphs from sim values
  - [x] 1.3 Register it under the id `taskmanager` (one line in vendor patch P-02a, no other vendor change), scenario `tests/stages/s2-taskmanager.scenario.mjs`
  - [ ] 1.4 STOP AND REPORT (waiting for the author's review)
- [ ] S1-2. Web folder lock, `systemctl`, `pkill`, malware reply (Requirement 3)
  - [ ] 2.1 `systemctl` (`stop`, `start`, `status`, `restart` for `apache2` and `mysql`) with the `apache2` / `httpd.exe` alias
  - [ ] 2.2 Rule `stage1/web-folder-held`; `rm -rf /var/www/html` fails with `Operation not permitted`
  - [ ] 2.3 `pkill` and `kill`: refuse for the helper and print the reply from the text table
  - [ ] 2.4 Text table `src/game/stage1/text/en.json` and its tests (loader, params, used keys)
- [ ] S1-3. Haunting runner (Requirement 6, properties S1-P1 to S1-P4)
  - [ ] 3.1 `hauntingStep` and its config, with property tests under an injected clock
  - [ ] 3.2 Effects wiring: sim actions and bridge calls, behind one `applyEffects`
- [ ] S1-4. Pop-ups (Requirement 4)
  - [ ] 4.1 `popups.json` written by the agent for the author to edit: genuine system errors and malware messages
  - [ ] 4.2 `src/bridge/popup.ts`, cap, placement in the screen rect, reduced-motion rate
- [ ] S1-5. Glitch layer (Requirement 5)
  - [ ] 5.1 `glitchModel` (pure, tested) and the canvas overlay
- [ ] S1-6. Lockout, wiper and QTA (Requirements 7 and 8, property S1-P2)
  - [ ] 6.1 Hide Start and Shutdown; wiper steps and `damage` actions
  - [ ] 6.2 Input block overlay, QTA prompt and hold progress, 60 s auto power-off
- [ ] S1-7. Browser freeze (Requirement 1)
  - [ ] 7.1 `src/bridge/freeze.ts` and the Not Responding status in the Task Manager
  - [ ] 7.2 Stand-in trigger flag `stage1:horror-page-shown` and a local test page
- [ ] S1-8. Checkpoints, handoff and scenarios (Requirement 9, property S1-P5)
  - [ ] 8.1 `s1-freeze`, `s1-haunting`, `s1-climax`, `s1-lockout`
  - [ ] 8.2 The end-of-Stage-1 state equals the `s2-isolate` state; test
  - [ ] 8.3 One scenario per checkpoint; STOP AND REPORT at the end of part 1

## Part 2: the Terminal investigation (detail after part 1)

- [ ] Settable file times (vendor patch), `touch -r`, `find -mtime` against real times
- [ ] Web-root fixtures: `jsmol.php`, `hello.php` with the obfuscated blob, `uploads/` webshells, `avatar.jpg.php`
- [ ] `grep -r` with the dangerous-function patterns; plugin removal; backdoor deletion

## Part 3: logs and database (detail after part 2)

- [ ] Stage 1 `access.log` generator in the story file (SMOL chain, `php://filter` request, `cmd=` requests, rogue login)
- [ ] WordPress tables in the `db` slice (`wp_users`, `wp_posts`, `wp_options`). ASK for the rogue admin's name and the injected post names first.

## Part 4: the website (blocked on the author's site)

- [ ] Browser plot steps 2, 13 and the freeze trigger
