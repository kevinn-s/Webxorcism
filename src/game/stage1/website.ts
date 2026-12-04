/**
 * The construction company's website in the Browser (plot Phase A, step 2, and the turn into the haunting).
 * The author's pages are in `assets/website/normal/`, the corrupted main page in `assets/website/cursed/index.png`.
 *
 * Routing at the story's address (`SITE`):
 *  - the main page (`/`, `/index.html`) is the normal page until the site is cursed, then the cursed page;
 *  - `services.html` and `gallery.html` (with any `#section`) curse the site and show the cursed main page;
 *  - every other page (`about.html`, `blog.html`, `contact.html`, anything else) is the server's 404.
 * Once cursed, the site stays cursed (decision S1-3: the virus rewrote the page). Cursing happens in Stage 1 only;
 * after Stage 1 the two pages answer 404 like the others.
 *
 * Everything here is pure: the bridge (`src/bridge/website.ts`) fetches the files and feeds the browser.
 */
import { SITE } from '../../../apps/story/constants.js';

/** The flag that records the turn. Saved, so the site stays cursed after a reload. */
export const SITE_CURSED_FLAG = 'stage1:site-cursed';

export type Route =
  | { readonly kind: 'normal'; readonly page: string }
  | { readonly kind: 'cursed'; readonly becameCursed: boolean }
  | { readonly kind: 'not-found'; readonly path: string };

const SITE_HOST = new URL(SITE).hostname.replace(/^www\./, '');
const CURSING_PAGES = new Set(['services.html', 'gallery.html']);
/** The pages that answer once the site has been recovered (Stage 2 end): every page of the author's menu. */
export const RECOVERED_PAGES: readonly string[] = ['about', 'services', 'gallery', 'blog', 'contact'];

/** Whether `url` is on the site, with or without `www.`, over http or https. */
export function isSiteUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.replace(/^www\./, '').toLowerCase() === SITE_HOST.toLowerCase();
  } catch {
    return false;
  }
}

export interface RouteState {
  readonly cursed: boolean;
  /** Stage 1 is over: nothing curses the site any more. */
  readonly stageOver: boolean;
  /** Stage 2 is done: the site is back from the backup, nothing is cursed and every page answers. */
  readonly recovered?: boolean;
}

