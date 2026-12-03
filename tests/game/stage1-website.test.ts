import { describe, expect, it } from 'vitest';
import { installWebsite } from '../../src/bridge/website';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createStore } from '../../src/core/store';
import { CURSED_TITLE, LINK_SCRIPT, SITE_CURSED_FLAG, cursedPage, isSiteUrl, notFoundPage, preparePage, routeSite } from '../../src/game/stage1/website';

const SITE = 'http://www.serasoft.local';
const at = (path: string) => `${SITE}${path}`;
const fresh = { cursed: false, stageOver: false };
const cursed = { cursed: true, stageOver: false };

describe('routeSite', () => {
  it('recognises the site with or without www, over http or https, and nothing else', () => {
    for (const url of [at('/'), 'http://serasoft.local/about.html', 'https://www.serasoft.local/x', 'http://WWW.SERASOFT.LOCAL/']) expect(isSiteUrl(url), url).toBe(true);
    for (const url of ['about:home', 'https://www.wikipedia.org', 'C:/var/www/html/index.html', 'file:///x', 'not a url', 'ftp://www.serasoft.local/']) expect(isSiteUrl(url), url).toBe(false);
    expect(routeSite('https://www.wikipedia.org', fresh)).toBeNull();
  });

  it('the main page is normal until the site is cursed, under any of its names', () => {
    for (const p of ['', '/', '/index.html', '/INDEX.HTML', '/index.htm']) {
      expect(routeSite(at(p), fresh), p).toEqual({ kind: 'normal', page: 'index' });
      expect(routeSite(at(p), cursed), p).toEqual({ kind: 'cursed', becameCursed: false });
    }
  });

  it('services and gallery curse the site, with any section anchor or query', () => {
    for (const p of ['/services.html', '/gallery.html', '/services.html#roofing', '/gallery.html?x=1', '/Services.html']) {
      expect(routeSite(at(p), fresh), p).toEqual({ kind: 'cursed', becameCursed: true });
      expect(routeSite(at(p), cursed), p).toEqual({ kind: 'cursed', becameCursed: false });
    }
  });

  it('about, blog, contact and anything else are 404, cursed or not', () => {
    for (const p of ['/about.html', '/blog.html', '/contact.html', '/nope.php', '/images/x.png', '/horror/index.html']) {
      for (const state of [fresh, cursed]) expect(routeSite(at(p), state), p).toEqual({ kind: 'not-found', path: p });
    }
  });

  it('after Stage 1 nothing curses the site: services and gallery are 404, a cursed site stays cursed', () => {
    const over = { cursed: false, stageOver: true };
    expect(routeSite(at('/services.html'), over)).toMatchObject({ kind: 'not-found' });
    expect(routeSite(at('/'), over)).toEqual({ kind: 'normal', page: 'index' });
    expect(routeSite(at('/'), { cursed: true, stageOver: true })).toMatchObject({ kind: 'cursed' });
  });
});

describe('the pages', () => {
  it('the 404 names the path, escaped, like Apache of the time', () => {
    const p = notFoundPage('/a<b>"c&.html');
    expect(p.title).toBe('404 Not Found');
    expect(p.html).toContain('<h1>Not Found</h1>');
    expect(p.html).toContain('The requested URL /a&lt;b&gt;&quot;c&amp;.html was not found on this server.');
    expect(p.html).toContain('Apache/2.0.48 (Sera) Server at www.serasoft.local Port 80');
    expect(p.html).not.toContain('<b>');
  });

  it('the cursed page shows the picture full width, with a delayed jump scare and a reduced-motion form', () => {
    const p = cursedPage('http://localhost/desktop/site/cursed/index.png');
    expect(p.title).toBe(CURSED_TITLE);
    expect(p.html).toContain('<img src="http://localhost/desktop/site/cursed/index.png"');
    expect(p.html).toMatch(/@keyframes lunge/);
    expect(p.html).toMatch(/animation:lunge \.9s 1\.6s/);
    expect(p.html).toContain('prefers-reduced-motion');
    expect(p.html).not.toMatch(/<script/i);
    expect(p.html).not.toMatch(/<a\b/i); // nothing to click on the cursed page
  });

  it('preparePage adds the base, the link script and turns location.href buttons into links', () => {
    const src = `<html><head><title>T</title></head><body><a href="services.html">S</a><input type="button" class="btn" value="Go" onclick="location.href='contact.html';"></body></html>`;
    const out = preparePage(src, 'http://localhost/desktop/site/normal/');
    expect(out).toMatch(/<head>\n<base href="http:\/\/localhost\/desktop\/site\/normal\/">/);
    expect(out).toContain('data-nav-href="contact.html"');
    expect(out).not.toContain('location.href');
    expect(out.indexOf(LINK_SCRIPT)).toBeGreaterThan(out.indexOf('<a href="services.html">'));
    expect(out.trimEnd().endsWith('</html>')).toBe(true);
  });

  it('preparePage drops the src of photos the game does not ship and keeps their size; other images stay', () => {
    const src = '<body><img src="images/photos/team1.jpg" width="80" height="60" alt="Team"><img src="images/centaury_logo.png" width="232"></body>';
    const out = preparePage(src, 'http://h/');
    expect(out).toContain('<img data-unshipped="images/photos/team1.jpg" style="visibility:hidden" width="80" height="60" alt="Team">');
    expect(out).toContain('<img src="images/centaury_logo.png" width="232">');
    expect(out).not.toContain('src="images/photos/');
  });

  it('preparePage copes with a page without head or body', () => {
    const out = preparePage('<p>hi</p>', 'http://h/');
    expect(out.startsWith('<base href="http://h/">')).toBe(true);
    expect(out).toContain(LINK_SCRIPT);
  });

  it('the link script asks the Browser for links and keeps mailto, javascript and #section links inside the page', () => {
    expect(LINK_SCRIPT).toContain("parent.postMessage({ type: 'browser:link', href: href }, '*')");
    expect(LINK_SCRIPT).toMatch(/mailto:\|javascript:/);
    expect(LINK_SCRIPT).toContain("href.charAt(0) === '#'");
    expect(LINK_SCRIPT).toContain("event.target.tagName === 'IMG'"); // missing photos are hidden, not shown broken
  });
});

