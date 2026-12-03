// The construction site, the turn, and the freeze (webxorcism-stage1 Req 1 and the author's site).
// The Browser opens on the site; About is a 404; Services turns the main page into the cursed picture; 4 to 8
// seconds later the Browser hangs, shows Not Responding, ignores its close button, and End Task clears it. The site
// stays cursed: opening it again shows the cursed page and hangs again. Real time is used, since the delay is the test.
export default {
  checkpoint: 's1-freeze',

  async expect({ page, frame, check }) {
    const SITE = 'http://www.serasoft.local/';
    const browsers = () => frame.evaluate(() => window.win98.wm.list().filter((w) => w.appId === 'internet' && !w.closed).map((w) => ({ id: w.id, title: w.title, hung: !!w.notResponding, address: w.body.querySelector('.ie-address input')?.value })));
    const flag = (name) => page.evaluate((n) => window.__webxorcism.store.getState().flags[n], name);
    /** The frame inside the newest Browser window that shows the site, once it has loaded. */
    const siteFrame = async () => {
      const handle = await frame.waitForSelector('.window:last-of-type .ie-content iframe', { timeout: 8000 });
      const inner = await handle.contentFrame();
      await inner.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8000 });
      return inner;
    };
    const clickLink = async (href) => (await siteFrame()).evaluate((h) => document.querySelector(`a[href="${h}"]`).click(), href);
    const waitTitle = (re) => frame.waitForFunction((src) => window.win98.wm.list().some((w) => w.appId === 'internet' && !w.closed && new RegExp(src).test(w.title)), { timeout: 8000 }, re.source);

    // The main page, as the author built it, served next to the desktop.
    await waitTitle(/Centaury - Premium Construction - /);
    const first = (await browsers())[0];
    check('the checkpoint opens the Browser on the site at the story address', first?.address === SITE && !first.hung, JSON.stringify(first));
    const main = await siteFrame();
    const look = await main.evaluate(() => ({
      styles: document.styleSheets.length,
      logo: document.querySelector('img[src="images/centaury_logo.png"]')?.naturalWidth ?? 0,
      menu: [...document.querySelectorAll('.mainnav a')].map((a) => a.textContent.trim()),
      photoHidden: document.querySelectorAll('img[data-unshipped]').length > 0 && [...document.querySelectorAll('img[data-unshipped]')].every((img) => !img.getAttribute('src') && img.style.visibility === 'hidden'),
    }));
    check('its stylesheet and logo load from the served folder', look.styles > 0 && look.logo > 0, JSON.stringify(look));
    check('the menu has all six pages', ['HOME', 'ABOUT US', 'SERVICES', 'GALLERY', 'BLOG', 'CONTACT US'].every((m) => look.menu.includes(m)), look.menu.join());
    check('the stock photos (not shipped) are not requested and not shown broken', look.photoHidden);
    check('nothing is cursed yet', (await flag('stage1:site-cursed')) !== true && (await flag('stage1:horror-page-shown')) !== true);

    // About, Blog, Contact: the server's 404.
    await clickLink('about.html');
    await waitTitle(/^404 Not Found/);
    const notFound = await (await siteFrame()).evaluate(() => document.body.textContent);
    check('About is a 404 from the server', /Not Found[\s\S]*The requested URL \/about\.html was not found on this server/.test(notFound), notFound.slice(0, 120));
    check('and the address bar shows it', (await browsers())[0].address === `${SITE}about.html`);
    check('a 404 does not curse the site', (await flag('stage1:site-cursed')) !== true);
    await frame.evaluate(() => document.querySelector('.window:last-of-type [data-action=back]').click());
    await waitTitle(/^Centaury - Premium Construction - /);
    check('Back returns to the main page', true);

    // A button that is not a link (Contact Us Now) goes through the routing too.
    await (await siteFrame()).evaluate(() => document.querySelector('[data-nav-href="contact.html"]').click());
    await waitTitle(/^404 Not Found/);
    check('the Contact Us Now button leads to the 404 as well', (await browsers())[0].address === `${SITE}contact.html`);
    await frame.evaluate(() => document.querySelector('.window:last-of-type [data-action=back]').click());
    await waitTitle(/^Centaury - Premium Construction - /);

    // Services: the turn.
    await clickLink('services.html');
    await waitTitle(/666666/);
    const cursed = await siteFrame();
    const img = await cursed.waitForFunction(() => document.querySelector('img')?.complete && document.querySelector('img').naturalWidth, null, { timeout: 8000 }).then((h) => h.jsonValue());
    check('Services shows the cursed main page, and the picture loads', img > 0, String(img));
    check('the curse is saved', (await flag('stage1:site-cursed')) === true && (await flag('stage1:horror-page-shown')) === true);

    // The hang.
    const started = Date.now();
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && w.notResponding), null, { timeout: 12000 });
    const waited = Date.now() - started;
    check('the Browser hangs 4 to 8 seconds after the cursed page', waited <= 8500, `${waited} ms after the page loaded`);
    const hung = (await browsers())[0];
    check('its title says Not Responding', hung.title.endsWith('(Not Responding)'), hung.title);
    const closed = await frame.evaluate(async () => {
      const w = window.win98.wm.list().find((x) => x.appId === 'internet');
      await window.win98.wm.close(w);
      return w.closed;
    });
    check('its close button does nothing', closed === false);

    await frame.evaluate(() => window.win98.open('taskmanager').then(() => true));
    const rows = await frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].map((r) => r.textContent));
    check('Task Manager lists it as Not Responding', rows.some((t) => t.includes('Not Responding') && t.includes('Internet Explorer')), rows.join(' | '));
    await frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].find((r) => r.textContent.includes('Not Responding')).click());
    await frame.evaluate(() => [...document.querySelectorAll('.tm-button')].find((b) => b.textContent === 'End Task').click());
    await frame.waitForFunction(() => !window.win98.wm.list().some((w) => w.appId === 'internet' && !w.closed), null, { timeout: 5000 });
    check('End Task closes it with no prompt', (await browsers()).length === 0);

    // The page source was changed: the main page is cursed from now on, and it hangs again.
    await frame.evaluate((url) => window.win98.open('internet', { url }).then(() => true), SITE);
    await waitTitle(/666666/);
    check('opening the site again shows the cursed main page', (await browsers())[0].address === SITE);
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && w.notResponding), null, { timeout: 12000 });
    check('and the Browser hangs again', true);
  },
};
