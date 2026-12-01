# WEBXORCISM: Game Plot & Walkthrough

Working document for the gameplay layer. The core spec
(`.kiro/specs/webxorcism-core/design.md`) defers narrative, puzzles and
backdrop story triggers to a later spec; this file holds that design while it is
being worked out.

## Premise

The SeraOS workstation is a compromised WordPress web server. The intrusion
follows the TryHackMe **SMOL** chain (LFI in the `jsmol2wp` plugin, credential
theft, a planted backdoor in `hello.php`, reverse shell, root). The malware left
behind is a self-aware presence, a ghost/soul inhabiting the machine. The player
is the responder who investigates the breach, contains it, and is then
confronted by the haunting.

### Conventions

- **The OS is a fictional hybrid (SeraOS).** This is deliberate worldbuilding,
  not an inconsistency to fix. The terminal and its commands are Linux-style
  (`bash`, `apache2`, `systemctl`, `cron`, `mysql`, `grep`, `find`). The
  windowed apps and persistence surfaces are SeraOS-style (Event Viewer, Task
  Manager, registry Run/IFEO keys, services, scheduled tasks, history files).
  The single server hosts both the WordPress web server and the company file
  server. Treat Linux and SeraOS artifacts as co-existing by design.
- **Era accuracy is not a constraint.** SeraOS is fictional, so tools and
  features may be used even if they did not exist in the depicted era (e.g.
  Sysmon, Autoruns, Event ID 7045). Anachronism is an accepted exception; pick
  tools for function and atmosphere, not historical fidelity.
- **Tool rule:** the Log Viewer reads `access.log`. The terminal does everything
  else, including `mysql`. Task Manager only shows and (tries to) control
  processes.
- **Timeline anchor:** all logs and database rows use one timezone (`+0700`).
  The attack window is 21 Nov, 02:10 to 03:10. The player works at about 14:00.
- **Malware in logs:** the malware never appears in `access.log`. Its only link
  to the web attack is the final `cmd=` request (the reverse shell) and the
  quiet gap in web traffic that follows.
- **Shared fixtures:** `access.log`, `syslog`, `auth.log`, the database rows and
  the file timestamps should all be generated from one story file so they cannot
  drift apart.

---

## Stage 1: Incident Investigation & System Hijack

### Phase A: Discovery & Containment

1. **Briefing:** Receive a report that the website is down and displaying 404
   errors.
2. **Browser:** Inspect the web server computer directly and open the main
   website; some pages return 404, while others trigger horror jumpscares (the
   content has been modified).
3. **Network Panel:** Isolate the server (disconnect internet access while
   keeping the web server service running for local access).

### Phase B: Advanced Log Analysis (`access.log`)

4. **Log Viewer:** Filter by 404 errors and the busiest IP; encounter noise from
   a mass WPScan enumeration alongside false-positive crawler bots and failing
   vulnerability scanners (403/404). Isolate the true attacker IP by filtering
   for status 200 anomalies and unusual response byte sizes.
5. **Log Viewer:** Filter the attacker's IP with `php://filter`; detect a SMOL
   method attack using a filter chain
   (`php://filter/convert.base64-encode/resource=../../../../wp-config.php`) on
   the `jsmol2wp` plugin returning status 200 (~3.4 KB) in Base64. Realizing the
   attacker extracted Base64-encoded data, inspect the logs further to check
   whether other sensitive files (such as `/etc/passwd` or server configs) were
   leaked.
6. **Log Viewer:** Trace the subsequent activity of the same IP; attempts to
   access `/phpmyadmin/` and `/adminer.php` fail (404), but the attacker abuses
   the same plugin flaw to read/pivot through `hello.php` and sends a series of
   `cmd=` requests.
7. **Log Viewer:** Flag the `cmd=` requests from the attacker's IP as
   suspicious: commands are being run on the server through the plugin flaw.
   Notice that web activity from that IP stops after the last one.
8. **Log Viewer:** Search for subsequent web traffic; discover a
   `POST /wp-login.php` login (status 302) from a rogue admin account without any
   prior `user-new.php` access, followed by save actions on `post.php` and
   `options.php` that altered visitor-facing page content.

### Phase C: Containing the Web Side & Timestomping Check