describe('the website on the Browser (installWebsite)', () => {
  const INDEX = '<html><head><title>Centaury - Premium Construction</title></head><body><a href="services.html">S</a></body></html>';
  function setup(opts: { fail?: boolean; flags?: Record<string, boolean> } = {}) {
    const store = createStore<GameState>({ ...defaultGameState(), flags: opts.flags ?? {} }, { freeze: true });
    const fetched: string[] = [];
    const sys: { browserRoute?: (url: string) => Promise<{ html: string; title: string } | null> } = {};
    let fail = opts.fail === true;
    const site = installWebsite({
      sys,
      store,
      siteBase: 'http://localhost:5173/desktop/site/',
      fetchText: async (url) => {
        fetched.push(url);
        if (fail) throw new Error('down');
        return INDEX;
      },
    });
    return { store, sys, site, fetched, route: (u: string) => sys.browserRoute!(u), recover: () => void (fail = false) };
  }

  it('the main page is the author\'s page, from the served folder, prepared for the Browser', async () => {
    const t = setup();
    const page = await t.route(at('/'));
    expect(page?.title).toBe('Centaury - Premium Construction');
    expect(page?.html).toContain('<base href="http://localhost:5173/desktop/site/normal/">');
    expect(page?.html).toContain(LINK_SCRIPT);
    expect(t.fetched).toEqual(['http://localhost:5173/desktop/site/normal/index.html']);
    await t.route(at('/index.html'));
    expect(t.fetched).toHaveLength(1); // fetched once
    expect(t.site.isHorror(at('/'))).toBe(false);
  });

  it('services curses the site: the flag is saved, the cursed page shows, and the main page is cursed from then on', async () => {
    const t = setup();
    const page = await t.route(at('/services.html#roofing'));
    expect(page?.title).toBe(CURSED_TITLE);
    expect(page?.html).toContain('http://localhost:5173/desktop/site/cursed/index.png');
    expect(t.store.getState().flags[SITE_CURSED_FLAG]).toBe(true);
    expect(t.site.isHorror(at('/'))).toBe(true);
    expect((await t.route(at('/')))?.title).toBe(CURSED_TITLE);
    expect((await t.route(at('/about.html')))?.title).toBe('404 Not Found');
  });

  it('about, blog and contact are 404 and do not curse the site', async () => {
    const t = setup();
    for (const p of ['/about.html', '/blog.html', '/contact.html']) expect((await t.route(at(p)))?.html, p).toContain('was not found on this server');
    expect(t.store.getState().flags[SITE_CURSED_FLAG]).toBeUndefined();
    expect(t.site.isHorror(at('/about.html'))).toBe(false);
  });

  it('a saved curse survives a reload: a new install starts cursed', async () => {
    const t = setup({ flags: { [SITE_CURSED_FLAG]: true } });
    expect((await t.route(at('/')))?.title).toBe(CURSED_TITLE);
    expect(t.fetched).toEqual([]);
  });

  it('other addresses are left to the Browser', async () => {
    const t = setup();
    expect(await t.route('https://www.wikipedia.org')).toBeNull();
    expect(await t.route('about:home')).toBeNull();
  });

  it('if the site cannot be fetched the Browser shows its own error, and the next load tries again', async () => {
    const t = setup({ fail: true });
    expect(await t.route(at('/'))).toBeNull();
    t.recover();
    expect((await t.route(at('/')))?.title).toBe('Centaury - Premium Construction');
    expect(t.fetched).toHaveLength(2);
  });

  it('dispose puts back whatever hook was there before', () => {
    const previous = async () => null;
    const sys: { browserRoute?: (url: string) => Promise<{ html: string; title: string } | null> } = { browserRoute: previous };
    const store = createStore<GameState>(defaultGameState(), { freeze: true });
    const site = installWebsite({ sys, store, siteBase: 'http://h/site/', fetchText: async () => '' });
    expect(sys.browserRoute).not.toBe(previous);
    site.dispose();
    expect(sys.browserRoute).toBe(previous);
  });
});
