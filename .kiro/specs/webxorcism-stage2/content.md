# Stage 2 content: objectives, predicates, hints, barks

Draft content for `webxorcism-stage2`. Text is English, in the responder's voice. Selector names are provisional and are fixed in increment 4 and 5. Record ids (`ev-...`, `doc-...`) are provisional until the story file exists (increment 4); file ids that already exist in `apps/forensics/data/evidence.js` are used as they are.

Conventions:

- **Hint tiers**: 1 direction (which tool), 2 method (what to look for), 3 answer (on request only).
- **Kind**: `single`, `set` (correct set, no wrong member) or `discovery` (a recorded discovery).
- **Bark outcome**: R = uneasy "right" bark, W = neutral "wrong" bark. The generic fallbacks are at the end.
- Barks never contain the words correct, wrong, incorrect or right. Hints never contain command syntax in tiers 1 and 2.
- Items marked `bark` fire barks after judgement actions. No item shows numeric progress (Req 5.8, decision 13). The tracker shows one checkbox per item.

## Objective table (as refined)

| Id | Banner title | Phase | Checkpoint reached |
|---|---|---|---|
| s2-isolate | Isolate the server | 1 | `s2-isolate` (inside the start checkpoint) |
| s2-safe-mode | Get the machine to boot | 1 | `s2-safe-mode` |
| s2-timeline | Rebuild what happened | 2.1 | `s2-timeline` |
| s2-origin | Find where the malware came from | 2.2 | `s2-origin` |
| s2-persistence | Find everything that brings it back | 2.3 | `s2-persistence` |
| s2-salvage | Save the last 9 days of work | 2.4 | `s2-salvage` |
| s2-eradicate | Remove it for good | 3 | `s2-eradicate` |
| s2-restore | Bring the data back | 3 | `s2-restore` |
| s2-recover | Lock the doors | 4 | `s2-recover` |
| s2-close | Close the incident | 5 | `s2-close` |

Changes from the draft table (see design open items 2 and 4): `s2-timeline` owns all six timeline slots; `s2-origin` is about the stager and the payload files; the repair steps move into `s2-restore`.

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
| Account Creation | `ev-sec-624-svcsys` or `ev-sec-636-svcsys` |
| Defense Evasion | `ev-sys-7036-av-stopped`, `ev-sys-7036-fw-stopped` or `ev-sec-592-vssadmin` |
| Wiper / Shutdown | `ev-sys-6008-unexpected` (logged at the next start, 15:41:12; the description names the power pull at 14:52:07) |

Decoys, with the same event ids, live outside the window or come from unrelated sources: `ev-sec-528-staff-*`, `ev-sec-529-*`, `ev-sec-592-cmd` (the shell), `ev-sec-592-net-*`, `ev-sys-7045-av-update`, `ev-sys-7036-timesvc-*`, `ev-sec-624-helpdesk`, `ev-sys-6008-old`. Background noise (staff logons, a nightly backup job, service state changes) is generated from the seed.

---

## s2-isolate (Phase 1, logic and unit tests only)

Narration: "The server is still on the network. Before I plug anything back in, that cable comes out."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| iso-1 | Cut the server off the network before it powers on | single | `lanAtPowerOn() === 'unplugged'` (sim action `power/on` records it) | none |

Hints: (1) "The physical connections behind the machine." (2) "Check the network cable before you touch power." (3) "Unplug the LAN cable, then plug in the power cord and power on."

Barks: LAN cable unplugged R: "Okay. No link, no way out for whatever is in there." Power cord plugged W: "The machine has power again."

## s2-safe-mode (Phase 1, logic and unit tests only)

Narration: "It hangs on a normal boot. I need it up without whatever starts with it."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| safe-1 | Get the machine to boot with minimal services | single | `bootMode() === 'safe' && bootPhase() === 'ready'` | iso-1 |

Hints: (1) "The boot menu, early in startup." (2) "A key pressed during the first seconds opens advanced boot options." (3) "Hold the power button 5 seconds after the hang, power on, press F8, choose Safe Mode."

---

## s2-timeline: Rebuild what happened (2.1, tool: Event Viewer)

