import { APP_ID, PRODUCT_NAME, createTerminalWindow } from './app/terminal-window.js';
import { registerIcon } from './ui/icon.js';
import { createPosixFs } from './core/volume-fs.js';
import { BRAND } from './core/brand.js';
import { createRegistry } from './core/registry.js';
import { registerCoreCommands } from './core/commands.js';

export { APP_ID, PRODUCT_NAME };

/** Load the application stylesheet once, resolving when it is applied so the first window never flashes unstyled. */
function loadStyles() {
  const existing = document.getElementById('terminal-styles');
  if (existing) return existing.__ready ?? Promise.resolve();
  const link = document.createElement('link');
  link.id = 'terminal-styles';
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
 * Seed the SeraOS home and system directories the shell expects, only where they are missing. The project-wide
 * core seed (spec M2) will own this later; until then the Terminal carries it so the app is self-contained.
 * @param {ReturnType<typeof createPosixFs>} fs
 */
function seedHome(fs) {
  for (const dir of ['/home', BRAND.home, '/etc', '/var', '/var/log', '/var/www', '/tmp']) {
    if (!fs.exists(dir)) fs.mkdir(dir, { parents: true });
  }
  if (!fs.exists('/etc/hostname')) fs.writeFile('/etc/hostname', BRAND.hostname + '\n');
  if (!fs.exists('/etc/sera-release')) fs.writeFile('/etc/sera-release', BRAND.os + '\n');
  if (!fs.exists('/etc/motd'))
    fs.writeFile('/etc/motd', `${BRAND.os} ${BRAND.hostname}\nUnauthorized access is prohibited.\nType help for a list of commands.\n`);
  if (!fs.exists(BRAND.home + '/readme.txt'))
    fs.writeFile(BRAND.home + '/readme.txt', 'This is the operator home directory.\n');
}

/**
 * Register the Terminal with the Win98 host. Same contract as the upstream packages and the other build apps:
 * one exported `registerTerminal(sys)` that calls `sys.registerApp`, then adds a Start Menu and desktop entry.
 * @param {any} sys the Win98 host (`window.win98`)
 */
export function registerTerminal(sys) {
  registerIcon();
  try {
    seedHome(createPosixFs(sys.vfs));
  } catch (e) {
    console.error('Terminal home seed failed', e);
  }

  // One registry for every window, so a game module can register commands once and each window sees them.
  const registry = createRegistry();
  registerCoreCommands(registry);
  /** @type {null | ReturnType<typeof createTerminalWindow>} */
  let current = null;

  sys.registerApp({
    id: APP_ID,
    title: PRODUCT_NAME,
    icon: 'terminal',
    async open(args = {}) {
      await loadStyles();
      // Allow several terminals, but focus an existing one when opened with no args (desktop icon / Start menu).
      if (current && !current.win.closed && !args.command && args.cwd === undefined) {
        sys.wm.focus(current.win);
        return current.win;
      }
      const made = createTerminalWindow({
        sys,
        args,
        registry,
        onClosed: () => {
          if (current && current.win.closed) current = null;
        },
      });
      current = made;
      return made.win;
    },
  });

  sys.programExtras = [...(sys.programExtras ?? []), { id: APP_ID, title: PRODUCT_NAME, icon: 'terminal' }];
  sys.desktopExtras = [...(sys.desktopExtras ?? []), { name: PRODUCT_NAME, icon: 'terminal', id: APP_ID }];
  sys.refreshDesktop?.();

  // The clock the Terminal shows and measures with. The game replaces it with story time (`setClock`).
  let clock = () => Date.now();
  const api = {
    commands: registry,
    now: () => clock(),
    setClock(fn) {
      if (typeof fn === 'function') clock = fn;
    },
    open: args => sys.open(APP_ID, args),
    get openWindows() {
      return sys.wm.list().filter(w => w.appId === APP_ID).length;
    },
  };
  sys.terminal = api;
  return api;
}
