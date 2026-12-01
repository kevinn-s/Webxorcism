import { createOptionsStore } from './core/options.js';
import { createServiceRegistry } from './services/contracts.js';
import { createNullServices } from './services/null-services.js';
import { APP_ID, createSentinelWindow } from './app/sentinel-window.js';
import { PRODUCT_NAME, PRODUCT_VERSION } from './ui/dialogs.js';
import { registerIcon } from './ui/icon.js';

export { PRODUCT_NAME, PRODUCT_VERSION };

/** Load the application stylesheet once, and resolve when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('sentinel-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'sentinel-styles';
  link.rel = 'stylesheet';
  link.href = new URL('./styles.css', import.meta.url).href;
  const ready = new Promise(resolve => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
  });
  link.__ready = ready;
  document.head.append(link);
  return ready;
}

/**
 * Register CENTAURY SENTINEL with the Win98 host.
 * Follows the same contract as the upstream packages (`registerPaint(sys)` and friends): one exported
 * `registerX(sys)` function that calls `sys.registerApp`, plus a Start Menu and desktop entry through the host seams.
 *
 * `services` lets a caller supply real data services later. Without them, the empty services are used.
 * The live registry is also exposed as `sys.centaurySentinel.services` for swapping services after boot.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 * @param {{ services?: import('./services/contracts.js').Services }} [config]
 */
export function registerCentaurySentinel(sys, { services = createNullServices() } = {}) {
  registerIcon();
  const registry = createServiceRegistry(services);
  const options = createOptionsStore(sys.settings);
  /** @type {null | ReturnType<typeof createSentinelWindow>} */
  let current = null;

  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'sentinel',
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        if (args.view) current.navigate(args.view, { query: args.query, run: args.run });
        return current.win;
      }
      await loadStyles();
      current = createSentinelWindow({
        sys,
        services: registry,
        options,
        args,
        onClosed: () => {
          current = null;
        }
      });
      return current.win;
    }
  });

  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: 'sentinel' }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: 'sentinel', id: APP_ID }];
  sys.refreshDesktop?.();

  const api = {
    version: PRODUCT_VERSION,
    services: registry,
    options,
    open: args => sys.open(APP_ID, args),
    /** Number of open windows (0 or 1). Used by tests to check the lifecycle. */
    get openWindows() {
      return current && !current.win.closed ? 1 : 0;
    }
  };
  sys.centaurySentinel = api;
  return api;
}
