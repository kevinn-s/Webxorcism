import { APP_ID, PRODUCT_NAME, TAB_IDS, createNetPanelWindow } from './app/netpanel-window.js';
import * as model from './core/net-model.js';
import { createNetStore } from './core/net-store.js';
import { createTrafficSimulator } from './core/traffic.js';
import { INITIAL_NETWORK } from './data/network.js';
import { ICON_16, ICON_32, controlGlyphCss, registerIcons } from './ui/icons.js';
import { installTray } from './ui/tray.js';

export { APP_ID, PRODUCT_NAME };

/**
 * Load the stylesheet once. It is needed from boot (the tray tooltip), so registration starts it and the
 * first window waits for it, which keeps that window from flashing unstyled.
 */
function loadStyles() {
  const existing = document.getElementById('netpanel-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'netpanel-styles';
  link.rel = 'stylesheet';
  link.href = new URL('./styles.css', import.meta.url).href;
  const ready = new Promise(resolve => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
  });
  link.__ready = ready;
  document.head.append(link);
  if (!document.getElementById('netpanel-glyphs')) {
    const glyphs = document.createElement('style');
    glyphs.id = 'netpanel-glyphs';
    glyphs.textContent = controlGlyphCss();
    document.head.append(glyphs);
  }
  return ready;
}

/**
 * Register Network & Firewall with the Win98 host.
 * Same contract as the upstream packages: one exported `registerX(sys)` that calls `sys.registerApp`, plus a
 * Start Menu and desktop entry through the host seams. It also creates the shared network store, takes over
 * the tray network icon, and publishes `sys.netpanel` for the terminal (`netstat`) and game logic.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerNetPanel(sys) {
  registerIcons();
  const styles = loadStyles();

  const store = createNetStore({ initial: INITIAL_NETWORK });
  // Every contract event is also dispatched on the desktop's own bus, so code outside this package can use
  // `sys.events.addEventListener('rule:deleted', e => e.detail.id)` without importing anything.
  store.onAny(({ type, detail }) => sys.events?.dispatchEvent(new CustomEvent(type, { detail })));
  const traffic = createTrafficSimulator(store);
  traffic.start();

  /** @type {null | ReturnType<typeof createNetPanelWindow>} */
  let current = null;
  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: ICON_32,
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        if (args.tab) current.api.selectTab(args.tab);
        return current.win;
      }
      await styles;
      current = createNetPanelWindow({
        sys,
        store,
        args,
        onClosed: () => {
          current = null;
        }
      });
      return current.win;
    }
  });
  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: ICON_16 }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: ICON_32, id: APP_ID }];
  sys.refreshDesktop?.();

  const tray = installTray({ store, onOpen: () => sys.open(APP_ID, { tab: 'connection' }) });

  const api = {
    /** The shared store: getState, subscribe, on, setAdapterEnabled, setLinkPlugged, commit, seed, injectRule... */
    store,
    /** Pure selectors and formatters over a state (connectionStatus, isTrafficAllowed, isHostReachable...). */
    model,
    /** Background packet counter; stop() it to drive `store.recordTraffic` from game logic instead. */
    traffic,
    tabs: TAB_IDS,
    open: args => sys.open(APP_ID, args),
    get openWindows() {
      return current && !current.win.closed ? 1 : 0;
    },
    /** The open sheet's API (selectTab, activeTab, dirty), or null when no window is open. */
    get sheet() {
      return current && !current.win.closed ? current.api : null;
    },
    dispose() {
      traffic.stop();
      tray.dispose();
    }
  };
  sys.netpanel = api;
  return api;
}
