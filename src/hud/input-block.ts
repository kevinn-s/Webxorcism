/**
 * The input block and the QTA prompt (stage1 Req 7.3, 7.4 and 8). Inside `#screen`, above the desktop, it swallows
 * every pointer event over the screen, and every key but one: the QTA key is reported to `onKey` (down and up),
 * all others are cancelled. Keys are watched on the page and on the desktop iframe's own document, because a key
 * pressed while focus is inside the iframe never reaches the page.
 *
 * The text comes from the caller (string table). Its look is a skin slot, like the banner: `data-slot="qta-skin"`.
 */
import './input-block.css';

export interface InputBlock {
  /** Block input and show the prompt. */
  show(): void;
  /** 0 to 1. */
  setProgress(progress: number): void;
  /** The screen goes dark. Input stays blocked. */
  powerOff(): void;
  isShown(): boolean;
  dispose(): void;
}

export function mountInputBlock(deps: {
  screen: HTMLElement;
  /** The desktop iframe, for its key events and so that focus can be taken from it. */
  osFrame: HTMLIFrameElement;
  /** The prompt line, already formatted. */
  prompt: string;
  /** `KeyboardEvent.key` of the QTA key. */
  qtaKey: string;
  onKey(down: boolean, key: string): void;
}): InputBlock {
  const root = document.createElement('div');
  root.id = 'fx-input';
  root.tabIndex = -1;
  root.setAttribute('aria-hidden', 'true');

  const box = document.createElement('div');
  box.className = 'qta';
  box.setAttribute('data-slot', 'qta-skin');
  const line = document.createElement('p');
  line.textContent = deps.prompt;
  const bar = document.createElement('div');
  bar.className = 'bar';
  const fill = document.createElement('div');
  fill.className = 'fill';
  bar.append(fill);
  box.append(line, bar);
  root.append(box);
  deps.screen.append(root);

  // Pointer: swallow everything over the glass.
  const stopPointer = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const pointerEvents = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart'] as const;
  for (const name of pointerEvents) root.addEventListener(name, stopPointer);

  let shown = false;
  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (!shown) return;
    // Every key is cancelled while the block is up, the QTA key included: it is reported, not delivered.
    e.preventDefault();
    e.stopPropagation();
    if (e.key === deps.qtaKey && !(down && e.repeat)) deps.onKey(down, e.key);
  };
  const down = onKey(true);
  const up = onKey(false);
  const targets: EventTarget[] = [window];
  const attachFrame = () => {
    const doc = deps.osFrame.contentDocument;
    if (doc) targets.push(doc);
    for (const t of targets) {
      t.addEventListener('keydown', down as EventListener, true);
      t.addEventListener('keyup', up as EventListener, true);
    }
  };

  return {
    show() {
      if (shown) return;
      shown = true;
      root.classList.add('on');
      attachFrame();
      // Take focus from the desktop so typing goes nowhere.
      deps.osFrame.blur();
      root.focus({ preventScroll: true });
    },
    setProgress(progress) {
      const p = Math.max(0, Math.min(1, progress));
      fill.style.width = `${Math.round(p * 100)}%`;
      box.classList.toggle('holding', p > 0);
    },
    powerOff() {
      root.classList.add('on', 'off');
      shown = true;
    },
    isShown: () => shown,
    dispose() {
      for (const t of targets) {
        t.removeEventListener('keydown', down as EventListener, true);
        t.removeEventListener('keyup', up as EventListener, true);
      }
      root.remove();
    },
  };
}