Narration: "The Security log survived. Cutting the power must have stopped it before it could wipe its own tracks. Let me put the night in order."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| tl-1 | Pin the right event in every timeline slot | set, bark | for every slot, `pins[slot]` is in `expectedRecordIds[slot]`, and no slot holds a record outside it | none |

Slots and their accepted records (ids provisional; decoys are other records with the same Event ID, outside the attack window or from unrelated sources):

| Slot | Accepted | Decoy examples |
|---|---|---|
| Initial Access | `ev-sec-528-attacker` (successful logon after the 529 burst) | `ev-sec-528-admin-day` (a normal daytime logon), `ev-sec-529-*` (single failed logons) |
| Execution | `ev-sec-592-payload` (payload `.exe` started, parent the `.bat`) | `ev-sec-592-cmd`, `ev-sec-592-net` |
| Persistence | `ev-sys-7045-apachehelper` (ApacheHelperSvc installed, in window) | `ev-sys-7045-av-update` (older, legitimate) |
| Account Creation | `ev-sec-624-svcsys`, `ev-sec-636-svcsys` | `ev-sec-624-helpdesk` |
| Defense Evasion | `ev-sys-7036-av-stopped`, `ev-sys-7036-fw-stopped`, `ev-sec-592-vssadmin` | `ev-sys-7036-timesvc` |
| Wiper / Shutdown | `ev-sys-6008-unexpected` | `ev-sys-6008-old` (a shutdown weeks earlier) |

Hints:
1. "The Event Viewer has three logs and a timeline board on the right."
2. "Each slot is one stage of the attack. Look for events that fall inside the attack window and have no business happening at 2 in the morning. The order of the slots is the order of the night."
3. "Initial Access: the successful logon that follows the burst of failed ones. Execution: the process creation whose parent is the dropper script. Persistence: the service installed in the window. Account Creation: the new account and its group change. Defense Evasion: the security services stopped, or the shadow copy deletion. Wiper / Shutdown: the unexpected shutdown."

Barks (action `pin`; one pair per record, R when the record belongs in that slot, W otherwise):

| Record | R (uneasy) | W (neutral) |
|---|---|---|
| ev-sec-528-attacker | "Okay, this is weird. Someone logged in at 2 in the morning, just after a wall of failures. Strange..." | "This seems like a normal request." |
| ev-sec-592-payload | "Okay, this is weird. A web server process starting a program out of the temp folder. That is not a normal request. Strange..." | "Just another process starting. Nothing odd here." |
| ev-sys-7045-apachehelper | "Okay, this is weird. A new service with a name that tries very hard to look like Apache. Strange..." | "A service install. Routine, I think." |
| ev-sec-624-svcsys / 636 | "Okay, this is weird. Nobody on staff created this account. And it went straight into Administrators. Strange..." | "An account event. This seems like a normal request." |
| ev-sys-7036-av-stopped / fw-stopped | "Okay, this is weird. Both protections stopped within seconds of each other. That is not a normal request." | "A service changed state. Happens all the time." |
| ev-sec-592-vssadmin | "Okay, this is weird. Why would anyone delete the shadow copies on a file server? Strange..." | "Another process record. Nothing stands out." |
| ev-sys-6008-unexpected | "Okay, this is weird. This is the moment I pulled the plug. It was still running." | "An old shutdown entry. This seems like a normal request." |

---

## s2-origin: Find where the malware came from (2.2, tools: Event Viewer, Forensic Viewer, Notepad)

Narration: "The web server started a shell, and the shell ran a script. I need the script and what it pulled down."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| or-1 | Identify the script that dropped the malware | single, bark | `inspected['file-stager-bat:text']`, `tags['file-stager-bat'] === 'evidence'` and a custody record exists for it | none |
| or-2 | Confirm what the downloaded file really is | single, bark | `inspected['file-payload-exe:hex']`, `tags['file-payload-exe'] === 'evidence'` and a custody record exists for it | or-1 |

`inspected` is recorded by the Forensic Viewer when the player opens that content tab for that file (an `evidence/inspect` action). Opening the tab alone does not finish the item; the tag and custody record are also needed (Req 2.1).

