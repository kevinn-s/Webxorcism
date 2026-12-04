/**
 * Puts the construction site in the Browser (`sys.browserRoute`, vendor patch P-07). Only src/bridge/ touches the
 * desktop's host object. The decisions are in `src/game/stage1/website.ts`; this file fetches the author's page,
 * records the turn to the cursed site in the save, and answers the Browser.
 */
import type { GameState } from '../core/game-state';
import type { Store } from '../core/store';
import { SITE_CURSED_FLAG, cursedPage, notFoundPage, preparePage, routeSite } from '../game/stage1/website';

export interface RouteHost {
  browserRoute?: (url: string) => Promise<{ html: string; title: string } | null>;
}

export interface Website {
  /** Whether this address shows the cursed page right now. */
  isHorror(url: string): boolean;
  dispose(): void;
}

export function installWebsite(deps: {
  sys: RouteHost;
  store: Store<GameState>;
  /** Where the site is served, ending in `/`: the folder that holds `normal/` and `cursed/`. */
  siteBase: string;
  fetchText?: (url: string) => Promise<string>;
  /** Whether the site has been recovered: Stage 2's recovery is done and the web server runs. */
  recovered?: () => boolean;
  /** Called once each time a page of the recovered site is served, with its name (`index`, `about`, ...). */
  onRecoveredPage?: (page: string) => void;
}): Website {
  const fetchText = deps.fetchText ?? (async (url: string) => {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  });
  const normalBase = new URL('normal/', deps.siteBase).href;
  const cursedImage = new URL('cursed/index.png', deps.siteBase).href;
  const pages = new Map<string, Promise<string>>();

  const state = () => {
    const flags = deps.store.getState().flags;
    return { cursed: flags[SITE_CURSED_FLAG] === true, stageOver: flags['stage1:complete'] === true, recovered: deps.recovered?.() === true };
  };

  async function route(url: string): Promise<{ html: string; title: string } | null> {
    const r = routeSite(url, state());
    if (!r) return null;
    if (r.kind === 'not-found') return notFoundPage(r.path);
    if (r.kind === 'cursed') {
      if (r.becameCursed) deps.store.update((s) => (s.flags[SITE_CURSED_FLAG] === true ? s : { ...s, flags: { ...s.flags, [SITE_CURSED_FLAG]: true } }));
      return cursedPage(cursedImage);
    }
    const file = r.page === 'index' ? 'index.html' : `${r.page}.html`;
    if (!pages.has(file)) {
      pages.set(
        file,
        fetchText(new URL(file, normalBase).href).catch((e) => {
          pages.delete(file); // try again next time
          throw e;
        }),
      );
    }
    try {
      const html = await pages.get(file)!;
      if (state().recovered) deps.onRecoveredPage?.(r.page);
      const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() || 'Centaury';
      return { html: preparePage(html, normalBase), title };
    } catch {
      // The site is not in this checkout or the server is down: the Browser shows its own error page instead.
      return null;
    }
  }

  const previous = deps.sys.browserRoute;
  deps.sys.browserRoute = route;
  return {
    isHorror: (url) => routeSite(url, state())?.kind === 'cursed',
    dispose() {
      if (deps.sys.browserRoute === route) deps.sys.browserRoute = previous;
    },
  };
}