9. **Terminal:** Read the plugin's source code (`cat jsmol.php`); observe that
   `file_get_contents($query)` directly processes user input without
   sanitization, confirming the LFI vulnerability.
10. **Terminal:** Disable or remove the `jsmol2wp` plugin (`mv` or `rm -r`).
11. **Terminal:** Inspect `hello.php` (`ls -la` and `cat`); notice the attacker
    used Timestomping (`touch -r` matching its timestamp to original 2021
    WordPress core files), but uncover the anomaly via file size and an
    obfuscated base64 blob executing `cmd` (the backdoor).
12. **Terminal:** Delete the `hello.php` backdoor.
13. **Terminal & Browser:** Disable website features that rely on the `jsmol2wp`
    plugin so pages utilizing those features no longer throw errors.

### Phase D: Inspecting the Database (Look Only, No Fix)

14. **Terminal (MySQL):** Log into the database using credentials from
    `wp-config.php` (`mysql -u ... -p`), run `SHOW TABLES;` and
    `SELECT * FROM wp_users;`, and discover a rogue admin account registered
    during the attack window with no matching `user-new.php` log entry.
15. **Terminal (MySQL):** Inspect `SELECT ... FROM wp_posts` and `wp_options`,
    and find the injected horror content (jumpscare) with a `post_modified`
    timestamp matching the `post.php` request in the logs.
16. **Terminal (MySQL):** Check privileged accounts via
    `sudo mysql -e "SELECT user,host FROM mysql.user;"`, and uncover a `backup@%`
    account with `GRANT ALL` privileges that could only be created by root,
    proving the attacker gained root access to the server.

### Phase E: Hunting Obfuscated & Timestomped Webshells

17. **Terminal:** Search for injected files across the web directory; the first
    injected file (an unauthorized `.php` file in `uploads/`) is caught via
    modification time (`find -mtime`), while the second evades date filtering due
    to timestomping. Uncover it via file size anomalies, hidden/double extensions
    (such as `.cache.php` or a fake image `avatar.jpg.php` bypassing magic
    bytes), and scanning for dangerous function signatures via
    `grep -rnE "eval\(|base64_decode\(|system\(|passthru\(" /var/www/html`.
18. **Terminal:** Delete all discovered injected files (webshells).

### Phase F: The Haunting & System Hijack

19. **Terminal:** Stop the web server service (`sudo systemctl stop apache2`) in
    preparation to delete the corrupted web content folder (a brief moment of
    calm). Restoring the site from the backup waits for the external drive in a
    later stage.
20. **Terminal:** Attempt to delete the corrupted web content folder
    (`rm -rf /var/www/html`), but fail with a mysterious error
    (`Operation not permitted` / in use by another process) even though the web
    server has been stopped.
21. **Task Manager / Resource Monitor:** Open Task Manager to inspect which
    process is still locking the web folder; spot the `apache2` / `apache-helper`
    process (owned by root) still running, and attempt to click End Task, which
    fails (Access Denied / unresponsive).
22. **Terminal (pkill):** Having failed via the GUI, switch back to the Terminal
    and execute a forced kill command (`sudo pkill -9 apache`) to terminate the
    process.
23. **Terminal (First Horror Moment):** Instead of terminating, the `pkill`
    command triggers a chilling reply from the malware directly in the Terminal
    (e.g., "you cannot close the door" / "there are more of me"), sparking panic.
24. **Task Manager / Resource Monitor (Creepypasta Climax Erupts):** Quickly
    reopen Task Manager / Resource Monitor to check system status; visual chaos
    immediately erupts: the virus process multiplies exponentially (Fork Bomb),
    CPU/RAM graphs spike unnaturally to 100%, the screen becomes heavily
    distorted (creepypasta glitch effect), and dozens of error pop-ups flood the
    display.
25. **Desktop / OS (Lockout & Wiper):** Attempt to find an exit, only to discover
    the Start Menu and Shutdown button have vanished, hijacked by the malware;
    the malware executes a Wiper that destroys system files until the entire OS
    is corrupted and mouse/keyboard inputs are completely paralyzed.
26. **Physical Action:** With no controllable options left on screen, look under
    the desk and unplug the PC power cable directly from the wall outlet
    (**Stage 1 Complete**).

