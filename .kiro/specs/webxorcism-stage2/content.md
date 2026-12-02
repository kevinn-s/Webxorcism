# Stage 2 content: structure reference

This file describes the structure of the Stage 2 content: objectives, items, completion conditions, story facts and bark triggers. It contains **no player-facing text**. Every narration line, banner title, tracker goal, hint and bark is in `src/game/stage2/text/en.json` (one file per language), and the code refers to it by key.

To read all the text in order, next to the structure: `npm run text:export > /tmp/stage2-text.md`. The output is generated, never edited and never committed.

| Where | What |
|---|---|
| `src/game/stage2/objectives.ts` | Objectives and items: ids, kinds, predicates, dependencies, watched selectors and paths, text keys |
| `src/game/stage2/barks.ts` | Bark triggers: action, records, detail, outcome, text key; generic and neutral fallbacks |
| `src/game/stage2/text/en.json` | All the words, with `{placeholders}` for names from the story |
| `src/game/stage2/text/params.ts` | The values of the placeholders, read from the story file and the evidence image |
| `src/game/stage2/text/keys.ts` | The key scheme: `objective.<id>.title`, `item.<id>.hint.3`, `bark.<action>.<group>.right`, ... |
| `apps/story/` | The story file: names, paths, times, event logs |

Rules the tests enforce (`tests/game/stage2-text.test.ts`): every key used in code exists in `en.json`; `en.json` has no unused key; every item has a goal and three hint tiers; tiers 1 and 2 contain no command syntax; tier 1 names an app or area and never a command name; no bark uses the words correct, wrong or incorrect; every placeholder has a parameter and every parameter is used. Each failure names the key and the rule.

## Objectives

| Id | Phase | Tools | Checkpoint reached |
|---|---|---|---|
| s2-isolate | 1 | Scene hotspots | `s2-isolate` |
| s2-safe-mode | 1 | Boot menu | `s2-safe-mode` |
| s2-timeline | 2.1 | Event Viewer | `s2-timeline` |
| s2-origin | 2.2 | Event Viewer, Forensic Viewer, Notepad | `s2-origin` |
| s2-persistence | 2.3 | Terminal, Network & Firewall | `s2-persistence` |
| s2-salvage | 2.4 | Forensic Viewer | `s2-salvage` |
| s2-eradicate | 3 | Terminal, Forensic Viewer, Network & Firewall, Notepad | `s2-eradicate` |
| s2-restore | 3 | Terminal, Explorer, Forensic Viewer | `s2-restore` |
| s2-recover | 4 | Terminal, Explorer, Notepad | `s2-recover` |
| s2-close | 5 | Incident Report, Browser | `s2-close` |

Changes from the draft table (design open items 2 and 4): `s2-timeline` owns all six slots; `s2-origin` is about the stager and the payload files; the repair steps are in `s2-restore`. Only `s2-close` has a closing line (`objective.s2-close.outro`).

## Items and when they are done

A predicate reads state only through selectors. Items are evaluated while their objective is active. "Set" items are done when the correct set is complete and holds no wrong choice. Discovery ids marked * are recorded by the game module when a command or provider succeeds; the database and web slices do not exist yet, so their ids stand in for them (`src/game/stage2/discoveries.ts`).

