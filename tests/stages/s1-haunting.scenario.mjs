// The haunting, played through from the web folder to the end of Stage 1 (webxorcism-stage1 S1-2 to S1-6).
// Terminal commands run the way a window runs them: the shared registry's own definitions. The clock is moved with
// `__webxorcism.time.advance`, so the climax does not have to be waited out.
export default {
  checkpoint: 's1-haunting',

  async expect({ page, frame, check }) {
    const run = (line, extra = {}) =>
      frame.evaluate(
        async ([text, more]) => {
          const reg = window.win98.terminal.commands;
          const { createPosixFs } = await import(new URL('./packages/terminal/core/volume-fs.js', document.baseURI).href);
          const argv = text.split(' ');
          let out = '';
          let err = '';
          const code = await reg.get(argv[0]).run({ argv, stdin: '', out: (s) => (out += s), err: (s) => (err += s), session: { cwd: '/', home: '/home/op' }, fs: createPosixFs(window.win98.vfs), commands: reg, ...more });
          return { code, out, err };
        },
        [line, extra],
      );
    const state = () => page.evaluate(() => window.__webxorcism.store.getState());
    const phase = () => page.evaluate(() => window.__webxorcism.haunting()?.phase());
    const advance = (ms) => page.evaluate((n) => window.__webxorcism.time.advance(n), ms);
    const until = (name, fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 }).catch(() => null).then((r) => r !== null);

    // Plot step 19 to 22: stop the web server, fail to remove the folder, fail to end the process.
    const plain = await run('systemctl stop apache2');
    check('systemctl needs root', plain.code === 1 && plain.err.includes('Interactive authentication required'), plain.err);
    const stop = await run('sudo systemctl stop apache2');
    check('sudo systemctl stop apache2 stops the web server', stop.code === 0);
    const names = (await state()).sim.processes.map((p) => p.name);
    check('the web server is gone and the helper is not', !names.includes('httpd.exe') && names.includes('apache_helper.exe'), names.join());
    const rm = await run('rm -rf /var/www/html');
    check('rm -rf /var/www/html fails with Operation not permitted', rm.code === 1 && rm.err.includes('Operation not permitted'), rm.err);
    const stillThere = await frame.evaluate(() => window.win98.vfs.exists('C:/var/www/html/index.php'));
    check('nothing was removed', stillThere);

    await frame.evaluate(() => window.win98.open('taskmanager').then(() => true));
    await frame.evaluate(() => [...document.querySelectorAll('.tm-tab')].find((t) => t.textContent === 'Processes').click());
    await frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].find((r) => r.textContent.includes('apache_helper.exe')).click());
    await frame.evaluate(() => [...document.querySelectorAll('.tm-button')].find((b) => b.textContent === 'End Process').click());
    await frame.waitForSelector('.dialog-buttons button');
    await frame.evaluate(() => [...document.querySelectorAll('.dialog-buttons button')].find((b) => b.textContent === 'Yes').click());
    await frame.waitForFunction(() => [...document.querySelectorAll('.dialog-message p')].some((p) => p.textContent.includes('Access is denied')));
    await frame.evaluate(() => [...document.querySelectorAll('.dialog-buttons button')].find((b) => b.textContent === 'OK').click());
    check('End Task on the helper is refused: Access is denied', (await state()).sim.processes.some((p) => p.name === 'apache_helper.exe'));
    check('nothing has started yet', (await phase()) === 'calm' && (await page.evaluate(() => !document.getElementById('fx-glitch')?.classList.contains('on'))));

    // Step 22 and 23: the kill, and the first horror moment.
    const before = (await state()).sim.processes.length;
    const kill = await run('pkill -9 apache', { elevated: true });
    check('sudo pkill -9 apache is answered by the malware, in the Terminal', kill.out.trim() === 'you cannot close the door', kill.out);
    check('the helper is still running and the reply is recorded', (await state()).sim.processes.length === before && !!(await state()).game.discoveries['haunt:reply:1']);
    check('the haunting is waiting out its short delay', (await phase()) === 'reply');

    // Step 24: the climax.
    await advance(3500);
    check('the climax starts', await until('climax', () => window.__webxorcism.haunting().phase() === 'climax'));
    await advance(9000);
    await page.waitForTimeout(500);
    const grown = (await state()).sim.processes.filter((p) => p.name === 'apache_helper.exe').length;
    check('the helper multiplies', grown > 10, String(grown));
    const popups = await frame.evaluate(() => document.querySelectorAll('.window .dialog-body').length);
    check('error pop-ups appear on the desktop', popups > 2, String(popups));
    const titles = await frame.evaluate(() => [...document.querySelectorAll('.window .dialog-message p')].map((p) => p.textContent));
    check('they carry system errors', titles.some((t) => /DLL|Protection|illegal|missing|not found|corrupt/i.test(t)), titles.slice(0, 4).join(' | '));
    check('the glitch layer is on and distorts the desktop', await page.evaluate(() => document.getElementById('fx-glitch')?.classList.contains('on') && document.getElementById('os').style.filter.includes('fx-glitch-filter')));
    const tm = await frame.evaluate(() => document.querySelector('.tm-status')?.textContent ?? '');
    check('the Task Manager shows the swarm', /Processes: \d{2,}/.test(tm), tm);
    check('and the machine is saturated: CPU at 100%', /CPU Usage: 100%/.test(tm), tm);

    // Step 25: lockout and wiper.
    await advance(30000);
    check('the lockout starts', await until('lockout', () => window.__webxorcism.haunting().phase() === 'lockout'));
    const s = await state();
    check('the wiper wrote its damage', s.sim.damage.lockedDirs.length === 2 && s.sim.damage.bootSector === true && s.sim.damage.diskErrors > 0);
    check('Start and Shutdown are gone', await frame.evaluate(() => getComputedStyle(document.querySelector('#start-button')).display === 'none'));
    check('shutdown does nothing', await frame.evaluate(async () => (await window.win98.shutdown()) === undefined && !document.querySelector('.shutdown-screen')));
    check('the desktop is wiped: icon names are garbage', await frame.evaluate(() => [...document.querySelectorAll('.desktop-icon')].every((i) => /[▓▒░█¥§¶Ð╬¿Ø¤ß]/.test(i.textContent))));
    check('the input block is up and shows the prompt', await page.evaluate(() => document.getElementById('fx-input')?.classList.contains('on') && document.querySelector('#fx-input .qta p')?.textContent === 'Hold SPACE to force the shutdown'));
    check('a click on the screen lands on the block, not on the desktop', await page.evaluate(() => {
      const r = document.getElementById('screen').getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#fx-input') !== null;
    }));

    // Step 26: the QTA.
    await page.keyboard.press('a');
    check('another key does nothing', (await phase()) === 'lockout');
    await page.keyboard.down(' ');
    await advance(1000);
    await page.waitForTimeout(300);
    const half = await page.evaluate(() => document.querySelector('#fx-input .fill')?.style.width);
    check('holding the key fills the bar', parseInt(half ?? '0', 10) > 10 && parseInt(half ?? '0', 10) < 100, String(half));
    await page.keyboard.up(' ');
    await page.waitForTimeout(300);
    check('letting go resets it and the PC stays on', (await phase()) === 'lockout' && (await page.evaluate(() => document.querySelector('#fx-input .fill')?.style.width)) === '0%');
    await page.keyboard.down(' ');
    await advance(3200);
    check('holding long enough ends Stage 1', await until('done', () => window.__webxorcism.haunting().phase() === 'done'));
    await page.keyboard.up(' ');
    const end = await state();
    check('the PC is off, with no failed state', end.sim.power === 'off' && end.flags['stage1:complete'] === true);
    check('the screen goes dark', await page.evaluate(() => document.getElementById('fx-input')?.classList.contains('off')));
    check('the end of Stage 1 is the Stage 2 start (the seed)', end.sim.damage.lockedDirs.length === 2 && end.sim.processes.length === 0);
  },
};
