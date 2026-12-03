/**
 * Watches the web root on the desktop's disk and reports plot step 13's status (`siteStatus`) on start and whenever
 * it changes. Only src/bridge/ touches the desktop's disk object.
 */
import { siteStatus, type SiteStatus } from '../game/stage1/site-render';

interface Vfs extends EventTarget {
  exists(path: string): boolean;
  read(path: string): string | null;
}

export interface SiteWatch {
  /** Read the status now. */
  refresh(): SiteStatus;
  dispose(): void;
}

const vol = (posix: string) => `C:${posix}`;

export function startSiteWatch(deps: { vfs: Vfs; onStatus?: (status: SiteStatus) => void }): SiteWatch {
  const { vfs } = deps;
  let last: SiteStatus | null = null;
  const input = {
    exists: (p: string) => vfs.exists(vol(p)),
    read: (p: string) => {
      try {
        return vfs.read(vol(p));
      } catch {
        return null;
      }
    },
  };

  function refresh(): SiteStatus {
    const status = siteStatus(input);
    if (!last || last.featuresBroken !== status.featuresBroken || last.featuresDisabled !== status.featuresDisabled || last.pluginInstalled !== status.pluginInstalled) {
      last = status;
      deps.onStatus?.(status);
    }
    return status;
  }

  const onChange = () => void refresh();
  vfs.addEventListener('change', onChange);
  refresh();
  return { refresh, dispose: () => vfs.removeEventListener('change', onChange) };
}
