/**
 * Making a desktop window "Not Responding" (stage1 Req 1.1 to 1.3, 1.5). Only src/bridge/ changes windows.
 *
 * A frozen window gets a veil over its content that swallows the pointer, ignores the keyboard, shows "(Not
 * Responding)" in its title, and refuses every ordinary close (the title-bar button, the system menu, Alt+F4) by
 * answering `onBeforeClose` with false. The Task Manager closes it with `force`, which skips that answer. The
 * window does not repaint or stop on its own; the veil is what makes it read as hung.
 */

export interface FreezableWindow {
  readonly id: string;
  readonly el: HTMLElement;
  readonly closed: boolean;
  title: string;
  /** Set while frozen. The Task Manager reads it. */
  notResponding?: boolean;
  onBeforeClose: (() => unknown) | null;
  setTitle(title: string): void;
}

export const SUFFIX = ' (Not Responding)';
const STYLE_ID = 'fx-not-responding-style';

interface Saved {
  readonly title: string;
  readonly onBeforeClose: (() => unknown) | null;
  readonly veil: HTMLElement;
  readonly stop: (e: Event) => void;
}
const frozen = new WeakMap<FreezableWindow, Saved>();

function ensureStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.window.not-responding .nr-veil { position: absolute; left: 0; right: 0; bottom: 0; top: 26px; z-index: 50; cursor: wait; background: transparent; }
.window.not-responding .window-title { opacity: 0.85; }
`;
  doc.head.append(style);
}

export const isFrozen = (win: FreezableWindow) => frozen.has(win);

export function freezeWindow(win: FreezableWindow): void {
  if (win.closed || frozen.has(win)) return;
  const doc = win.el.ownerDocument;
  ensureStyle(doc);
  const veil = doc.createElement('div');
  veil.className = 'nr-veil';
  veil.setAttribute('aria-hidden', 'true');
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const saved: Saved = { title: win.title, onBeforeClose: win.onBeforeClose, veil, stop };
  frozen.set(win, saved);

  win.el.append(veil);
  win.el.classList.add('not-responding');
  win.el.setAttribute('aria-busy', 'true');
  // The window ignores the keyboard: cancel keys before they reach its content.
  win.el.addEventListener('keydown', stop, true);
  win.el.addEventListener('keypress', stop, true);
  const active = doc.activeElement as HTMLElement | null;
  if (active && win.el.contains(active)) active.blur();

  win.notResponding = true;
  win.onBeforeClose = async () => false;
  win.setTitle(saved.title + SUFFIX);
}

/** Undo `freezeWindow`. The Task Manager does not call this (it closes the window); the tests and a future repair do. */
export function unfreezeWindow(win: FreezableWindow): void {
  const saved = frozen.get(win);
  if (!saved) return;
  frozen.delete(win);
  saved.veil.remove();
  win.el.classList.remove('not-responding');
  win.el.removeAttribute('aria-busy');
  win.el.removeEventListener('keydown', saved.stop, true);
  win.el.removeEventListener('keypress', saved.stop, true);
  win.notResponding = false;
  win.onBeforeClose = saved.onBeforeClose;
  if (!win.closed) win.setTitle(saved.title);
}
