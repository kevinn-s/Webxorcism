# Upstream: vendored Windows 98 browser desktop

- Source: https://github.com/wieslawsoltes/Win98
- Pinned commit: bf27d8ab215bc4ba16d0a36a063854c4deb03c3b
- License: MIT for code (see `vendor/win98/LICENSE`). Fonts and icons have separate notices in `vendor/win98/assets/ASSET-SOURCES.md`.
- This is pre-existing third-party work, disclosed per the Kiroween rules. Everything outside `vendor/` is original work for this project.
- Imported unmodified, then changed only by the patches below. Each patch is stored as a unified diff in `vendor/patches/` (diffed against the pinned commit).

## Patch log

Upstream hard-codes its application list, so adding an application needs three small hooks. They are generic seams (any application can use them); no CENTAURY SENTINEL code lives in `vendor/`.

| Patch | File | Change | Why |
|---|---|---|---|
| P-02a | `main.js` | Appends `['centaury-sentinel', 'registerCentaurySentinel']`, `['log-viewer', 'registerLogViewer']`, `['forensics', 'registerForensics']`, `['event-viewer', 'registerEventViewer']`, `['netpanel', 'registerNetPanel']`, `['terminal', 'registerTerminal']` and `['taskmanager', 'registerTaskManager']` to the `modules` list in `boot()`. | The loader imports `./packages/<name>/index.js` and calls `register*(sys)` for each entry. The app code is mounted at those URLs from `apps/centaury-sentinel/`, `apps/log-viewer/`, `apps/forensics/`, `apps/event-viewer/`, `apps/netpanel/`, `apps/terminal/` and `apps/taskmanager/` by `tools/win98-static.ts`. Run standalone (`node vendor/win98/serve.mjs`) the imports fail, are recorded in `sys.errors` by upstream's own `allSettled` handling, and the desktop still boots. |
| P-02b | `packages/shell/index.js` | Appends `sys.programExtras` to the top level of Start > Programs, and `sys.desktopExtras` to the desktop icons. | Lets an app add a Start Menu entry and desktop icon from its own `register*(sys)`. Both default to empty. |
| P-02c | `packages/ui/index.js` | Exports `customIcons` and makes `icon()` check it first. | Lets an app supply its own SVG icon that the title bar, taskbar, Start Menu and desktop all render through `sys.icon()`. |
| P-03 | `packages/core/index.js`, `packages/system/index.js` | Adds `storageNames()`: the volume database name comes from the `db` query parameter of the desktop URL (`[a-z0-9-]{1,64}`, default `webxorcism-volume`), and the settings key is `<db>:settings`. `VirtualFileSystem.init` and `Settings` use these names. `Settings` exposes `storageKey`, which the Registry Editor's delete uses instead of the hard-coded key. | Core Req 4.2, 4.3 and 13.6: this site must not share a saved disk with other copies of upstream on the same origin, and stage mode (`db=webxorcism-volume-stage`) must never overwrite a normal playthrough. Without `db`, upstream uses `webxorcism-volume` and `webxorcism-volume:settings`; nothing else changes. Stored as `P-03-storage-names.patch`. |
| P-05 | `packages/core/index.js` | Adds `VirtualFileSystem.setTimes(path, { modified, created })`. Both are optional epoch milliseconds; anything else throws. | Upstream's `write` always stamps the current time and only `copy` and `move` keep the original, so the story could not date a file. Stage 1 needs it for the planted files, for `touch -r` (timestomping) and for `find -mtime`. Stored as `P-05-vfs-set-times.patch`, a diff on top of P-03 (both touch this file). |
| P-04 | `packages/browser/index.js` | At the end of `navigate()` the Browser dispatches `browser:navigate` on `sys.events` with `{ url, windowId }`. | The game must know when the Browser shows the site (the horror page that makes it hang, stage1 Req 1). The page itself cannot say: local files load in a sandbox with scripts off. Nothing else changes; with no listener the event is ignored. Stored as `P-04-browser-navigate-event.patch`. |

Not a patch: the Task Manager (`apps/taskmanager/`) registers under the id `taskmanager`, which upstream's Start menu, Ctrl+Alt+Del and Ctrl+Shift+Esc already open. Modules load in parallel, so `registerTaskManager(sys)` wraps `sys.registerApp` to ignore a later registration of that one id by upstream's `registerSystem`; the upstream window stays in `packages/system` unused.
Not a patch: Network & Firewall (`apps/netpanel/`) takes over the upstream tray button `#tray-network` at run time from its own `registerNetPanel(sys)` (icon, tooltip, click handler). Upstream's `installShell` has already run by then and never touches that button again, so no vendored file changes for it. Upstream's own Network Properties app (`network`) stays registered; it is only no longer reachable from the tray.

P-03 is not an app hook; it renames upstream's storage (IndexedDB `windows98-local-machine` and localStorage `win98-settings`). A disk saved under the old names is not migrated. The upstream `README.md` still names the old keys, because it is kept verbatim.

To verify: `diff -ru <pristine checkout at the pinned commit> vendor/win98` shows only `main.js`, `packages/shell/index.js`, `packages/ui/index.js`, `packages/core/index.js`, `packages/system/index.js` and `packages/browser/index.js`. P-05 and P-04 apply after P-03.
