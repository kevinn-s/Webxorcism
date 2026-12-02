/**
 * What the haunting does to the desktop document (stage1 Req 7.1 and 7.2): the Start button and Shut Down vanish,
 * and the wiper eats the desktop in steps. Only src/bridge/ touches the desktop's DOM and host object.
 *
 * Everything here is cosmetic and one-way. The wiper's real effect is the sim `damage/apply` action, which the
 * runtime dispatches; this file draws it. Text goes in with textContent.
 */
import { garble, iconGone, tearFor, wipeProgress } from '../game/stage1/wipe';

export interface LockoutHost {
  shutdown?: () => unknown;
  settings?: { set(key: string, value: unknown): unknown };
}

export interface DesktopControl {
  hideStart(): void;
  hideShutdown(): void;
  wipeStep(step: number, of: number): void;
}

/** The text nodes of an element that hold visible text, so garbling keeps the element structure. */
function textNodesOf(root: Element): Text[] {
  const out: Text[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n.nodeValue ?? '').trim()) out.push(n as Text);
  return out;
}

export function createDesktopControl(sys: LockoutHost, doc: Document, seed = 1): DesktopControl {
  const originals = new WeakMap<Text, string>();
  const garbleNode = (node: Text, amount: number, salt: number) => {
    if (!originals.has(node)) originals.set(node, node.nodeValue ?? '');
    node.nodeValue = garble(originals.get(node)!, amount, seed * 977 + salt);
  };

  return {
    hideStart() {
      const start = doc.querySelector<HTMLElement>('#start-button');
      if (start) start.style.display = 'none';
      // A menu that is already open closes with it.
      doc.querySelector('#menu-layer')?.replaceChildren();
    },

    hideShutdown() {
      // The Start menu's Shut Down entry and any other caller go through `sys.shutdown`; make it do nothing.
      sys.shutdown = async () => undefined;
    },

    wipeStep(step, of) {
      const progress = wipeProgress(step, of);
      let salt = 0;
      const eat = (root: ParentNode, selector: string, amount: number) => {
        for (const el of root.querySelectorAll(selector)) for (const node of textNodesOf(el)) garbleNode(node, amount, (salt += 1));
      };
      eat(doc, '.desktop-icon', progress);
      eat(doc, '#task-buttons .task-button', progress);
      eat(doc, '.window-title', progress * 0.9);
      eat(doc, '#tray-clock', progress);

      doc.querySelectorAll<HTMLElement>('.desktop-icon').forEach((icon, i) => {
        icon.style.opacity = iconGone(progress, seed * 131 + i) ? '0' : '';
      });
      doc.querySelectorAll<HTMLElement>('.window').forEach((win, i) => {
        const t = tearFor(progress, seed * 313 + i);
        win.style.transform = t.skew || t.shift ? `translateX(${t.shift}px) skewX(${t.skew}deg)` : '';
      });
      // The last step wipes the wallpaper as well.
      if (progress >= 1 && sys.settings) {
        sys.settings.set('wallpaperImage', null);
        sys.settings.set('wallpaperPattern', 'none');
        sys.settings.set('wallpaperColor', '#000000');
      }
    },
  };
}
