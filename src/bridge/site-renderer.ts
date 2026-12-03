/**
 * Keeps the placeholder site's page files in step with the web root (stage1 plot steps 2 and 13). It runs once at
 * start and again on every change of the virtual disk, writes a page only when its content differs (so its own writes
 * do not loop), and reports the site's status, so the game can record "features disabled".
 *
 * STAND-IN, with `src/game/stage1/site-render.ts`: the author's site replaces both. Only src/bridge/ touches the
 * desktop's disk object.
 */
import { renderSite, siteStatus, type SiteStatus } from '../game/stage1/site-render';

interface Vfs extends EventTarget {
  exists(path: string): boolean;
  read(path: string): string | null;
  write(path: string, content: string): unknown;
}

export interface SiteRenderer {
  /** Render now. */
  refresh(): SiteStatus;
  dispose(): void;
}

const vol = (posix: string) => `C:${posix}`;

/** Whether the file behind a local Browser address (`C:/...`, `c:\\...`, `file:///C:/...`) is on the disk. Other addresses count as there. */
export function localPageExists(vfs: Pick<Vfs, 'exists'>, url: string): boolean {
  const path = url.trim().replace(/^file:\/*/i, '');
  if (!/^[a-z]:[\\/]/i.test(path)) return true;
  return vfs.exists(path.replaceAll('\\', '/'));
}

export function startSiteRenderer(deps: { vfs: Vfs; onStatus?: (status: SiteStatus) => void }): SiteRenderer {
  const { vfs } = deps;
  let busy = false;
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
    if (busy) return last ?? siteStatus(input);
    busy = true;
    try {
      // The pages exist only while the web root does: a site with no web folder shows nothing.
      if (vfs.exists(vol('/var/www/html'))) {
        for (const [path, html] of Object.entries(renderSite(input))) {
          if (input.read(path) !== html) {
            try {
              vfs.write(vol(path), html);
            } catch {
              // The folder went away between the check and the write; the next change renders again.
            }
          }
        }
      }
    } finally {
      busy = false;
    }
    const status = siteStatus(input);
    if (!last || last.featuresBroken !== status.featuresBroken || last.featuresDisabled !== status.featuresDisabled || last.pluginInstalled !== status.pluginInstalled) {
      last = status;
      deps.onStatus?.(status);
    }
    return status;
  }

  const onChange = () => {
    if (!busy) refresh();
  };
  vfs.addEventListener('change', onChange);
  refresh();
  return {
    refresh,
    dispose: () => vfs.removeEventListener('change', onChange),
  };
}
