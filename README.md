# WEBXORCISM

A haunted late-90s workstation shown inside a CRT monitor. Built for the Kiroween 2026 hackathon with Kiro.

**Status:** a Sera Workserver 2002 style desktop runs inside the screen of a monitor backdrop, scaled to any browser window with working mouse input (M1). **CENTAURY SENTINEL**, a security event search and monitoring console, is installed on that desktop as an application. Its interface is complete; its data services (ingestion, search, alerts, correlation) are deliberately not built yet, so every data view shows an empty state.

## Run

Requires Node.js 20+.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs dist/
npm run preview
```

Open the app: **Start > Programs > CENTAURY SENTINEL**, or double-click its desktop icon.

## Checks

```sh
npm run check            # typecheck, app syntax/imports, dev-server check, unit + property tests, upstream tests and check
npm run build && npm run e2e   # browser checks in Chromium (set CHROME_PATH if no Playwright browser is installed)
npm run measure:sentinel # layout sizes of the app at the default window size, with fixture data
```

`npm run e2e` runs the monitor-scene check (`e2e:m1`) and the CENTAURY SENTINEL check (`e2e:sentinel`: every view, menu, dialog, resize, accessibility probes, fixture data, and 12 open/close cycles that assert nothing accumulates).

## How it is organised

- `vendor/win98/` is the third-party desktop ([wieslawsoltes/Win98](https://github.com/wieslawsoltes/Win98), MIT), loaded in an `<iframe>` so the browser maps mouse events into the scaled monitor screen. Three small logged hooks are the only changes: see `vendor/UPSTREAM.md` and `vendor/patches/`.
- `apps/centaury-sentinel/` is the application, written against the desktop's own application API. See its [README](apps/centaury-sentinel/README.md).
- `src/` is the monitor scene (backdrop, fit math, scaling). `src/core/scene-fit.ts` computes the layout from the measured screen rectangle in `src/core/scene-config.ts`.
- `tools/win98-static.ts` serves the desktop at `/desktop/` and mounts `apps/centaury-sentinel` inside it at `packages/centaury-sentinel/`.
- `.kiro/specs/webxorcism-core/` holds the Kiro spec; `.kiro/skills/` holds the installed anti-slop skills.

## Third-party work and disclosure

- `vendor/win98/` is pre-existing work, imported at a pinned commit and changed only by the logged patches. Its fonts and icons carry separate notices (`vendor/win98/assets/ASSET-SOURCES.md`). The Windows-branded icons and strings will be replaced by the AegisOS 98 rebrand, which is not done yet. Do not publish a public deploy before that.
- Backdrop images in `assets/background/` are original work by the project author.
- The CENTAURY SENTINEL icon is original artwork.
- `.kiro/skills/` contains [anti-slop](https://github.com/miqdadbadjuber/anti-slop) (MIT), unmodified.
- Everything else outside `vendor/` was written for this hackathon.

## License

MIT for this project's own code, see `LICENSE`.
