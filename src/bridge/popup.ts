/**
 * Showing one error pop-up as a window of the desktop (stage1 Req 4.2). Only src/bridge/ creates desktop windows.
 * A pop-up is a small Win98 message window that is not modal and has no taskbar button, so a flood of them does
 * not lock the desktop and does not fill the taskbar. The text goes in with textContent.
 */
import type { PopupDef } from '../game/stage1/popups';

interface PopupWin {
  readonly body: HTMLElement;
  readonly closed: boolean;
  addCleanup(fn: () => void): void;
}
export interface PopupHost {
  wm: {
    create(options: Record<string, unknown>): PopupWin;
    close(win: PopupWin, options?: { force?: boolean }): Promise<boolean>;
    bounds?(): { width: number; height: number };
  };
}

const WIDTH = 380;
const HEIGHT = 150;

/**
 * Open a pop-up. `spot` is where, as fractions of the free area. `onClosed` runs once when it goes away, however
 * it was closed (OK, the title-bar button, or the Task Manager).
 */
export function showPopup(sys: PopupHost, popup: PopupDef, spot: { x: number; y: number }, onClosed: () => void): PopupWin {
  const area = sys.wm.bounds?.() ?? { width: 800, height: 560 };
  const x = Math.round(spot.x * Math.max(0, area.width - WIDTH));
  const y = Math.round(spot.y * Math.max(0, area.height - HEIGHT));
  const win = sys.wm.create({ title: popup.title, icon: 'windows', width: WIDTH, height: HEIGHT, resizable: false, taskbar: false, x, y });
  win.body.classList.add('dialog-body');

  const row = document.createElement('div');
  row.className = 'dialog-message';
  const glyph = document.createElement('span');
  glyph.className = `dialog-symbol ${popup.icon}`;
  glyph.textContent = popup.icon === 'error' ? '×' : '!';
  const text = document.createElement('p');
  text.textContent = popup.text;
  row.append(glyph, text);

  const footer = document.createElement('div');
  footer.className = 'dialog-buttons';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'OK';
  ok.addEventListener('click', () => void sys.wm.close(win, { force: true }));
  footer.append(ok);
  win.body.append(row, footer);

  win.addCleanup(onClosed);
  return win;
}
