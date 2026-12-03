import { describe, expect, it } from 'vitest';
import { SUFFIX, freezeWindow, isFrozen, unfreezeWindow, type FreezableWindow } from '../../src/bridge/freeze';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createStore } from '../../src/core/store';
import { startFreezeWatch } from '../../src/game/stage1/freeze-start';
import { FREEZE_MAX_MS, FREEZE_MIN_MS, HORROR_SEEN_FLAG, SITE_FIXED_FLAG, freezeDelay, isHorrorUrl, siteIsModified } from '../../src/game/stage1/site';

/** Just enough of an element for the freeze code. */
function fakeEl() {
  const listeners = new Map<string, Set<unknown>>();
  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  const kids: any[] = [];
  const doc: any = {
    head: { append: (n: any) => ((doc.styles ??= []).push(n)) },
    getElementById: (id: string) => (doc.styles ?? []).find((s: any) => s.id === id) ?? null,
    createElement: (tag: string) => ({ tag, id: '', className: '', textContent: '', attrs: new Map(), setAttribute(k: string, v: string) { this.attrs.set(k, v); }, remove() { const i = kids.indexOf(this); if (i >= 0) kids.splice(i, 1); } }),
    activeElement: null,
  };
  const el: any = {
    ownerDocument: doc,
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), has: (c: string) => classes.has(c) },
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
    append: (n: any) => kids.push(n),
    contains: () => false,
    addEventListener: (name: string, fn: unknown) => (listeners.get(name) ?? listeners.set(name, new Set()).get(name)!).add(fn),
    removeEventListener: (name: string, fn: unknown) => listeners.get(name)?.delete(fn),
    classes, attrs, kids, listeners,
  };
  return el;
}

function fakeWindow(id: string, title = 'Page - Microsoft Internet Explorer') {
  const win: any = {
    id, el: fakeEl(), closed: false, title, onBeforeClose: null, notResponding: undefined,
    setTitle(t: string) { win.title = t; },
  };
  return win as FreezableWindow & { el: any };
}

describe('freezeWindow', () => {
  it('marks the window, veils it, and refuses an ordinary close', async () => {
    const w = fakeWindow('w1');
    freezeWindow(w);
    expect(isFrozen(w)).toBe(true);
    expect(w.notResponding).toBe(true);
    expect(w.title).toBe(`Page - Microsoft Internet Explorer${SUFFIX}`);
    expect(w.el.classes.has('not-responding')).toBe(true);
    expect(w.el.kids).toHaveLength(1);
    expect(w.el.kids[0].className).toBe('nr-veil');
    expect(await w.onBeforeClose!()).toBe(false);
    expect(w.el.listeners.get('keydown')!.size).toBe(1);
  });

  it('keys are cancelled before they reach the window', () => {
    const w = fakeWindow('w1');
    freezeWindow(w);
    const handler = [...w.el.listeners.get('keydown')!][0] as (e: unknown) => void;
    const seen: string[] = [];
    handler({ preventDefault: () => seen.push('prevent'), stopPropagation: () => seen.push('stop') });
    expect(seen).toEqual(['prevent', 'stop']);
  });

  it('freezing twice changes nothing, and a closed window cannot be frozen', () => {
    const w = fakeWindow('w1');
    freezeWindow(w);
    freezeWindow(w);
    expect(w.el.kids).toHaveLength(1);
    expect(w.title.match(/Not Responding/g)).toHaveLength(1);
    const closed = fakeWindow('w2');
    (closed as any).closed = true;
    freezeWindow(closed);
    expect(isFrozen(closed)).toBe(false);
  });

  it('unfreeze puts everything back', () => {
    const original = async () => true;
    const w = fakeWindow('w1');
    w.onBeforeClose = original;
    freezeWindow(w);
    unfreezeWindow(w);
    expect(isFrozen(w)).toBe(false);
    expect(w.notResponding).toBe(false);
    expect(w.title).toBe('Page - Microsoft Internet Explorer');
    expect(w.onBeforeClose).toBe(original);
    expect(w.el.kids).toHaveLength(0);
    expect(w.el.classes.has('not-responding')).toBe(false);
    expect(w.el.listeners.get('keydown')!.size).toBe(0);
  });
});

describe('the site and the delay', () => {
  it('recognises the horror pages of the placeholder site and nothing else', () => {
    for (const url of ['C:/var/www/html/index.html', 'c:\\var\\www\\html\\about.html', 'file:///C:/var/www/html/news.htm', 'http://sera-ws01/', 'https://www.sera-ws01:8080/x']) expect(isHorrorUrl(url), url).toBe(true);
    // the gallery shows an error, a missing page shows the Browser's own message, and other places are not the site
    for (const url of ['C:/var/www/html/gallery.html', 'C:/var/www/html/contact.html', 'about:home', 'https://www.wikipedia.org', 'C:/Users/op/page.html', 'C:/var/www/other/index.html']) expect(isHorrorUrl(url), url).toBe(false);
  });

  it('the delay is 4 to 8 seconds, seeded, and varies between loads', () => {
    const delays = Array.from({ length: 200 }, (_, n) => freezeDelay(1, n));
    for (const d of delays) {
      expect(d).toBeGreaterThanOrEqual(FREEZE_MIN_MS);
      expect(d).toBeLessThanOrEqual(FREEZE_MAX_MS);
    }
    expect(new Set(delays).size).toBeGreaterThan(50);
    expect(freezeDelay(1, 3)).toBe(freezeDelay(1, 3));
  });

  it('the site is modified until it is fixed or Stage 1 is over', () => {
    expect(siteIsModified({})).toBe(true);
    expect(siteIsModified({ [SITE_FIXED_FLAG]: true })).toBe(false);
    expect(siteIsModified({ 'stage1:complete': true })).toBe(false);
  });
});