---

## Open items carried into Stage 2

- Delete the rogue WordPress admin and restore the edited post (via the SQL
  backup).
- Drop the rogue `backup@%` account by hand, since the SQL backup will not remove
  it (it lives in MySQL's system schema).
- Change the database password and update `wp-config.php`.
- Mount the external backup drive and restore the files and database from the
  dated backup (one backup set covers both files and the SQL dump).

---

## Stage 2: Safe Mode Containment, Deep SeraOS DFIR & 9-Day Recovery

**Premise:** At the end of Stage 1, the office's primary server (**SeraOS**, hosting both the WordPress web server and the company file server) was
hard-powered off by unplugging the power cord while a Wiper was actively
destroying the system. The last clean external HDD backup is **9 days old (12
Nov 2003)** because the scheduled backup after 12 Nov failed silently. The breach
occurred on **21 Nov 2003, 02:10**. The player recovers the server following the **CISA Incident
& Vulnerability Response Playbooks**: isolate the host, preserve evidence,
investigate, salvage the last 9 days of data read-only, eradicate every trace,
then bring the server back online clean.

**Why Safe Mode works:** in Safe Mode the malware's autostarts (service,
scheduled task, Run key) never start, so the virus stays dormant. The player
therefore does not chase a live process; they read the traces already written to
disk. Three static sources survive the forced shutdown because they live on disk,
not in memory:

1. **Event Viewer** (the `.evt` logs): the timeline of what the virus did.
2. **Persistence & scope audit** (registry, services, scheduled tasks, `hosts`,
   accounts): where the virus hides and what revives it.
3. **Forensic viewer + Volume Shadow Copy** (files on disk and their shadow
   copies): which files were touched.

---

### Phase 1: Initial Containment & Boot Loop Horror *(CISA Step 7, Host Isolation)*

*Isolate the server from the network and enter Safe Mode so the malware cannot execute.*

- Confirm the LAN cable is unplugged (host isolation), plug the power cord back in, and power on.
- A brief `Press F8 for Advanced Boot Options` prompt flashes and passes, sending the machine into a normal boot.
- The SeraOS startup logo loads heavily distorted, an eerie beep sounds, then it hangs on a black screen (boot failure).
- Hold the physical Power button for 5 seconds until the server shuts down completely.
- Power on again, tap `F8`, select **Safe Mode (Offline / Minimal Services)**. The desktop loads stably in silence, glitches gone.

---

### Phase 2: Collect, Preserve & Investigate *(CISA Steps 3 & 4; delete nothing yet)*

*Preserve evidence, build the incident timeline, map every persistence mechanism, and salvage the last 9 days of data read-only before deleting anything.*

#### 2.1 Event Viewer: build the attack timeline

**The Security log survived.** The virus was mid-rampage (Wiper active, wiping traces) when the player yanked the power cord at the end of Stage 1. That hard cut-off killed it before it could clear the Security log, so the evidence is intact. The player's panicked act accidentally preserved the proof.

Open **Event Viewer** alongside an interactive **Incident Timeline** board; fill 6 slots (Initial Access, Persistence, Account Creation, Defense Evasion, Wiper/Shutdown) by cross-correlating Security, System and Application logs.

- **Security log (intact):** `529` (failed brute force), `528` (successful logon), `624` & `636` (rogue `svc_sys` created, escalated to Administrators), `592` (process creation, living-off-the-land `cmd.exe`/`net.exe`/`vssadmin.exe`).
- **System & Application logs:** `7045` (malicious service `ApacheHelperSvc` installed during the attack window (21 Nov, 02:10 to 03:10)), `7036` (AV and firewall services forcibly stopped), `6008` (unexpected shutdown, the Stage 1 power pull that cut the virus off).
- **Defense evasion still shows:** `7036` (security services killed), the poisoned `hosts` file blocking AV updates, and the `vssadmin` attempt to delete Shadow Copies. That wipe was also interrupted by the power pull, so one shadow copy survives (used to recover the photos at 2.4).
- **Outcome:** lock in the breach start (21 Nov, 02:10) as the safe cutoff for Volume Shadow Copies.

#### 2.2 Trace the virus origin (process-creation chain)

