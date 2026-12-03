/**
 * The boot screens (webxorcism-boot), inside `#screen` over the desktop: the dark screen with the key legend, the
 * F8 prompt, the distorted and the clean logo (the author's art), the black hang with the hold bar, and the Advanced
 * Options menu in white-on-black console text of the era. All text goes in with textContent.
 *
 * While a boot screen is up it swallows the pointer over the screen and every key; the boot keys are reported to
 * `onKey`. Keys are watched on the page and on the desktop's own document (re-attached when the desktop reloads).
 */
import { BOOT_MENU, type BootScreen } from '../core/boot';
import type { BootView } from '../game/boot/boot-runtime';
import './boot-screen.css';

export interface BootScreenText {
  f8Prompt: string;
  menuTitle: string;
  menuSelect: string;
  menuItems: readonly string[];
  menuHelp: string;
  menuEnter: string;
  keysLanUnplug: string;
  keysLanPlug: string;
  keysPowerOn: string;
  keysPowerHold: string;
  lanPlugged: string;
  lanUnplugged: string;
  noticeLanPlugged: string;
}

export interface BootScreenHandle {
  render(view: BootView | null): void;
  /** The screen shown now, for tests. */
  shown(): BootScreen | null;
  dispose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function mountBootScreen(deps: {
  screen: HTMLElement;
  osFrame: HTMLIFrameElement;
  images: { normal: string; cursed: string };
  text: BootScreenText;
  isBootKey(key: string): boolean;
  onKey(key: string, down: boolean, repeat: boolean): void;
}): BootScreenHandle {
  const { text } = deps;
  const root = el('div');
  root.id = 'fx-boot';
  root.tabIndex = -1;
  root.setAttribute('aria-live', 'polite');

  const logo = el('img', 'boot-logo');
  logo.alt = '';
  logo.draggable = false;
  const prompt = el('p', 'boot-f8', text.f8Prompt);

  const menu = el('div', 'boot-menu');
  const menuTitle = el('p', 'boot-menu-title', text.menuTitle);
  const menuSelect = el('p', '', text.menuSelect);
  const list = el('ul');
  const rows = text.menuItems.map((label) => {
    const li = el('li', '', label);
    list.append(li);
    return li;
  });
  const menuHelp = el('p', 'boot-menu-help', text.menuHelp);
  const menuEnter = el('p', 'boot-menu-help', text.menuEnter);
  menu.append(menuTitle, menuSelect, list, menuHelp, menuEnter);

  const legend = el('div', 'boot-legend');
  const lanLine = el('p', 'boot-lan');
  const keysLine = el('p', 'boot-keys');
  const notice = el('p', 'boot-notice');
  const bar = el('div', 'boot-bar');
  const fill = el('div', 'boot-fill');
  bar.append(fill);
  legend.append(lanLine, keysLine, bar, notice);

  root.append(logo, prompt, menu, legend);
  deps.screen.append(root);

  // ---- input
  let shown: BootScreen | null = null;
  const stopPointer = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart'] as const) root.addEventListener(name, stopPointer);
  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (!shown) return;
    e.preventDefault();
    e.stopPropagation();
    if (deps.isBootKey(e.key)) deps.onKey(e.key, down, e.repeat);
  };
  const keydown = onKey(true) as EventListener;
  const keyup = onKey(false) as EventListener;
  let frameDoc: Document | null = null;
  const attachFrame = () => {
    frameDoc?.removeEventListener('keydown', keydown, true);
    frameDoc?.removeEventListener('keyup', keyup, true);
    frameDoc = deps.osFrame.contentDocument;
    frameDoc?.addEventListener('keydown', keydown, true);
    frameDoc?.addEventListener('keyup', keyup, true);
  };
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('keyup', keyup, true);
  deps.osFrame.addEventListener('load', attachFrame);
  attachFrame();

  // ---- drawing
  const setLogo = (src: string | null) => {
    if (src === null) {
      logo.hidden = true;
      return;
    }
    if (logo.getAttribute('src') !== src) logo.src = src;
    logo.hidden = false;
  };

  function render(view: BootView | null): void {
    const screen = view?.state.screen ?? null;
    if (!view || !screen || screen === 'ready') {
      root.classList.remove('on');
      shown = null;
      return;
    }
    const first = shown === null;
    shown = screen;
    root.classList.add('on');
    root.dataset.screen = screen;
    if (first) {
      deps.osFrame.blur();
      root.focus({ preventScroll: true });
    }
    setLogo(screen === 'cursed-logo' ? deps.images.cursed : screen === 'safe-logo' ? deps.images.normal : null);
    prompt.hidden = screen !== 'f8-prompt';
    menu.hidden = screen !== 'menu';
    rows.forEach((row, i) => row.classList.toggle('selected', screen === 'menu' && i === view.state.menuIndex));

    // The legend: what the player can do on this screen.
    legend.hidden = screen !== 'off' && screen !== 'hang';
    lanLine.hidden = screen !== 'off';
    lanLine.textContent = view.lanPlugged ? text.lanPlugged : text.lanUnplugged;
    keysLine.textContent = screen === 'off' ? `${view.lanPlugged ? text.keysLanUnplug : text.keysLanPlug}     ${text.keysPowerOn}` : text.keysPowerHold;
    bar.hidden = screen !== 'hang';
    fill.style.width = `${Math.round(view.state.holdProgress * 100)}%`;
    notice.hidden = view.state.notice === null;
    notice.textContent = view.state.notice === 'lan-plugged' ? text.noticeLanPlugged : '';
  }

  return {
    render,
    shown: () => shown,
    dispose() {
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('keyup', keyup, true);
      frameDoc?.removeEventListener('keydown', keydown, true);
      frameDoc?.removeEventListener('keyup', keyup, true);
      deps.osFrame.removeEventListener('load', attachFrame);
      root.remove();
    },
  };
}

export { BOOT_MENU };