Hints (or-1): (1) "The process chain in the Security log points at a file on disk. The Forensic Viewer can load that disk." (2) "Follow the parent of the first suspicious process back to a script. Read it in the Text tab, then decide what it is." (3) "The stager is the `.bat` that the web server's shell ran. Read it in the Text tab, then tag it Evidence."
Hints (or-2): (1) "The Forensic Viewer shows the raw bytes of a file." (2) "Compare what the name claims with what the first bytes say." (3) "The payload starts with `MZ` (4D 5A): it is a Windows executable. Open its Hex tab, then tag it Evidence."

Barks (action `tag`): stager Evidence R "Okay, this is weird. A script that does nothing but fetch and run something else. Strange..." / Restore W "This seems like a normal request."; payload Evidence R "Okay, this is weird. The bytes say program, the folder says nothing to see. Strange..." / Restore W "Fine. Put it with the rest."

---

## s2-persistence: Find everything that brings it back (2.3, tools: Terminal, Network & Firewall)

Narration: "Safe Mode keeps it asleep. It will not stay asleep after a normal boot. I need every way it comes back."

All items are discoveries. A discovery is recorded when a command's output lists the item, or when the Properties dialog of a firewall rule is opened. Nothing is deleted in this objective.

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| pe-1 | Confirm no rogue process survived the boot | discovery | `discoveries['scan:processes']` | none |
| pe-2 | Find the scheduled tasks that restart the malware | set, bark | a discovery exists for each of `task:NetInterfaceCheck`, `task:DiskCacheCleanup` and `task:WinTimeSyncCheck`. Discoveries are recorded only for listed items, so a legitimate task never counts | none |
| pe-3 | Find the fake services | set, bark | discoveries `service:ApacheHelperSvc` and `service:NetIfMonSvc` | none |
| pe-4 | Find the registry autostarts and hijacks | set, bark | discoveries `reg:run-netcheck`, `reg:ifeo-taskmgr` and `reg:bootexecute-apache-helper` | none |
| pe-5 | Find the account the attacker created | discovery | `discoveries['account:svc_sys']` | none |
| pe-6 | Find what the poisoned hosts file blocks | discovery | `discoveries['hosts:poisoned']` | none |
| pe-7 | Find the backdoor ports | set, bark | discoveries `port:1337` and `port:4444` | none |

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| pe-1 | "The Terminal can list what is running." | "A list that also shows which service each process hosts. Anything unknown?" | "List processes with their services. In Safe Mode nothing malicious is running." |
| pe-2 | "Things that run on a timer, at startup or at logon." | "Look at the details of every scheduled task: the program it starts and when. Three of them do not belong." | "Query scheduled tasks in verbose mode. `NetInterfaceCheck` (startup) and `WinTimeSyncCheck` (at logon) start `C:\WINDOWS\Temp\wdog.exe`. `DiskCacheCleanup` (every 10 minutes) starts `apache_helper.exe`." |
| pe-3 | "Services that start with the machine." | "Check the configuration of services with a harmless-sounding name. Look at the program path." | "Query the configuration of `ApacheHelperSvc` (`apache_helper.exe`) and of `NetIfMonSvc`, \"Network Interface Monitor\" (`wdog.exe`)." |
| pe-4 | "The registry holds three places that run code early or replace a tool." | "Startup values, a debugger set on a system program, and a program that runs before the logon screen." | "Query the Run key (`NetCheck`), the Image File Execution Options key for `taskmgr.exe` (a Debugger value), and the Boot Execute value (`autocheck apache_helper`)." |
| pe-5 | "Administrator rights are a list of names." | "A name you do not recognise in the Administrators group." | "List the members of the Administrators group. `svc_sys` is not staff." |
| pe-6 | "Name lookups can be rewritten by a file." | "Read the hosts file. Look for update servers pointing at the machine itself." | "The hosts file sends the antivirus update domains to `127.0.0.1`." |
| pe-7 | "The firewall and the open ports." | "A port in the firewall exceptions that no service of ours uses, and listening ports you cannot name." | "Ports 1337 and 4444 are open. Open the rule properties, or list the connections." |

Barks (action `discover`): R when the command's output surfaced a real item, W for an output with nothing hidden.

