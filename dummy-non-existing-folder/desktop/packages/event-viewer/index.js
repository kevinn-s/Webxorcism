import { APP_ID, PRODUCT_NAME, createEventViewerWindow } from './app/event-viewer-window.js';
import { registerIcon } from './ui/icon.js';

export { APP_ID, PRODUCT_NAME };

/** Load the application stylesheet once, resolving when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('event-viewer-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'event-viewer-styles';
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
 * Register the Event Viewer with the Win98 host.
 * Follows the same contract as the upstream packages (`registerPaint(sys)` and friends): one exported
 * `registerX(sys)` that calls `sys.registerApp`, plus a Start Menu and desktop entry through the host seams.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerEventViewer(sys) {
  registerIcon();
  /** @type {null | ReturnType<typeof createEventViewerWindow>} */
  let current = null;

  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'event-viewer',
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        if (args.channel) current.api.selectChannel(args.channel);
        return current.win;
      }
      await loadStyles();
      current = createEventViewerWindow({
        sys,
        args,
        onClosed: () => {
          current = null;
        }
      });
      return current.win;
    }
  });

  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: 'event-viewer' }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: 'event-viewer', id: APP_ID }];
  sys.refreshDesktop?.();

  const api = {
    open: args => sys.open(APP_ID, args),
    get openWindows() {
      return current && !current.win.closed ? 1 : 0;
    },
    /** The Incident Timeline progression hook for the game layer (null when no window is open). */
    get timeline() {
      return current?.api.timeline ?? null;
    }
  };
  sys.eventViewer = api;
  return api;
}
