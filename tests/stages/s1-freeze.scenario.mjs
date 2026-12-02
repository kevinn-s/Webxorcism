// The browser freeze (webxorcism-stage1 S1-7): the Browser shows the (placeholder) cursed page, hangs 4 to 8
// seconds later, shows Not Responding in the Task Manager, ignores its close button, and End Task clears it.
// Loading the page again hangs it again. Real time is used here, because the delay is the thing under test.
export default {
  checkpoint: 's1-freeze',

  async expect({ page, frame, check }) {
    const browsers = () => frame.evaluate(() => window.win98.wm.list().filter((w) => w.appId === 'internet' && !w.closed).map((w) => ({ id: w.id, title: w.title, hung: !!w.notResponding })));
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && !w.closed && /index\.html/.test(w.title)), null, { timeout: 8000 });
    const loaded = await browsers();
    check('the checkpoint opens the Browser on the page', loaded.length === 1 && !loaded[0].hung, JSON.stringify(loaded));
    check('loading the page records that the horror page was shown', await page.evaluate(() => window.__webxorcism.store.getState().flags['stage1:horror-page-shown'] === true));

    const started = Date.now();
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && w.notResponding), null, { timeout: 12000 });
    const waited = Date.now() - started;
    check('the Browser hangs after 4 to 8 seconds', waited >= 2500 && waited <= 8500, `${waited} ms after the check started`);
    const hung = (await browsers())[0];
    check('its title says Not Responding', hung.title.endsWith('(Not Responding)'), hung.title);

    const closed = await frame.evaluate(async () => {
      const w = window.win98.wm.list().find((x) => x.appId === 'internet');
      await window.win98.wm.close(w);
      return w.closed;
    });
    check('its close button does nothing', closed === false);
    const veiled = await frame.evaluate(() => {
      const el = document.querySelector('.window.not-responding .nr-veil');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    });
    check('a click on its content lands on the veil', veiled);

    await frame.evaluate(() => window.win98.open('taskmanager').then(() => true));
    const row = await frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].map((r) => r.textContent));
    check('Task Manager lists it as Not Responding', row.some((t) => t.includes('Not Responding') && t.includes('Internet Explorer')), row.join(' | '));
    await frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].find((r) => r.textContent.includes('Not Responding')).click());
    await frame.evaluate(() => [...document.querySelectorAll('.tm-button')].find((b) => b.textContent === 'End Task').click());
    await frame.waitForFunction(() => !window.win98.wm.list().some((w) => w.appId === 'internet' && !w.closed), null, { timeout: 5000 });
    check('End Task closes it with no prompt', (await browsers()).length === 0);

    // The page is the same every time: open it again, and it hangs again.
    await frame.evaluate(() => window.win98.open('internet', { path: 'C:/var/www/html/index.html' }).then(() => true));
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && w.notResponding), null, { timeout: 12000 });
    check('the horror page returns and the Browser hangs again', true);
  },
};
