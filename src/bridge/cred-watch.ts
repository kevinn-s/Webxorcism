/**
 * Watches `wp-config.php` on the desktop's disk and records the discovery when the secret keys and the database
 * password have all been replaced (item rc-5). Only src/bridge/ touches the desktop's disk object.
 */
import { secretsRotated } from '../game/stage2/wp-config';

interface Vfs extends EventTarget {
  read(path: string): string | null;
}

export interface CredWatch {
  refresh(): boolean;
  dispose(): void;
}

export function startCredWatch(deps: { vfs: Vfs; path: string; original: string; onRotated: () => void }): CredWatch {
  let done = false;
  function refresh(): boolean {
    if (done) return true;
    let text: string | null = null;
    try {
      text = deps.vfs.read(deps.path);
    } catch {
      text = null;
    }
    if (!secretsRotated(text, deps.original)) return false;
    done = true;
    deps.onRotated();
    return true;
  }
  const onChange = () => void refresh();
  deps.vfs.addEventListener('change', onChange);
  return { refresh, dispose: () => deps.vfs.removeEventListener('change', onChange) };
}
