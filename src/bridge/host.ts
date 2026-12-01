/**
 * Reaching the vendored desktop inside the scene iframe. Upstream sets `document.body.dataset.ready = 'true'`
 * at the end of `boot()` (vendor/win98/main.js) and exposes its host object as `window.win98`.
 */
export type DesktopSys = Record<string, unknown>;

/** Call `onReady(sys)` once per desktop document load, after upstream marks itself ready. */
export function whenDesktopReady(frame: HTMLIFrameElement, onReady: (sys: DesktopSys, win: Window) => void): () => void {
  let observer: MutationObserver | null = null;

  const check = (): boolean => {
    const win = frame.contentWindow as (Window & { win98?: DesktopSys }) | null;
    const doc = frame.contentDocument;
    if (!win || !doc?.body || doc.body.dataset.ready !== 'true' || !win.win98) return false;
    observer?.disconnect();
    observer = null;
    onReady(win.win98, win);
    return true;
  };

  const attach = () => {
    observer?.disconnect();
    observer = null;
    if (check()) return;
    const body = frame.contentDocument?.body;
    if (!body) return;
    observer = new MutationObserver(() => void check());
    observer.observe(body, { attributes: true, attributeFilter: ['data-ready'] });
  };

  frame.addEventListener('load', attach);
  attach();
  return () => {
    frame.removeEventListener('load', attach);
    observer?.disconnect();
  };
}