describe('the freeze watch', () => {
  function setup(flags: Record<string, boolean> = {}) {
    const events = new EventTarget();
    const windows = [fakeWindow('w1'), fakeWindow('w2')];
    const store = createStore<GameState>({ ...defaultGameState(), flags }, { freeze: true });
    const queue: { fn: () => void; ms: number; id: number; live: boolean }[] = [];
    const timers = {
      set: (fn: () => void, ms: number) => {
        const t = { fn, ms, id: queue.length + 1, live: true };
        queue.push(t);
        return t.id;
      },
      clear: (h: unknown) => {
        const t = queue.find((q) => q.id === h);
        if (t) t.live = false;
      },
    };
    const watch = startFreezeWatch({ sys: { events, wm: { list: () => windows } }, store, timers });
    const navigate = (url: unknown, windowId: unknown = 'w1') => events.dispatchEvent(new CustomEvent('browser:navigate', { detail: { url, windowId } }));
    const fire = () => queue.filter((q) => q.live).forEach((q) => ((q.live = false), q.fn()));
    return { windows, store, queue, watch, navigate, fire, events };
  }

  it('the site loads, the flag is set, and the window hangs after the delay', () => {
    const t = setup();
    t.navigate('C:/var/www/html/index.html');
    expect(t.store.getState().flags[HORROR_SEEN_FLAG]).toBe(true);
    expect(t.watch.pending()).toBe(1);
    expect(t.queue[0]!.ms).toBeGreaterThanOrEqual(FREEZE_MIN_MS);
    expect(isFrozen(t.windows[0]!)).toBe(false);
    t.fire();
    expect(isFrozen(t.windows[0]!)).toBe(true);
    expect(isFrozen(t.windows[1]!)).toBe(false);
    expect(t.watch.pending()).toBe(0);
  });

  it('another page does not hang it, and leaving the site before the delay cancels the hang', () => {
    const t = setup();
    t.navigate('about:home');
    expect(t.watch.pending()).toBe(0);
    expect(t.store.getState().flags[HORROR_SEEN_FLAG]).toBeUndefined();
    t.navigate('C:/var/www/html/index.html');
    t.navigate('about:home');
    t.fire();
    expect(isFrozen(t.windows[0]!)).toBe(false);
  });

  it('a window closed before the delay is left alone, and loading the site again hangs the next window too', () => {
    const t = setup();
    t.navigate('C:/var/www/html/index.html', 'w1');
    (t.windows[0] as any).closed = true;
    t.fire();
    expect(isFrozen(t.windows[0]!)).toBe(false);
    t.navigate('C:/var/www/html/index.html', 'w2');
    t.fire();
    expect(isFrozen(t.windows[1]!)).toBe(true);
  });

  it('after the player closes the frozen window, opening and loading the site hangs it again (decision S1-3)', () => {
    const t = setup();
    t.navigate('C:/var/www/html/index.html', 'w1');
    t.fire();
    expect(isFrozen(t.windows[0]!)).toBe(true);
    t.windows[0] = fakeWindow('w3');
    t.navigate('C:/var/www/html/index.html', 'w3');
    t.fire();
    expect(isFrozen(t.windows[0]!)).toBe(true);
  });

  it('a horror address whose page is missing does not hang the Browser', () => {
    const events = new EventTarget();
    const window = fakeWindow('w1');
    const store = createStore<GameState>({ ...defaultGameState() }, { freeze: true });
    const queue: unknown[] = [];
    const watch = startFreezeWatch({ sys: { events, wm: { list: () => [window] } }, store, timers: { set: (fn) => queue.push(fn), clear: () => {} }, pageExists: () => false });
    events.dispatchEvent(new CustomEvent('browser:navigate', { detail: { url: 'C:/var/www/html/index.html', windowId: 'w1' } }));
    expect(watch.pending()).toBe(0);
    expect(store.getState().flags[HORROR_SEEN_FLAG]).toBeUndefined();
  });

  it('a fixed site, or a finished Stage 1, never hangs the Browser and sets no flag', () => {
    for (const flags of [{ [SITE_FIXED_FLAG]: true }, { 'stage1:complete': true }] as Record<string, boolean>[]) {
      const t = setup(flags);
      t.navigate('C:/var/www/html/index.html');
      expect(t.watch.pending()).toBe(0);
      expect(t.store.getState().flags[HORROR_SEEN_FLAG]).toBeUndefined();
    }
  });

  it('ignores events that are malformed, and stops listening when disposed', () => {
    const t = setup();
    t.navigate(42);
    t.navigate('C:/var/www/html/index.html', 7);
    t.events.dispatchEvent(new CustomEvent('browser:navigate', { detail: null }));
    expect(t.watch.pending()).toBe(0);
    t.watch.dispose();
    t.navigate('C:/var/www/html/index.html');
    expect(t.watch.pending()).toBe(0);
  });
});
