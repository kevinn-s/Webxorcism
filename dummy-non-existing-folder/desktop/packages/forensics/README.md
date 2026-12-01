# Forensic Viewer

A read-only disk examiner laid out like **Autopsy**, the portable tool on the **DFIR Toolkit CD-R** (physically
read-only media, period-accurate for 2003). It is written as an application package for the Win98 browser desktop
and drives the Stage 2 salvage in `docs/game-plot.md` (Phase 2.4, read-only triage of the last 9 days; and Phase 3,
the Previous Versions comparison and the export to the external backup drive).

It never writes to the evidence image. Its only outputs are the Phase 3 export of Restore-tagged files to
`E:\Recovered\` and the downloadable Chain of Custody report.

## Using it

- Start > Programs > Forensic Viewer, or the desktop icon.
- From code: `window.win98.open('forensics')`; single instance. Each launch starts with no data source.
- `window.win98.forensics.addDataSource()` loads the server disk without the dialog (story trigger or tests).
- Phase 3 hotspot: `window.win98.forensics.connectBackupDrive()` plugs in `E:` so Export becomes available (also
  File > Connect Backup Drive; the app notices if `E:` appears on the volume).

### Launch flow

1. The window opens under the green **`READ-ONLY MODE: active content blocked`** banner with an **empty Tree
   Viewer**, and the date range, search and report controls disabled.
2. Click **Add Data Source**, select **Local Disk (C:) [Read-Only]** in the dialog and click **Add**. The server
   disk image loads under Data Sources.

### Interface

- **Toolbar.** `Add Data Source`, `Date Range` (preset `Nov 13–21, 2003` plus custom start/end), `Search` (file
  name or extension), `Export Restore Bin` (enabled once `E:` is connected and something is tagged Restore) and
  `Generate Report` (enabled once a custody record exists). Autopsy's other toolbar buttons are omitted.
- **Tree Viewer (left).**
  - **Data Sources:** the disk image and its folders (`My Documents`, `My Pictures`, `My Music`, `uploads`);
    the arrows expand and collapse.
  - **Views:** **File Types > By Extension** (Images, Videos, Audio, Archives, Databases, Documents, Executable,
    with counts; a file is judged by its last extension, so `header_bg.png` lists under Images and
    `avatar.jpg.php` under Executable) and **Deleted Files**.
  - **Tags:** the Restore, Quarantine and Evidence bins, with counts.
  - **Case:** **Chain of Custody**.
  - `By MIME Type`, `File Size` and the `Results` section are deliberately not present.
- **Result Viewer (top right, sortable).** `Tag` badge, `Name`, `Location`, `Modified Time (+0700)`,
  `Created Time`, `Size`, `Status` (Active / Deleted). Sort Modified Time and Size to spot post-02:10 edits and size
  anomalies; rows with an anomaly (post-cutoff, double extension, signature mismatch) carry a ⚠ marker.
  Right-click a row to tag it.
- **Content Viewer (bottom right).** Six tabs, in Autopsy order:
  1. **Hex:** offset, hex and ASCII; flags a `4D 5A` `MZ` header on a non-executable name.
  2. **Text:** the raw text or script (for example the injected PHP), never executed.
  3. **Application:** a safe preview of images and documents, audio playback, and the overwritten-photo
     jumpscare. Scripts and disguised executables are blocked.
  4. **File Metadata:** timestamps (a post-cutoff Modified Time is flagged), MD5/SHA-1, extension, file type,
     MIME by extension versus by content, and EXIF.
  5. **Annotations:** the file's Tag and its Chain of Custody notes.
  6. **Previous Versions:** subtitle `Snapshot source: Volume Shadow Copy (VSS) — Pre-breach (< 21 Nov 02:10)`,
     with **Compare with Current** and **Stage Clean Version for Restore**.

### The scripted beats

- **Macro document (no timestomping).** `Q4_Financial_Report.doc` was modified at 03:58, visibly after the 02:10
  cutoff. Comparing it with its clean pre-breach Previous Version exposes an injected `Auto_Open` macro; the
  compare view offers "Quarantine current & stage clean version" in one step.
- **Overwritten work photos.** `team_photo.jpg` was overwritten after the cutoff (its Application tab is a
  jumpscare). The intact image is under Previous Versions and is staged for Restore.
- **Disguised executable.** `header_bg.png` in `uploads/` is really a PE binary (`MZ`), timestomped to an old date
  so the date preset hides it. Widen the range and it lists under Images; Hex and File Metadata then catch it.
- **Disguised webshell.** `avatar.jpg.php` is caught by its double extension; the Text tab shows the PHP.
- **Chain of custody.** Tagging a file Evidence or Quarantine records Who / When / Action / File, with an
  editable note. **Generate Report** downloads `Chain_of_Custody_Report.txt` listing every file recorded as
  Evidence or Quarantine (built from the custody log, because staging a clean version re-tags a quarantined file
  Restore), the hashes, and the full log with notes.
- **Export.** After `E:` is connected, Export writes every Restore-tagged file (the clean Previous Version where
  one was staged) to `E:\Recovered\` and generates `manifest.txt` with the MD5/SHA-1 of each item.

## How it plugs into the desktop

Same contract as the upstream packages (`registerPaint(sys)` and friends): `index.js` exports
`registerForensics(sys)`, which calls `sys.registerApp` and adds a Start Menu and desktop entry through the host
seams. Window chrome, menu bar, status bar, dialogs and context menus are the host's. It is loaded at
`packages/forensics/index.js` inside the desktop (patch P-02a loads this app too; see `vendor/UPSTREAM.md`).

## Layout

```
index.js                   registerForensics(sys), Start Menu and desktop entry, stylesheet loading
styles.css                 every selector starts with .fv (nothing leaks into the desktop)
app/forensics-window.js    the window: banner, toolbar, Add Data Source dialog, Tree Viewer, custody log, export, report
ui/file-table.js           the Result Viewer table (tag badge, status, anomaly markers, context menu)
ui/inspector.js            the Content Viewer: Hex / Text / Application / File Metadata / Annotations / Previous Versions
ui/icon.js                 the application icon (magnifier over a disk platter with an evidence tag)
core/evidence-model.js     filtering, categories, anomaly flags, version compare, custody, manifest, report (DOM-free)
core/bytes.js, hex.js      byte/signature synthesis, MIME helpers and the hex dump
core/hash.js               MD5 + SHA-1 (tested against RFC/FIPS vectors and node crypto)
core/time.js               +0700 time parsing and formatting; date-range bounds
core/wav.js                a tiny tone WAV data URL so the audio preview actually plays
core/format.js, dom.js, lifecycle.js   formatting, DOM helpers, a disposable Scope (self-contained)
data/evidence.js           the evidence image and Previous Versions, hand-authored from the Phase 2.4/3 beats
```

## Data

`data/evidence.js` is hand-authored (not random): every file exists to serve a beat, and the tests assert those
beats. It exports `EVIDENCE`, `SHADOW_COPIES` (the Volume Shadow Copy snapshots behind Previous Versions),
`NODES` and `STORY` constants (breach cutoff, salvage window, examiner). When the shared story file exists
(design.md "One story file"), the cutoff and attacker timeline here must match `access.log`, the event logs and
the database rows.

## Tests

```
npm test                   core + beat tests (tests/forensics/): MD5/SHA-1 vs RFC/FIPS and node crypto, +0700
                           time math, the Phase 2.4/3 beats (date preset, Deleted Files, macro compare, MZ catch,
                           double extension, manifest), the By Extension categories, MIME helpers and the report
npm run check:apps         syntax and import check of this package
npm run e2e:forensics      browser checks in the real desktop (build first: npm run build)
```

## Known follow-up

Upstream Explorer's "My Computer" lists only A:, C: and D:. `E:\Recovered\` is reachable through the address bar
and Notepad after Connect Backup Drive, but adding an `E:` drive icon to My Computer is a small upstream patch left
for the Stage 2 drive-mount work (design.md Open Question 12).
