import { APP_ID, PRODUCT_NAME, createForensicsWindow } from './app/forensics-window.js';
import { registerIcon } from './ui/icon.js';

export { APP_ID, PRODUCT_NAME };

/** Load the application stylesheet once, resolving when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('forensics-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'forensics-styles';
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
 * Register the Forensic Viewer with the Win98 host.
 * Follows the same contract as the upstream packages (`registerPaint(sys)` and friends): one exported
 * `registerX(sys)` that calls `sys.registerApp`, plus a Start Menu and desktop entry through the host seams.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerForensics(sys) {
  registerIcon();
  /** @type {null | ReturnType<typeof createForensicsWindow>} */
  let current = null;

  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'forensics',
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        return current.win;
      }
      await loadStyles();
      current = createForensicsWindow({
        sys,
        args,
        onClosed: () => {
          current = null;
        }
      });
      return current.win;
    }
  });

  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: 'forensics' }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: 'forensics', id: APP_ID }];
  sys.refreshDesktop?.();

  const api = {
    open: args => sys.open(APP_ID, args),
    get openWindows() {
      return current && !current.win.closed ? 1 : 0;
    },
    /** Load the server disk into the open window without the dialog (story trigger or tests). */
    addDataSource() {
      return current?.api.loadDataSource();
    },
    /** Phase 3 hotspot: plug in the external backup drive so Export Restore Bin becomes available. */
    connectBackupDrive() {
      return current?.api.connectBackupDrive();
    }
  };
  sys.forensics = api;
  return api;
}
