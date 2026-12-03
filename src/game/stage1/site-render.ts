/**
 * The placeholder website (plot Phase A, steps 2 and 13), as a pure function of the web root's files.
 *
 * STAND-IN: the author's real site (the WordPress site and its cursed version) replaces this module. Until then the
 * Browser opens these pages from the virtual disk. The vendored Browser shows local files in a sandbox with scripts
 * off and cannot follow links, so the pages are reached by typing their address, and the jump scares are CSS only.
 *
 * What the pages do:
 *  - `index.html`, `about.html` and `news.html` carry the injected horror and a jump scare a few seconds in.
 *  - `contact.html` and `shop.html` do not exist, so the Browser reports them missing (the 404s of step 2).
 *  - `gallery.html` uses the JSmol2WP plugin. While the plugin is installed it works. Once the plugin is removed
 *    and the template still calls it, the page shows a PHP fatal error (step 13). Once the call is also removed,
 *    the page is clean.
 *
 * The page files are written by `src/bridge/site-renderer.ts` whenever the web root changes.
 */
import { GALLERY_TEMPLATE, PLUGIN_DIR, WEB_ROOT } from './webroot';

export interface SiteInput {
  exists(posixPath: string): boolean;
  read(posixPath: string): string | null;
}

export interface SiteStatus {
  readonly pluginInstalled: boolean;
  readonly templateCallsPlugin: boolean;
  /** The gallery would show the fatal error: the plugin is gone and the template still calls it. */
  readonly featuresBroken: boolean;
  /** Step 13 is done: nothing on the site depends on the plugin any more. */
  readonly featuresDisabled: boolean;
}

export const PAGE_PATHS = {
  index: `${WEB_ROOT}/index.html`,
  about: `${WEB_ROOT}/about.html`,
  news: `${WEB_ROOT}/news.html`,
  gallery: `${WEB_ROOT}/gallery.html`,
} as const;

/** Pages the menu lists that do not exist. They are the site's 404s. */
export const MISSING_PAGES: readonly string[] = [`${WEB_ROOT}/contact.html`, `${WEB_ROOT}/shop.html`];

/** The text of the PHP error the gallery shows when the plugin is gone and its call is still in the template. */
export const GALLERY_ERROR = 'Fatal error: Uncaught Error: Call to undefined function jsmol_viewer() in /var/www/html/wp-content/themes/twentytwenty/templates/template-gallery.php:6';

export function siteStatus(input: SiteInput): SiteStatus {
  const pluginInstalled = input.exists(PLUGIN_DIR);
  const template = input.read(GALLERY_TEMPLATE) ?? '';
  const templateCallsPlugin = /\[jsmol\b|jsmol_viewer\s*\(/.test(template);
  return {
    pluginInstalled,
    templateCallsPlugin,
    featuresBroken: !pluginInstalled && templateCallsPlugin,
    featuresDisabled: !pluginInstalled && !templateCallsPlugin,
  };
}

const MENU = `<p class="menu">index.html &middot; about.html &middot; news.html &middot; gallery.html &middot; contact.html &middot; shop.html</p>`;

const STYLE = `
body{margin:0;padding:18px;background:#0b0b0b;color:#cfcfcf;font:15px/1.5 Georgia,serif}
h1{color:#b30000;font-weight:normal;letter-spacing:2px}
.menu{color:#777;font:12px monospace}
.err{background:#220000;border:1px solid #700;color:#f66;padding:8px;font:13px monospace}
.note{color:#777;font-size:12px}
@keyframes scare{0%{opacity:1}20%{opacity:0}40%{opacity:1}60%{opacity:0}80%{opacity:1}100%{opacity:0}}
.scare{position:fixed;left:0;top:0;right:0;bottom:0;background:#000;color:#d00;display:flex;align-items:center;justify-content:center;font:bold 56px monospace;letter-spacing:6px;opacity:0;pointer-events:none}
`;

function page(title: string, body: string, scare?: { text: string; afterSeconds: number }): string {
  const scareHtml = scare ? `<div class="scare" style="animation:scare 1.1s steps(1) ${scare.afterSeconds}s 1 forwards">${scare.text}</div>` : '';
  return `<!doctype html>\n<html><head><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style></head><body>${body}${scareHtml}</body></html>\n`;
}

/** The page files for the web root's current state, keyed by POSIX path. */
export function renderSite(input: SiteInput): Record<string, string> {
  const status = siteStatus(input);
  const gallery = status.featuresBroken
    ? `<h1>Gallery</h1>${MENU}<p class="err">${GALLERY_ERROR}</p><p class="note">Stack trace: #0 {main} thrown</p>`
    : status.templateCallsPlugin
      ? `<h1>Gallery</h1>${MENU}<p>Molecule viewer: loading model mol-3 ...</p><p class="note">JSmol2WP 1.07</p>`
      : `<h1>Gallery</h1>${MENU}<p>Photos from the office, 2003.</p>`;
  return {
    [PAGE_PATHS.index]: page('SeraSoft', `<h1>SERASOFT</h1>${MENU}<p>Welcome. The site is back.</p><p>we are still here</p>`, { text: 'I SEE YOU', afterSeconds: 3 }),
    [PAGE_PATHS.about]: page('About', `<h1>About us</h1>${MENU}<p>SeraSoft builds software for small offices.</p><p>you should not have looked</p>`, { text: 'BEHIND YOU', afterSeconds: 6 }),
    [PAGE_PATHS.news]: page('News', `<h1>News</h1>${MENU}<p>Nothing new today.</p><p>everything is new today</p>`, { text: 'LEAVE', afterSeconds: 2 }),
    [PAGE_PATHS.gallery]: page('Gallery', gallery),
  };
}
