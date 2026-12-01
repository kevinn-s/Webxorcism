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
| P-02a | `main.js` | Appends `['centaury-sentinel', 'registerCentaurySentinel']`, `['log-viewer', 'registerLogViewer']`, `['forensics', 'registerForensics']`, `['event-viewer', 'registerEventViewer']`, `['netpanel', 'registerNetPanel']` and `['terminal', 'registerTerminal']` to the `modules` list in `boot()`. | The loader imports `./packages/<name>/index.js` and calls `register*(sys)` for each entry. The app code is mounted at those URLs from `apps/centaury-sentinel/`, `apps/log-viewer/`, `apps/forensics/`, `apps/event-viewer/`, `apps/netpanel/` and `apps/terminal/` by `tools/win98-static.ts`. Run standalone (`node vendor/win98/serve.mjs`) the imports fail, are recorded in `sys.errors` by upstream's own `allSettled` handling, and the desktop still boots. |
| P-02b | `packages/shell/index.js` | Appends `sys.programExtras` to the top level of Start > Programs, and `sys.desktopExtras` to the desktop icons. | Lets an app add a Start Menu entry and desktop icon from its own `register*(sys)`. Both default to empty. |
| P-02c | `packages/ui/index.js` | Exports `customIcons` and makes `icon()` check it first. | Lets an app supply its own SVG icon that the title bar, taskbar, Start Menu and desktop all render through `sys.icon()`. |

Not a patch: Network & Firewall (`apps/netpanel/`) takes over the upstream tray button `#tray-network` at run time from its own `registerNetPanel(sys)` (icon, tooltip, click handler). Upstream's `installShell` has already run by then and never touches that button again, so no vendored file changes for it. Upstream's own Network Properties app (`network`) stays registered; it is only no longer reachable from the tray.

Planned, not applied yet: P-03 (rename the IndexedDB database and settings key so this site does not share a saved disk with other copies of upstream on the same origin).

To verify: `diff -ru <pristine checkout at the pinned commit> vendor/win98` shows only these three files.