- Follow the `592` process-creation chain: the web server (`httpd.exe`) spawns a shell that runs a small **`.bat` stager**, which downloads the real payload **`.exe`** (`httpd.exe` -> `.bat` -> `.exe`).
- The `.bat` is the lightweight dropper (readable). The `.exe` is the actual self-aware malware body (opaque; confirmed later in the forensic viewer's **Hex** tab by its `MZ` magic bytes).
- The download happened inside the reverse shell, so it is not in `access.log`; the web log only shows the request that opened the shell.

#### 2.3 Read-only persistence & scope audit

Map every hiding spot and trigger with terminal commands, delete nothing:

- `tasklist /svc`: confirm no rogue process survived SafeBoot.
- **Scheduled tasks (2 to 3):** `schtasks /query /v` uncovers the tasks that revive the malware (e.g. `NetInterfaceCheck`, On Startup, pointing to `C:\WINDOWS\Temp\wdog.exe`).
- **Fake services (2):** `sc qc ...` reveals services such as `ApacheHelperSvc` pointing to `C:\WINDOWS\system32\apache_helper.exe`.
- **Registry sabotage:** `reg query` on the `Run` key, **IFEO** (hijacking `taskmgr.exe`), and **Boot Execute**.
- **Accounts & network:** `net localgroup administrators` (`svc_sys`), the poisoned `hosts` file (AV update domains redirected to `127.0.0.1`), backdoor ports `1337`/`4444` opened in Firewall.

#### 2.4 Salvage the last 9 days of data (Autopsy-style viewer + Volume Shadow Copy)

Done before any destructive step, because repair (`chkdsk`/`sfc`) and wipe can overwrite deleted-file data and destroy shadow copies.

- Insert the **DFIR Toolkit CD-R** (physically read-only media, period-accurate for 2003) and launch its portable Autopsy-style forensic viewer: three panes under a green `READ-ONLY MODE: active content blocked` banner. The top toolbar has **Add Data Source**, **Date Range**, **Search**, **Export Restore Bin** and **Generate Report**.
- **Add the disk:** the Tree Viewer starts empty. Click **Add Data Source** and choose **Local Disk (C:) [Read-Only]** in the dialog to load the server disk image under **Data Sources**.
- **Navigate** the tree: **Data Sources** (the disk image and its folders: `My Documents`, `My Pictures`, `My Music`, `uploads`, `WINDOWS\Temp`, `WINDOWS\system32`), **Views** (**File Types > By Extension** with counts for Images, Videos, Audio, Archives, Databases, Documents and Executable, plus **Deleted Files**), **Tags** (`Restore`, `Quarantine`, `Evidence`) and **Case** (**Chain of Custody**).
- Filter files modified **13 to 21 Nov 2003** (Date Range preset) across user directories and `uploads/`, and check **Deleted Files** for documents the attacker deleted. The result table shows `Name`, `Location`, `Modified Time (+0700)`, `Created Time`, `Size` and `Status` (Active / Deleted), plus a `Tag` badge.
- Inspect each file in the content tabs **Hex** (`MZ` / `4D 5A` magic-byte mismatches), **Text** (raw script, e.g. injected PHP), **Application** (safe image/document preview, audio playback), **File Metadata** (timestamps, hash, MIME/extension, EXIF) and **Annotations** (its Tag and custody notes), then tag it **Restore**, **Quarantine**, or **Evidence**. Timestomped files evade the date filter, so catch them by size anomalies, double extensions, and magic bytes.
- **VSS extraction:** overwritten work photos trigger Application-tab jumpscares; switch to the **Previous Versions** tab (snapshot source: Volume Shadow Copy, pre-breach, before 21 Nov 02:10) to pull clean versions with **Stage Clean Version for Restore**.
- **Chain of custody:** every Evidence/Quarantine tag is logged (who, when, action, file, with an optional note) before eradication. **Generate Report** exports the Chain of Custody summary for the Evidence and Quarantine items.

---

### Phase 3: Eradicate & Remediate *(CISA Step 8 + Vulnerability Playbook)*

*With evidence and data already preserved, it is now safe to delete. Eliminate all persistence and binaries, repair the OS, restore the clean backup, and patch the exploited vulnerability.*

- **Preserve the virus sample first:** copy the `.exe` and `.bat` into a Triage folder, defang them (rename to `.malsample`), then permanently delete the live originals.
- **Shadow Copy check & CISA loop:** in the Forensic Viewer, two documents tagged Restore, `Q4_Financial_Report.doc` and `Invoice Batch Approval.doc`, have a modified time after 21 Nov, 02:10. Comparing each with its Volume Shadow Copy in the **Previous Versions** tab shows the attacker added a hidden macro payload to both. Move both to Quarantine, restore the clean pre-02:10 version of each, and update the incident scope before proceeding.
- **Backup integrity & export:** connect the External Backup HDD (`E:\`), export verified clean files to `E:\Recovered\` (auto-generating `manifest.txt`), and verify the MD5/SHA-1 of `web_clean_12nov.zip` against the backup log.
- **Eradicate persistence, binaries, accounts, network:**
  - Delete the 2 to 3 scheduled tasks (`schtasks /delete /tn ... /f`) and the 2 fake services (`sc delete ...`).
  - `reg delete` the malicious `Run`, `IFEO`, and `Boot Execute` keys.
  - `attrib -r -s -h` then delete the binaries (`apache_helper.exe`, `wdog.exe`).
  - Remove the rogue admin (`net user svc_sys /delete`), clean the poisoned `hosts` file, and close backdoor ports `1337`/`4444` in Firewall.
- **Unlock directories & repair OS/boot:** `attrib`/`takeown`/`icacls` to reclaim locked web directories, then `sfc /scannow`, `chkdsk C: /f`, `bootrec /fixboot` to repair Wiper damage.
- **Wipe & gold-source restore:** `rmdir /s /q` the infected web/data directories, extract the 9-day clean backup, then immediately delete the vulnerable `jsmol2wp` plugin before going online (the backup still carries the Stage 1 vulnerability).

---

### Phase 4: Recover System(s) & Services *(CISA Step 9)*

*Reintegrate the last 9 days of clean data and rotate every credential the attacker could know.*

- **Reintegrate & rotate:** copy verified files from `E:\Recovered\` back into place, import `db_clean.sql`, drop the rogue `backup@%` database user, and rotate all admin/database passwords and the `wp-config.php` security keys.
- **Post-recovery network audit:** before reconnecting the LAN, run `netstat -ano` to confirm zero unauthorized outbound connections and only legitimate listening ports.

---

### Phase 5: Post-Incident Activities *(CISA Step 10)*

*Document lessons learned, close the incident cleanly, and hand off to Stage 3.*

- **Incident report & hotwash:** fill out a concise post-incident report (Who, What, Where, Why, How) and log Lessons Learned to prevent another silent backup failure (e.g., automated failure alerts).
- **Clean close:** the server is verified clean, no 404s and no jumpscares, and the incident is formally closed. The machine is finally quiet, which leads into Stage 3 (the ending).

---

### Alternatives (parked, may be added later)

- **Normal reboot & fail-state check:** exit Safe Mode and boot normally. If any
  scheduled task, service, or `.exe` binary was missed, the desktop corrupts and
  the Wiper reactivates, forcing a return to Safe Mode to finish eradication. A
  clean boot shows the normal SeraOS startup logo. This punishes incomplete
  eradication; parked for now and reconsidered later.

---

### Reference: persistence & autostart map (Stage 2)

Planted by the virus in Stage 1 and left untouched then; found and removed in
Stage 2. These autostarts are why the system revives itself after a kill or a
reboot, and they drive the (parked) fail-state.

- **Scheduled tasks (2 to 3):** at least one On-Startup trigger (survives reboot).
  Optionally pair one with a timer trigger that respawns a killed process minutes
  later, mirroring the Stage 1 "there are more of me" beat. Example:
  `NetInterfaceCheck` running `C:\WINDOWS\Temp\wdog.exe`.
- **Fake services (2):** e.g. `ApacheHelperSvc` running `apache_helper.exe`.
- **Registry:** `Run` key, IFEO (hijacks `taskmgr.exe`), Boot Execute.
- **Runs as:** SYSTEM, so a user-level End Task or kill cannot stop what they start.
- **Removal order:** kill live processes, delete the tasks and services and
  registry autostarts, delete the binaries, then reboot. A single survivor
  rebuilds the rest.
