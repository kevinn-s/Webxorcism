// The Stage 2 boot loop (webxorcism-boot, plot Stage 2 Phase 1), played with the keys from the dark screen at
// s2-isolate: the LAN cable out, power on, F8 fails, the distorted logo, the hang, hold P, power on again, F8, the
// Advanced Options menu, Safe Mode, the clean logo, and a fresh desktop in Safe Mode. Time is moved with
// `__webxorcism.time.advance`, so the logos and the hold need not be waited out.
export default {
  checkpoint: 's2-isolate',

  async expect({ page, check }) {
    const shown = () => page.evaluate(() => window.__webxorcism.boot()?.shown() ?? null);
    const until = (screen) => page.waitForFunction((s) => (window.__webxorcism.boot()?.shown() ?? null) === s, screen, { timeout: 8000 }).then(() => true).catch(() => false);
    const advance = (ms) => page.evaluate((n) => window.__webxorcism.time.advance(n), ms);
    const sim = () => page.evaluate(() => window.__webxorcism.store.getState().sim);
    const text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => !e.closest('[hidden]')).map((e) => e.textContent).join(' | '), sel);
    const logo = async () => {
      await page.waitForFunction(() => { const img = document.querySelector('#fx-boot .boot-logo'); return img && !img.hidden && img.complete && img.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => null);
      return page.evaluate(() => {
      const img = document.querySelector('#fx-boot .boot-logo');
      return img && !img.hidden ? { src: img.getAttribute('src'), width: img.naturalWidth } : null;
      });
    };

    check('the jump lands on the dark screen, machine off', await until('off'));
    check('the legend shows the cable and the keys', /LAN cable: plugged in/.test(await text('#fx-boot .boot-lan')) && /\[L\] Unplug the LAN cable\s+\[P\] Power on/.test(await text('#fx-boot .boot-keys')));

    await page.keyboard.press('p');
    check('P with the LAN cable in does not power on, and says why', (await sim()).power === 'off' && /still plugged in/.test(await text('#fx-boot .boot-notice')));

    await page.keyboard.press('l');
    await page.waitForFunction(() => /unplugged/.test(document.querySelector('#fx-boot .boot-lan').textContent));
    check('L pulls the cable', (await sim()).network.link.plugged === false);

    // First power-on: F8 does nothing.
    await page.keyboard.press('p');
    check('P powers on and the F8 prompt shows', (await until('f8-prompt')) && /Press F8 for Advanced Boot Options/.test(await text('#fx-boot .boot-f8')));
    check('the machine powered on with the LAN out', (await sim()).lanAtPowerOn === 'unplugged');
    await page.keyboard.press('F8');
    await advance(3200);
    check('F8 fails: the distorted logo appears', await until('cursed-logo'));
    const cursed = await logo();
    check('it is the cursed art, and it loads', /seraos_startup_screen_cursed/.test(cursed?.src ?? '') && cursed.width > 0, JSON.stringify(cursed));
    await advance(4700);
    check('then the screen goes black and the machine hangs', await until('hang'));
    check('the hang asks for the power button', /Hold \[P\] to force the shutdown/.test(await text('#fx-boot .boot-keys')));
    check('the machine never booted', (await sim()).bootMode === null);

    // Hold the power button.
    await page.keyboard.down('p');
    await advance(2500);
    await page.waitForFunction(() => parseInt(document.querySelector('#fx-boot .boot-fill').style.width, 10) > 20);
    check('holding P fills the bar', true);
    await advance(3000);
    check('after 5 seconds the machine shuts down', await until('off'));
    await page.keyboard.up('p');
    check('and it is off', (await sim()).power === 'off');

    // Second power-on: F8, the menu, Safe Mode.
    await page.keyboard.press('p');
    await until('f8-prompt');
    await page.keyboard.press('F8');
    check('F8 now opens the Advanced Options menu', await until('menu'));
    const menu = await text('#fx-boot .boot-menu li');
    check('the menu lists the options, Safe Mode first and highlighted', /^Safe Mode \(Offline \/ Minimal Services\)/.test(menu) && /Start Sera Normally/.test(menu) && (await text('#fx-boot .boot-menu li.selected')) === 'Safe Mode (Offline / Minimal Services)', menu);
    await page.keyboard.press('ArrowDown');
    check('the arrows move the highlight', (await text('#fx-boot .boot-menu li.selected')) === 'Safe Mode with Networking');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    check('Safe Mode shows the clean logo', await until('safe-logo'));
    const clean = await logo();
    check('it is the normal art, and it loads', /seraos_startup_screen(-[\w-]+)?\.png$/.test(clean?.src ?? '') && clean.width > 0, JSON.stringify(clean));

    // The desktop reloads behind the logo, then the boot finishes.
    await page.waitForFunction(() => document.getElementById('os').contentWindow?.win98?.wm && document.getElementById('os').contentDocument.body.dataset.ready === 'true', null, { timeout: 15000 });
    await advance(4200);
    await page.waitForFunction(() => window.__webxorcism.boot()?.shown() === null, null, { timeout: 8000 });
    const s = await sim();
    check('the machine is up in Safe Mode with no autostart running', s.power === 'on' && s.bootMode === 'safe' && !s.processes.some((p) => p.source), JSON.stringify({ power: s.power, mode: s.bootMode }));
    check('the boot screen is gone', await page.evaluate(() => !document.getElementById('fx-boot').classList.contains('on')));
    const desk = await page.evaluate(() => {
      const w = document.getElementById('os').contentWindow;
      return { start: getComputedStyle(w.document.querySelector('#start-button')).display, color: w.win98.settings.get('wallpaperColor'), image: w.win98.settings.get('wallpaperImage') };
    });
    check('a fresh desktop, Start button back, black Safe Mode wallpaper', desk.start !== 'none' && desk.color === '#000000' && !desk.image, JSON.stringify(desk));
    const objectives = await page.evaluate(() => window.__webxorcism.store.getState().game.objectives);
    check('both Phase 1 objectives are done and the timeline is next', objectives.done['s2-isolate'] && objectives.done['s2-safe-mode'] && objectives.active === 's2-timeline', JSON.stringify(objectives.done));
    check('nothing is left of the boot loop', (await shown()) === null);
  },
};
