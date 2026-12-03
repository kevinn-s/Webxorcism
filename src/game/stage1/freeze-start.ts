/**
 * The browser freeze (stage1 Req 1): when the Browser loads the site while it is still modified, the Browser hangs
 * 4 to 8 seconds later and only End Task in the Task Manager clears it. Loading the site again hangs it again.
 *
 * It listens to `browser:navigate` on `sys.events` (vendor patch P-04), which carries the address and the window.
 */
import { freezeWindow, isFrozen, type FreezableWindow } from '../../bridge/freeze';
import type { GameState } from '../../core/game-state';
import type { Store } from '../../core/store';
import { HORROR_SEEN_FLAG, freezeDelay, isHorrorUrl, siteIsModified } from './site';

export interface FreezeHost {
  events: EventTarget;
  wm: { list(): FreezableWindow[] };
}

export interface FreezeWatch {
  /** Pending freezes (a page loaded, the hang not yet happened). */
  pending(): number;
  dispose(): void;
}

export function startFreezeWatch(deps: {
  sys: FreezeHost;
  store: Store<GameState>;
  timers: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
  /** Whether the page behind a local address exists. Without it every horror address counts as loaded. */
  pageExists?: (url: string) => boolean;
  seed?: number;
}): FreezeWatch {
  const seed = deps.seed ?? 1;
  const timers = new Map<string, unknown>();
  let loads = 0;

  const cancel = (windowId: string) => {
    const handle = timers.get(windowId);
    if (handle !== undefined) deps.timers.clear(handle);
    timers.delete(windowId);
  };

  const onNavigate = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail as { url?: unknown; windowId?: unknown } | null;
    if (!detail || typeof detail.url !== 'string' || typeof detail.windowId !== 'string') return;
    const { url, windowId } = detail;
    // A new page in the same window replaces the old one, so a hang that was waiting for the old page is cancelled.
    cancel(windowId);
    if (!isHorrorUrl(url) || !siteIsModified(deps.store.getState().flags)) return;
    // A page that is not on the disk shows the Browser's own error, not the horror page.
    if (deps.pageExists && !deps.pageExists(url)) return;
    deps.store.update((s) => (s.flags[HORROR_SEEN_FLAG] === true ? s : { ...s, flags: { ...s.flags, [HORROR_SEEN_FLAG]: true } }));
    const delay = freezeDelay(seed, loads++);
    timers.set(
      windowId,
      deps.timers.set(() => {
        timers.delete(windowId);
        const win = deps.sys.wm.list().find((w) => w.id === windowId);
        if (win && !win.closed && !isFrozen(win)) freezeWindow(win);
      }, delay),
    );
  };

  deps.sys.events.addEventListener('browser:navigate', onNavigate);
  return {
    pending: () => timers.size,
    dispose() {
      deps.sys.events.removeEventListener('browser:navigate', onNavigate);
      for (const id of [...timers.keys()]) cancel(id);
    },
  };
}
