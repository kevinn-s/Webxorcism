/**
 * The hosts file is a file on the desktop's disk and a list in the sim (`sim.hosts`, which `er-8` reads). Whenever
 * the file's text changes, the sim is told (`hosts/set-from-text`), so cleaning the file in Notepad or the Terminal
 * is what removes the poisoned lines. Only src/bridge/ touches the desktop's disk object.
 */
import type { SimKernel } from '../core/sim/kernel';

interface Vfs extends EventTarget {
  read(path: string): string | null;
}

export interface HostsWatch {
  refresh(): void;
  dispose(): void;
}

export function startHostsWatch(deps: { vfs: Vfs; kernel: SimKernel; path: string }): HostsWatch {
  const read = (): string | null => {
    try {
      return deps.vfs.read(deps.path);
    } catch {
      return null;
    }
  };
  // What the sim already holds is the file as it was when the game started; only a later change is news.
  let last = read();
  function refresh(): void {
    const now = read();
    if (now === null || now === last) return;
    const first = last === null;
    last = now;
    // The file appearing (the game writing it at the start) is not an edit.
    if (first) return;
    deps.kernel.step({ t: 'hosts/set-from-text', text: now });
  }
  const onChange = () => refresh();
  deps.vfs.addEventListener('change', onChange);
  return { refresh, dispose: () => deps.vfs.removeEventListener('change', onChange) };
}