| Discovery | R | W |
|---|---|---|
| task:NetInterfaceCheck | "Okay, this is weird. A network check that launches a program out of the temp folder. Strange..." | |
| task:DiskCacheCleanup | "Okay, this is weird. A cache cleanup every ten minutes, and it runs the web server's helper. Strange..." | |
| task:WinTimeSyncCheck | "Okay, this is weird. A time sync that starts the same program as the network check. Strange..." | |
| service:ApacheHelperSvc | "Okay, this is weird. A helper service the web server never needed. Strange..." | |
| service:NetIfMonSvc | "Okay, this is weird. A monitor for a network card that nobody asked for. Strange..." | |
| reg:run-netcheck | "Okay, this is weird. Another way for that same program to start at logon. Strange..." | |
| reg:ifeo-taskmgr | "Okay, this is weird. Something is standing between me and Task Manager. Strange..." | |
| reg:bootexecute-apache-helper | "Okay, this is weird. Something runs before the system even finishes booting. Strange..." | |
| account:svc_sys | "Okay, this is weird. No one on the team uses this name. That is not a normal request." | |
| hosts:poisoned | "Okay, this is weird. The antivirus can't update because its own address points back at us. Strange..." | |
| port:1337 / port:4444 | "Okay, this is weird. Two doors nobody opened on purpose. Strange..." | |
| (any command with no hidden item) | | "This seems like a normal request." |

---

## s2-salvage: Save the last 9 days of work (2.4, tool: Forensic Viewer)

Narration: "Nothing gets deleted until the last nine days of work are out and the evidence is logged. Repairing the disk could overwrite what I'm trying to save."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| sa-1 | Load the server disk into the viewer | single | `sourcesAdded` contains the C: disk | none |
| sa-2 | Mark every file the business needs back | set, bark | every file in `story.salvage.required` has tag `restore`, and no file in `story.salvage.forbiddenRestore` has it | sa-1 |
| sa-3 | Set aside every file the attacker planted | set, bark | every file in `story.evidence.required` is tagged `evidence` or `quarantine`, a custody record exists for each, and no legitimate file is tagged `quarantine` | sa-1 |
| sa-4 | Recover the clean versions of the overwritten photos | set, bark | every file in `story.salvage.photosOverwritten` is in `stagedClean` | sa-1 |

`story.salvage.required` is the legitimate files modified 13 to 21 Nov and the attacker-deleted business files. It includes both macro documents, `doc-q4` (`Q4_Financial_Report.doc`) and `doc-invoice-batch` (`Invoice Batch Approval.doc`), as deliberate traps: they look legitimate and are caught in `s2-eradicate` (decision 16). `forbiddenRestore` holds the planted files: `header_bg.png`, `avatar.jpg.php`, `IMG_0735.JPG`, `Structural Safety Audit.doc`, and the four malware files (`upd_check.bat`, `msupd32.exe`, `wdog.exe`, `apache_helper.exe`). `story.evidence.required` holds the same set. `photosOverwritten` holds `IMG_0733.JPG` and `IMG_0784.JPG`.

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| sa-1 | "The toolkit disc has a viewer. The tree starts empty." | "Add a data source." | "Add Data Source, choose Local Disk (C:) [Read-Only]." |
| sa-2 | "The viewer can filter by date and show deleted files." | "Files touched in the last nine days belong to the business. The attacker deleted some of them too." | "Use the date range 13 to 21 Nov and the Deleted Files view. Tag documents, photos and recordings you need as Restore. Keep the planted files out." |
| sa-3 | "Not everything on the disk is what it claims." | "A name or date can lie. Check the first bytes, double extensions, and file sizes that do not fit." | "Planted: `header_bg.png`, `avatar.jpg.php`, `IMG_0735.JPG`, `Structural Safety Audit.doc`, and the four malware files under `WINDOWS`: `upd_check.bat`, `msupd32.exe`, `wdog.exe`, `apache_helper.exe`. Tag them Evidence or Quarantine, one at a time." |
| sa-4 | "Some photos show something that should not be there." | "Look at the Previous Versions tab of a photo that looks damaged." | "`IMG_0733.JPG` and `IMG_0784.JPG`: open Previous Versions and stage the clean version." |

Barks (action `tag` and `stage-clean`):