/** Where an address on the site goes. Returns null for an address that is not on the site. */
export function routeSite(url: string, state: RouteState): Route | null {
  if (!isSiteUrl(url)) return null;
  const path = new URL(url).pathname;
  const page = path.replace(/^\/+/, '').toLowerCase();
  if (state.recovered) {
    if (page === '' || page === 'index.html' || page === 'index.htm') return { kind: 'normal', page: 'index' };
    const named = RECOVERED_PAGES.find((p) => page === `${p}.html`);
    return named ? { kind: 'normal', page: named } : { kind: 'not-found', path };
  }
  if (page === '' || page === 'index.html' || page === 'index.htm') return state.cursed ? { kind: 'cursed', becameCursed: false } : { kind: 'normal', page: 'index' };
  if (CURSING_PAGES.has(page)) {
    if (state.cursed) return { kind: 'cursed', becameCursed: false };
    if (!state.stageOver) return { kind: 'cursed', becameCursed: true };
  }
  return { kind: 'not-found', path };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The server's 404, as an Apache server of the time writes it. */
export function notFoundPage(path: string): { html: string; title: string } {
  const host = new URL(SITE).hostname;
  return {
    title: '404 Not Found',
    html: `<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML 2.0//EN">
<html><head><title>404 Not Found</title></head><body>
<h1>Not Found</h1>
<p>The requested URL ${escapeHtml(path)} was not found on this server.</p>
<hr>
<address>Apache/2.0.48 (Sera) Server at ${escapeHtml(host)} Port 80</address>
</body></html>
`,
  };
}

/**
 * The script added to the author's page. The page runs in a sandbox with no access to the desktop, so a link
 * cannot load by itself: the script stops it and asks the Browser for it instead (vendor patch P-07). It also
 * handles in-page `#section` links, drops `mailto:` links, turns `onclick="location.href='x'"` buttons into
 * links, and hides images that fail to load (the stock photos are not shipped).
 */
export const LINK_SCRIPT = `<script>
(function () {
  function ask(href) { parent.postMessage({ type: 'browser:link', href: href }, '*'); }
  document.addEventListener('click', function (event) {
    var el = event.target;
    while (el && el !== document && !(el.getAttribute && (el.hasAttribute('href') || el.hasAttribute('data-nav-href')))) el = el.parentNode;
    if (!el || el === document) return;
    var href = el.getAttribute('data-nav-href') || el.getAttribute('href') || '';
    event.preventDefault();
    if (/^(mailto:|javascript:)/i.test(href)) return;
    if (href.charAt(0) === '#') {
      var target = href.length > 1 && document.getElementById(href.slice(1));
      if (target) target.scrollIntoView();
      return;
    }
    ask(href);
  }, true);
  document.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'IMG') event.target.style.visibility = 'hidden';
  }, true);
})();
</script>`;

/**
 * Images the site refers to but the game does not ship: the stock photos (the author's decision, 3 Dec). Their
 * `src` is dropped so the Browser does not ask for them, and they keep their size, so the layout does not move.
 * Remove this when the photos are added to `assets/website/normal/images/photos/`.
 */
export const UNSHIPPED_IMAGES = /^images\/photos\//;

/** The author's page, ready for the Browser: resources load from the served folder, and links come back to us. */
export function preparePage(html: string, baseHref: string, unshipped: RegExp = UNSHIPPED_IMAGES): string {
  const base = `<base href="${escapeHtml(baseHref)}">`;
  const images = html.replace(/<img\b([^>]*?)\ssrc\s*=\s*"([^"]*)"([^>]*)>/gi, (tag, before: string, src: string, after: string) =>
    unshipped.test(src) ? `<img${before} data-unshipped="${escapeHtml(src)}" style="visibility:hidden"${after}>` : tag,
  );
  // Buttons that set location.href would load the served file directly and skip the routing: make them links.
  const buttons = images.replace(/\sonclick\s*=\s*"\s*(?:window\.)?location\.href\s*=\s*'([^']*)'\s*;?\s*"/gi, (_, href: string) => ` data-nav-href="${escapeHtml(href)}"`);
  const withBase = /<head[^>]*>/i.test(buttons) ? buttons.replace(/<head[^>]*>/i, (h) => `${h}\n${base}`) : `${base}\n${buttons}`;
  return /<\/body>/i.test(withBase) ? withBase.replace(/<\/body>/i, `${LINK_SCRIPT}\n</body>`) : `${withBase}\n${LINK_SCRIPT}`;
}

/** The title the Browser shows for the cursed page. */
export const CURSED_TITLE = 'Centaury - Premium Construction 666666';

/**
 * The cursed main page: the author's picture, filling the width, with a jump scare a moment after it appears (a
 * white flash, the picture lunging at the viewer and shaking). `prefers-reduced-motion` keeps only a short dim.
 */
export function cursedPage(imageUrl: string): { html: string; title: string } {
  return {
    title: CURSED_TITLE,
    html: `<!doctype html>
<html><head><meta charset="utf-8"><title>${CURSED_TITLE}</title><style>
html,body{margin:0;padding:0;background:#000;overflow-x:hidden}
img{display:block;width:100%;height:auto;transform-origin:50% 35%;animation:lunge .9s 1.6s steps(9,end) 1 both}
.flash{position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;background:#fff;opacity:0;animation:flash .9s 1.6s linear 1 both}
@keyframes lunge{0%{transform:scale(1)}10%{transform:scale(1.5) translate(-2%,1%)}25%{transform:scale(1.45) translate(3%,-2%)}40%{transform:scale(1.5) translate(-3%,2%)}60%{transform:scale(1.2) translate(2%,0)}100%{transform:scale(1)}}
@keyframes flash{0%{opacity:0}4%{opacity:1;background:#fff}12%{opacity:.85;background:#900}30%{opacity:0}100%{opacity:0}}
@media (prefers-reduced-motion: reduce){img{animation:none}.flash{background:#000;animation:dim .6s 1.6s linear 1 both}@keyframes dim{0%{opacity:0}30%{opacity:.6}100%{opacity:0}}}
</style></head><body><img src="${escapeHtml(imageUrl)}" alt=""><div class="flash"></div></body></html>
`,
  };
}