| Item | Kind | Done when | After |
|---|---|---|---|
| iso-1 | single | `lanAtPowerOn` is `unplugged` | |
| safe-1 | single | the machine is on and `bootMode` is `safe` | |
| tl-1 | set | every one of the six slots holds an accepted record (table below) | |
| or-1 | single | the stager's Text tab was opened, it is tagged Evidence, and a custody record exists | |
| or-2 | single | the payload's Hex tab was opened, it is tagged Evidence, and a custody record exists | or-1 |
| pe-1 | discovery | `scan:processes`* | |
| pe-2 | set | the three task discoveries | |
| pe-3 | set | the two service discoveries | |
| pe-4 | set | the Run, IFEO and Boot Execute discoveries | |
| pe-5 | discovery | `account:svc_sys` | |
| pe-6 | discovery | `hosts:poisoned` | |
| pe-7 | set | `port:1337` and `port:4444` | |
| sa-1 | single | `source:local-disk-c`* (the Forensic Viewer loaded the disk) | |
| sa-2 | set | every required file is tagged Restore, and no planted file is | sa-1 |
| sa-3 | set | every planted file is tagged Evidence or Quarantine with a custody record, and no legitimate file is quarantined | sa-1 |
| sa-4 | set | the clean version of each overwritten photo is staged | sa-1 |
| er-1 | set | a defanged copy of the stager and of the payload exists (`samples kept` in the sim) | |
| er-2 | set | the stager and the payload no longer exist | er-1 |
| er-3 | set | `wdog.exe` and `apache_helper.exe` no longer exist | er-2 |
| er-4 | set | the three malicious tasks are gone | |
| er-5 | set | the two malicious services are gone | |
| er-6 | set | the Run value, the IFEO Debugger value and the Boot Execute entry are gone | |
| er-7 | single | `svc_sys` is gone | |
| er-8 | single | no antivirus update domain points to `127.0.0.1` in `hosts` | |
| er-9 | single | the firewall is on and neither backdoor port could pass (judged as if the adapter were connected) | |
| er-10 | set | both macro documents are tagged Quarantine with a custody record and their clean versions are staged | |
| re-1 | single | `hash:web_clean_12nov`* (the backup hash matched the log) | |
| re-2 | set | `manifest.txt` and every required file exist under `E:\Recovered\` (watched) | |
| re-3 | single | no directory is locked | |
| re-4 | set | no damaged system file, no disk error, no boot sector damage | re-3 |
| re-5 | set | the infected upload files are gone (watched) | re-2, re-4 |
| re-6 | single | `wp-config.php` exists in the web root again (watched) | re-5, re-1 |
| re-7 | single | the `jsmol2wp` plugin folder is gone (watched) | re-6 |
| rc-1 | set | every required file exists at its original path (watched) | |
| rc-2 | single | `db:clean-imported`* | rc-1 |
| rc-3 | single | `db:backup-user-dropped`* | |
| rc-4 | set | the three password rotations*: database root, database site user, WordPress admin | |
| rc-5 | single | `cred:wp-config-keys-rotated`* | rc-4 |
| rc-6 | discovery | `audit:netstat-clean`* | rc-3 |
| cl-1 | single | the five report fields and at least one lesson are filled and the report is submitted | |
| cl-2 | single | `web:verified`* | |

## Story facts (approved names; implemented in `apps/story/`)

All times are +0700 on 21 Nov 2003. Every install time falls inside the attack window 02:10:00 to 03:10:00 (a test checks it).

**The chain.** The reverse shell opens at 02:41:58 (last request in `access.log`). Then `httpd.exe` spawns a shell (`cmd.exe`) at 02:42:01, which runs `C:\WINDOWS\Temp\upd_check.bat`, which downloads and starts `C:\WINDOWS\Temp\msupd32.exe`. The payload is a separate file with its own hash. It drops `wdog.exe` and `apache_helper.exe` and installs the persistence items. `access.log` never shows any of it.

| Item | Detail | Installed |
|---|---|---|
| `upd_check.bat` (stager) | `C:\WINDOWS\Temp\upd_check.bat`, script text | 02:42:40 |
| `msupd32.exe` (payload) | `C:\WINDOWS\Temp\msupd32.exe`, MZ | 02:43:05 |
| `wdog.exe` | `C:\WINDOWS\Temp\wdog.exe`, MZ, read-only, system, hidden | 02:43:31 |
| `apache_helper.exe` | `C:\WINDOWS\system32\apache_helper.exe`, MZ, read-only, system, hidden | 02:43:33 |
| Service `ApacheHelperSvc` | binary `apache_helper.exe`, auto start, event 7045 | 02:44:12 |
| Service `NetIfMonSvc` "Network Interface Monitor" | binary `wdog.exe`, auto start, event 7045 | 02:44:40 |
| Task `NetInterfaceCheck` | at startup, runs `wdog.exe`, as SYSTEM | 02:45:20 |
| Task `DiskCacheCleanup` | every 10 minutes, runs `apache_helper.exe`, as SYSTEM | 02:45:24 |
| Task `WinTimeSyncCheck` | at logon, runs `wdog.exe`, as SYSTEM | 02:45:28 |
| Run value `NetCheck` | `C:\WINDOWS\Temp\wdog.exe` | 02:46:02 |
| IFEO `taskmgr.exe` `Debugger` | `C:\WINDOWS\Temp\wdog.exe` | 02:46:09 |
| Boot Execute entry | `autocheck apache_helper` (added after `autocheck autochk *`) | 02:46:15 |
| Account `svc_sys` | events 624 (02:47:30) and 636 (02:47:34, added to Administrators) | 02:47:30 |
| `hosts` poisoned | antivirus update domains to `127.0.0.1` | 02:48:50 |
| Event 7036 | antivirus service stopped (02:50:05), firewall service stopped (02:50:09) | 02:50:05 |
| Firewall rules | TCP 1337 inbound and TCP 4444 outbound | 02:51:12 and 02:51:15 |
| Event 592 `vssadmin.exe` | shadow copy deletion, interrupted | 02:52:30 |

**Timeline slot accepted records** (ids in `apps/story/events.js`):

| Slot | Accepted |
|---|---|
| Initial Access | `ev-sec-528-attacker` at 02:29:31, after six 529 failures from `10.10.162.57` |
| Execution | `ev-sec-592-payload` (`msupd32.exe`, parent `upd_check.bat`) |
| Persistence | `ev-sys-7045-apachehelper` or `ev-sys-7045-netifmon` |
| Account Creation | `ev-sec-624-svcsys`, `ev-sec-636-svcsys`, `ev-sec-592-net-user` or `ev-sec-592-net-localgroup` |
| Defense Evasion | `ev-sys-7036-av-stopped`, `ev-sys-7036-fw-stopped` or `ev-sec-592-vssadmin` |
| Wiper / Shutdown | `ev-sys-6008-unexpected` (logged at the next start, 15:41:12; the description names the power pull at 14:52:07) |

Decoys, with the same event ids, live outside the window or come from unrelated sources: `ev-sec-528-staff-*`, `ev-sec-529-*`, `ev-sec-592-cmd` (the shell), `ev-sys-7045-av-update`, `ev-sys-7036-timesvc-*`, `ev-sec-624-helpdesk`, `ev-sys-6008-old`. Background noise (staff logons, a nightly backup job, service state changes) is generated from the seed.

## Salvage sets (`src/game/stage2/salvage.ts`, derived from the evidence image)

| Set | Members |
|---|---|
| Planted (never restored, set aside in sa-3) | `up-header`, `up-avatar`, `pic-0735`, `doc-structural`, and the four malware files |
| Trap documents (tagged Restore in 2.4, quarantined in Phase 3) | `doc-q4`, `doc-invoice-batch` (decision 16) |
| Overwritten photos (clean version staged in sa-4) | `pic-0733`, `pic-0784` |
| Kept as evidence, not restored | `del-ssn` |
| Required (sa-2, re-2, rc-1) | every active file modified 13 to 21 Nov and every deleted business file in that window, minus the planted files and `del-ssn` |

## Bark triggers (`src/game/stage2/barks.ts`)

A bark is chosen by (action, record, detail, outcome). `right` means the player's action is part of the answer; `wrong` means it is not. The line is found by the key `bark.<action>.<group>.<outcome>`; without a scripted entry the planner uses `bark.generic.<action>.<outcome>`, and rotates `bark.neutral.1..4` for repeated wrong actions.

| Action | Records (group) | Detail | Outcomes |
|---|---|---|---|
| pin | each accepted timeline record, in seven groups: initial-access, execution, persistence, account-creation, defense-protection, defense-shadow, shutdown | | right, wrong |
| tag | stager, payload, dropped (wdog, apache_helper), disguised-image, webshell, disguised-photo, disguised-document | right for Evidence or Quarantine, wrong for Restore | right, wrong |
| tag | trap documents | Restore: right, with an ordinary line (the trap). Quarantine: right, with one line per document | right |
| stage-clean | the overwritten photos | | right |
| discover | each task, service, registry item, the account, `hosts`, the two ports, the backup hash, the dropped database account | | right |
| sim | LAN cable unplugged | unplugged | right |
| sim | power on | | wrong |
| denied | `evidence-not-kept`, `protected-attrs` | | wrong |

Tone is data: the trap's Restore line is a `right` bark whose text reads as ordinary, so it does not warn the player (stage2 Req 5.4).
