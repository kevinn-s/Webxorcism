# Network & Firewall

A Sera Workserver 2002-style property sheet for the server's network adapter and **SeraOS Firewall**, written as an
application package for the Win98 browser desktop. It is the Stage 1 tool for isolating the host (step 3) and
the Stage 2 tool for checking the LAN state and closing the backdoor ports (Phase 1, 2.3, Phase 3).

Contents follow the Local Area Connection Status and Windows Firewall dialogs of XP SP2, merged into one
sheet. The look is Sera Workserver 2002 only. The full visual spec, schema, event contract, state diagram and list of
intentional deviations are in `.kiro/specs/webxorcism-core/design.md`, section "Network & Firewall panel".

**Scope of this version:** UI, controls and state wiring. It ships **3 placeholder rules** (built-in `HTTP`
80/TCP inbound, built-in `DNS Client` 53/UDP outbound, one custom `Sample Custom Rule`). Real Stage 1 and
Stage 2 data is seeded later from the shared story file through the stage hooks below.

## Using it

- Click the network icon in the taskbar tray (opens on the Connection tab), or Start > Programs >
  Network & Firewall, or the desktop icon.
- From code: `window.win98.open('netpanel', { tab: 'firewall' })` (`connection`, `firewall`, `exceptions`).
  Single instance; opening again focuses it and switches tab.
- **Connection:** status, duration, speed, IP address, loopback note, packet activity, physical cable, and
  Disable / Enable (acts at once, not staged).
- **Firewall:** status area, On / Off, and "Don't allow exceptions" (disabled while Off).
- **Exceptions:** the rule list (Enabled, Name, Port, Protocol, Direction), Delete (custom rules only, with a
  confirmation), Properties (read-only details), and the block-notification checkbox.
- OK, Cancel, Apply: edits on the Firewall and Exceptions tabs are staged. Apply commits, OK commits and
  closes, Cancel or Close discards. Apply stays disabled until something changes.
- Keyboard: Tab / Shift+Tab, arrows and Ctrl+Tab between tabs, Alt + underlined letter, Enter = default
  button, Escape = Cancel, Space toggles the selected rule, Delete deletes it, F1 or the `?` title button
  ("What's This?") explains a control.

## Shared store (`window.win98.netpanel`)

```js
const { store, model } = window.win98.netpanel;
store.getState();                     // { adapter, link, firewall, rules }
store.subscribe((state, reason) => {});
store.on('rule:deleted', ({ id }) => {});   // also dispatched on window.win98.events
store.setLinkPlugged(false);          // the LAN cable hotspot
model.isHostReachable(store.getState(), 'localhost');   // true even when the adapter is disabled
model.isTrafficAllowed(store.getState(), { port: 4444, protocol: 'TCP', direction: 'Inbound' });

// Stage hooks
store.seed({ firewall: { on: false } });    // Stage 2 starts with the firewall forced off
store.injectRule({ id: 'backdoor-4444', name: '...', port: 4444, protocol: 'TCP', direction: 'Inbound', enabled: true });
store.reset();
window.win98.netpanel.traffic.stop();       // drive store.recordTraffic() yourself
```

Events: `adapter:toggled { enabled }`, `link:changed { plugged }`,
`firewall:changed { on, blockAllExceptions, notifyOnBlock }`, `rule:changed { id, enabled }`,
`rule:deleted { id }`. `seed`, `injectRule` and traffic emit no contract event (subscribers still run).

## How it plugs into the desktop

Same contract as the other apps: `index.js` exports `registerNetPanel(sys)` (loaded through patch P-02a, see
`vendor/UPSTREAM.md`), mounted at `packages/netpanel/` by `tools/win98-static.ts`. It also takes over the
upstream tray button `#tray-network` at run time; no vendored file changes for that.

## Layout

```
index.js                    registerNetPanel(sys): store, sys.events bridge, traffic, tray, Start Menu/desktop entry
styles.css                  every selector starts with .nf (nothing leaks into the desktop)
app/netpanel-window.js      the property sheet: tabs, staged draft, OK/Cancel/Apply, keyboard, default button
ui/tab-connection.js        Connection tab
ui/tab-firewall.js          Firewall tab
ui/tab-exceptions.js        Exceptions tab: list view, Delete, Properties
ui/dialogs.js               delete confirmation and rule Properties (modal)
ui/controls.js              Win98 push button, checkbox, radio, group box, mnemonics
ui/help.js                  "?" title button and F1 What's This? popups
ui/tray.js                  tray icon states and the yellow tooltip
ui/icons.js, ui/pixel.js    original 16x16 / 32x32 pixel art, checkbox and radio glyphs
core/net-model.js           schema, validation, selectors, formatting (DOM-free)
core/net-store.js           the shared store and its events (DOM-free)
core/draft.js               staged edits (pure)
core/traffic.js             deterministic background packet counter
core/dom.js, lifecycle.js   tiny DOM helpers and a disposable Scope (self-contained)
data/network.js             placeholder starting state (3 rules)
```

## Checks

```
npm run check:apps          syntax and import check of this package
```

No unit or browser tests are committed for this package yet.
