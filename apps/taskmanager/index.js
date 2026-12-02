import { APP_ID, PRODUCT_NAME, createTaskManagerWindow } from './app/taskmanager-window.js';

export { APP_ID, PRODUCT_NAME };

/** Load the stylesheet once, resolving when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('taskmanager-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'taskmanager-styles';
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
 * Register the Task Manager with the Win98 host. It takes the id `taskmanager`, which upstream's Start menu,
 * Ctrl+Alt+Del and Ctrl+Shift+Esc already open, so this app replaces the upstream one without a vendored change
 * (upstream's `registerSystem` runs earlier and ours overwrites the registry entry). The upstream window lists
 * windows only; this one also lists the game's processes.
 *
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerTaskManager(sys) {
  // The host loads its modules in parallel, so upstream's registerSystem may run before or after this function.
  // Ignore its registration of this one id, so ours is the app that opens whichever finishes first.
  const register = sys.registerApp;
  let mine = null;
  sys.registerApp = app => {
    if (app?.id === APP_ID && app !== mine) return undefined;
    return register.call(sys, app);
  };
  /** @type {null | ReturnType<typeof createTaskManagerWindow>} */
  let current = null;
  mine = {
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'taskmanager',
    async open(args = {}) {
      if (current && !current.win.closed) {
        sys.wm.focus(current.win);
        if (args.tab) current.api.selectTab(args.tab);
        return current.win;
      }
      await loadStyles();
      current = createTaskManagerWindow({
        sys,
        args,
        onClosed: () => {
          current = null;
        },
      });
      return current.win;
    },
  };
  sys.registerApp(mine);
}