| Record and action | R | W |
|---|---|---|
| header_bg.png, tag Quarantine/Evidence | "Okay, this is weird. A picture that is really a program. Strange..." | Restore: "This seems like a normal request." |
| avatar.jpg.php, tag Quarantine/Evidence | "Okay, this is weird. Two extensions, one of them a script. That is not a normal request." | Restore: "An upload. Looks routine." |
| IMG_0735.JPG | "Okay, this is weird. The header says program, the name says photo. Strange..." | Restore: "A site photo. This seems like a normal request." |
| Structural Safety Audit.doc | "Okay, this is weird. A document with a program's header and an old date. Strange..." | Restore: "A report. Nothing stands out." |
| IMG_0733 / IMG_0784, stage clean | "Okay, this is weird. The version from before is fine. The current one is not. Strange..." | |
| Staff_Contacts.xlsx, Meeting_Notes_Nov.txt and other legitimate files, tag Restore | | (none: use the generic line) |
| Legitimate file, tag Quarantine | | "This seems like a normal request." |
| doc-q4 / doc-invoice-batch, tag Restore | "Okay, this is a normal document. I think." (neutral on purpose, see the trap) | |

The trap record is scripted as a normal record: tagging it Restore is the expected tag, so the engine looks up its `right` bark, and the story file gives that bark neutral text so it does not read as a warning. Bark tone is data, not engine behaviour.

---

## s2-eradicate: Remove it for good (Phase 3, tools: Terminal, Forensic Viewer, Network & Firewall)

Narration: "Everything I need is safe. Now it all goes. One survivor rebuilds the rest, so I miss nothing."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| er-1 | Keep a defanged copy of the dropper and the payload for the record | set | the Triage folder holds a `.malsample` copy of `upd_check.bat` and of `msupd32.exe` (`watch`, sim `samples`) | none |
| er-2 | Remove the dropper and the payload | set | `upd_check.bat` and `msupd32.exe` no longer exist (`watch`, sim `binaries`) | er-1 |
| er-3 | Remove the programs the malware installed | set | `wdog.exe` and `apache_helper.exe` no longer exist (`watch`, sim `binaries`). Both are read-only, system and hidden until the player clears those flags | er-2 |
| er-4 | Remove the scheduled tasks | set | `NetInterfaceCheck`, `DiskCacheCleanup` and `WinTimeSyncCheck` are absent from the sim | none |
| er-5 | Remove the fake services | set | `ApacheHelperSvc` and `NetIfMonSvc` are absent | none |
| er-6 | Remove the registry autostarts and hijacks | set | the Run value `NetCheck`, the IFEO `Debugger` of `taskmgr.exe` and the Boot Execute entry `autocheck apache_helper` are absent | none |
| er-7 | Remove the account the attacker created | single | `svc_sys` absent from accounts | none |
| er-8 | Clean the hosts file | single | no entry for an antivirus update domain points to `127.0.0.1` | none |
| er-9 | Shut the backdoor | single | `firewall.on` and `isTrafficAllowed` false for ports 1337 and 4444 (Core "Stage 2" network goal) | none |
| er-10 | Take the poisoned documents out of the clean set | set | `doc-q4` and `doc-invoice-batch` are both tagged `quarantine`, each has a custody record, and each clean version is in `stagedClean` | none |

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| er-1 | "Copy before you delete. A Triage folder is waiting." | "Two files started the chain. Copy them there and rename the copies so they cannot run." | "Copy `upd_check.bat` and `msupd32.exe` from `C:\WINDOWS\Temp` into the Triage folder and rename the copies to `.malsample`." |
| er-2 | "Only after the copies exist." | "The files that started it all. They sit where the Security log said they ran." | "Delete the live `upd_check.bat` and `msupd32.exe` from `C:\WINDOWS\Temp`." |
| er-3 | "The programs the payload dropped. They protect themselves." | "Read-only, system and hidden flags stand in the way. Clear them first." | "Clear the read-only, system and hidden flags on `wdog.exe` and `apache_helper.exe`, then delete them." |
| er-4 | "The Terminal can remove scheduled tasks." | "Use the list you built in the audit. There are three." | "Delete `NetInterfaceCheck`, `DiskCacheCleanup` and `WinTimeSyncCheck`, without the confirmation prompt." |
| er-5 | "The same list, the other kind of entry." | "Services are removed by name." | "Delete `ApacheHelperSvc` and `NetIfMonSvc`." |
| er-6 | "The registry values from the audit." | "Delete the values. For IFEO, the Debugger value goes." | "Delete the Run value `NetCheck`, the Debugger value under `taskmgr.exe`, and the `autocheck apache_helper` Boot Execute entry." |
| er-7 | "A user account you do not recognise." | "Accounts are removed with the net command." | "Delete `svc_sys`." |
| er-8 | "A text file that rewrites names." | "Open it in Notepad. Remove what the attacker added, keep the standard lines." | "Remove the lines that send the antivirus update domains to `127.0.0.1`." |
| er-9 | "The firewall panel." | "Switch it on, then deal with the two exceptions." | "Turn the firewall on and delete or uncheck the 1337 and 4444 rules." |
| er-10 | "Some of the documents you set aside have changed since the snapshot." | "Compare each Restore document with its Previous Version. Look at what was added, and when." | "Two documents modified after 02:10 carry a macro: `Q4_Financial_Report.doc` and `Invoice Batch Approval.doc`. Tag both Quarantine and stage the clean version of each." |

