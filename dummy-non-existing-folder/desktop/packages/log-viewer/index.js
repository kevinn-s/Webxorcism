import { APP_ID, PRODUCT_NAME, createLogViewerWindow } from './app/log-viewer-window.js';
import { registerIcon } from './ui/icon.js';

export { APP_ID, PRODUCT_NAME };

/** Load the application stylesheet once, resolving when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('log-viewer-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'log-viewer-styles';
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
 * Register the Log Viewer with the Win98 host.
 * Follows the same contract as the upstream packages (`registerPaint(sys)` and friends): one exported
 * `registerX(sys)` that calls `sys.registerApp`, plus a Start Menu and desktop entry through the host seams.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerLogViewer(sys) {
  registerIcon();
  /** @type {null | ReturnType<typeof createLogViewerWindow>} */
  let current = null;

  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'logviewer',
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        return current.win;
      }
      await loadStyles();
      current = createLogViewerWindow({
        sys,
        args,
        onClosed: () => {
          current = null;
        }
      });
      return current.win;
    }
  });

  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: 'logviewer' }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: 'logviewer', id: APP_ID }];
  sys.refreshDesktop?.();

  const api = {
    open: args => sys.open(APP_ID, args),
    /** Number of open windows (0 or 1). Used by tests to check the lifecycle. */
    get openWindows() {
      return current && !current.win.closed ? 1 : 0;
    }
  };
  sys.logViewer = api;
  return api;
}
