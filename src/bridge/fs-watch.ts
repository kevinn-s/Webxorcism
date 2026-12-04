/**
 * Reports whether the paths the objectives care about exist on the desktop's disk (`GameState.game.watch`), on
 * start and after every change to the disk. An objective reads these facts through the `watch` selector and never
 * touches the disk itself. Only src/bridge/ touches the desktop's disk object.
 *
 * Paths are Terminal (POSIX) paths: `/var/www/html/hello.php`, or `/mnt/e/Recovered/x.txt` for another drive.
 */
import type { FsFact, GameState } from '../core/game-state';
import type { Store } from '../core/store';

interface Vfs extends EventTarget {
  exists(path: string): boolean;
}

/** `/mnt/e/Recovered` becomes `E:/Recovered`; every other path is on C:. */
export function volumeOfPosix(path: string): string {
  const m = /^\/mnt\/([a-z])(\/.*)?$/i.exec(path);
  return m ? `${m[1]!.toUpperCase()}:${m[2] ?? '/'}` : `C:${path}`;
}

export interface FsWatch {
  refresh(): void;
  dispose(): void;
}

export function startFsWatch(deps: { vfs: Vfs; store: Store<GameState>; paths: readonly string[] }): FsWatch {
  const paths = [...new Set(deps.paths)];
  const exists = (path: string): boolean => {
    try {
      return deps.vfs.exists(volumeOfPosix(path));
    } catch {
      // A drive that is not mounted has no such file.
      return false;
    }
  };
  let queued = false;
  function refresh(): void {
    queued = false;
    const current = deps.store.getState().game.watch;
    let next: Record<string, FsFact> | null = null;
    for (const path of paths) {
      const here = exists(path);
      if (current[path]?.exists === here) continue;
      next ??= { ...current };
      next[path] = { exists: here };
    }
    if (next) {
      const watch = next;
      deps.store.update((s) => ({ ...s, game: { ...s.game, watch } }));
    }
  }
  // The disk can announce many changes at once (a recursive delete); one read per turn is enough.
  const onChange = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(refresh);
  };
  deps.vfs.addEventListener('change', onChange);
  // A stage jump replaces the game slice (and the watch facts) when it starts, so look again then.
  const unsubscribe = deps.store.subscribe((state, prev) => {
    if (state.game.watch !== prev.game.watch && Object.keys(state.game.watch).length === 0) onChange();
  });
  refresh();
  return {
    refresh,
    dispose() {
      deps.vfs.removeEventListener('change', onChange);
      unsubscribe();
    },
  };
}