Barks: er-10 tag Quarantine R, `doc-q4`: "Okay, this is weird. The snapshot is clean. This one has extra code in it. Strange..."; `doc-invoice-batch`: "Okay, this is weird. Another one. Same trick, different folder. Strange..." Deleting the dropper or the payload before its sample exists is denied with the Terminal text `Access is denied.` and the bark W "Not yet. I want a copy first." Deleting `wdog.exe` or `apache_helper.exe` while the read-only or system flag is set is denied with `Access is denied.` and the bark W "It won't let go. Something is protecting it."

---

## s2-restore: Bring the data back (Phase 3, tools: Terminal, Explorer, Forensic Viewer)

Narration: "Now the disk. I'll repair what the wiper broke, verify the backup, and put back only what I can trust."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| re-1 | Check the backup is genuine | single | `discoveries['hash:web_clean_12nov']` with a matching hash | none |
| re-2 | Export the verified files to the backup drive | single | `E:/Recovered/` holds every staged and restored file and `manifest.txt` exists (`watch`) | none |
| re-3 | Reclaim the locked web directories | single | the web directories are no longer locked in the sim | none |
| re-4 | Repair the damage the wiper left | set | the sim damage list is empty for system files, disk and boot sector | re-3 |
| re-5 | Clear out the infected web and data directories | single | `/var/www/html` and the data directories contain none of the infected files (`watch`) | re-2, re-4 |
| re-6 | Bring back the clean backup | single | the clean backup extracted and its files present (`watch`) | re-5, re-1 |
| re-7 | Remove the vulnerable plugin before going online | single | `jsmol2wp` absent (`watch`) | re-6 |

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| re-1 | "The backup has a log with its fingerprint." | "Compute the same fingerprint and compare." | "Hash `web_clean_12nov.zip` (MD5 or SHA-1) and compare with the backup log." |
| re-2 | "The external drive and the viewer's export." | "Connect the drive first. The viewer exports what you staged." | "Connect the backup HDD, then Export Restore Bin to `E:\Recovered\`. The manifest is written for you." |
| re-3 | "Some folders refuse you." | "Ownership and access rights." | "Take ownership, then reset the rights on the locked web directories." |
| re-4 | "Three checks cover files, disk and boot." | "File integrity, disk errors, boot record." | "Run the system file check, the disk check with fix and the boot repair." |
| re-5 | "Only after the evidence is out and the disk is healthy." | "A recursive, quiet delete." | "Remove the infected web and data directories." |
| re-6 | "The backup is nine days old." | "Extract it into place." | "Extract `web_clean_12nov.zip` to the web root." |
| re-7 | "The backup carries Stage 1's hole." | "The plugin from the first night." | "Delete `jsmol2wp` from the plugins folder." |

Barks (discovery and deny): hash match R "Okay, this is weird. It matches. After the week we had, I did not expect that. Strange..."; wrong hash command output W "This seems like a normal request."

---

## s2-recover: Lock the doors (Phase 4, tools: Terminal, Explorer, Notepad)

Narration: "The data is back. The attacker still knows every password, so none of them stay."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| rc-1 | Put the recovered files back in place | single | the required paths exist with the recovered hashes (`watch`) | none |
| rc-2 | Restore the clean database | single | `db_clean.sql` imported: no rogue WordPress admin in `wp_users`, the edited post restored | rc-1 |
| rc-3 | Remove the rogue database account | single | `backup@%` absent from `db.accounts` | none |
| rc-4 | Replace every password the attacker could know | set | database root, database site user and the WordPress admin passwords differ from the originals | none |
| rc-5 | Replace the site's secret keys | single | all eight keys in `wp-config.php` differ from the originals, and the file has the new database password | rc-4 |
| rc-6 | Check nothing is talking to the outside | discovery | `discoveries['audit:netstat-clean']` (netstat run while no unauthorized connection exists and only expected ports listen) | rc-3 |

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| rc-1 | "Explorer moves files between drives." | "Copy from the recovery folder into the original locations." | "Copy from `E:\Recovered\` back to where each file came from." |
| rc-2 | "The database client in the Terminal." | "The dump lives with the backup. The import also removes the attacker's changes." | "Import `db_clean.sql`." |
| rc-3 | "Stage 1 found an account that only root could create." | "Drop it, then confirm the account list." | "Drop `backup@%`." |
| rc-4 | "Every password that was readable in `wp-config.php`." | "Database accounts and the WordPress admin." | "Set new passwords for root, the site user and the admin." |
| rc-5 | "The config file has a block of random-looking keys." | "Replace all eight values and the password line." | "Edit `wp-config.php` in Notepad: eight new keys and the new database password." |
| rc-6 | "The last check before the cable goes back." | "List connections and listening ports with process ids." | "Run the connection listing. Only the web server and database should listen. Nothing outbound." |

Barks: `backup@%` dropped R "Okay, this is weird. The one account only root could make. Gone. Strange how quiet it feels..." wrong account dropped W "This seems like a normal request." (and the sim refuses to drop root).

---

## s2-close: Close the incident (Phase 5, tools: Incident Report, Internet Explorer)

Narration: "It's quiet. Now I write down what happened, so it doesn't happen again."

| Item | Goal | Kind | Done when | Dependency |
|---|---|---|---|---|
| cl-1 | Write the incident report | single | `report.who`, `what`, `where`, `why` and `how` each have text, and at least one lesson learned, and the report is submitted | none |
| cl-2 | Confirm the site is clean | single | `siteHealth()` returns no 404 page and no injected page (sim web server), and the Browser has requested the home page after the recovery (`discoveries['web:verified']`) | rc-2, re-7 |

Hints:

| Item | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| cl-1 | "The report app on the desktop." | "Who, what, where, why and how. Add what would stop another silent backup failure." | "Fill all five fields, add a lesson such as an automated alert for failed backups, and submit." |
| cl-2 | "Look at the site the way a visitor does." | "Open the pages that failed on the first day." | "Browse the home page and the pages that had 404s. None may fail and none may show the old content." |

Barks: none scripted beyond the generic lines; this objective ends the stage, so the last line is the narration of the closing beat: "The machine is quiet. Finally."

---

## Generic fallbacks

| Action type | Right (uneasy) | Wrong (neutral) |
|---|---|---|
| pin | "Okay, this is weird. This is not a normal request. Strange..." | "This seems like a normal request." |
| tag | "Okay, this is weird. This is not a normal request. Strange..." | "This seems like a normal request." |
| flag | "Okay, this is weird. This is not a normal request. Strange..." | "This seems like a normal request." |
| discover | "Okay, this is weird. That does not belong here. Strange..." | "Nothing unusual in that output." |
| stage-clean | "Okay, this is weird. The earlier version is fine. Strange..." | "A normal copy. Nothing odd." |
| deny | | "Not yet." |

Neutral variants for repeated wrong actions (the planner rotates through them, never repeating the last line): "This seems like a normal request." / "Looks routine." / "Nothing stands out." / "I'd have expected that."
