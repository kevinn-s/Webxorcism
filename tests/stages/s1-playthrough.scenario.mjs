// Stage 1 from a new game to the last objective: every objective is finished the way the player finishes it, in the
// real desktop. The haunting after the last Terminal command is covered by the s1-haunting, s1-climax and s1-lockout
// scenarios.
export default {
  checkpoint: 's1-start',
  async expect({ page, frame, check }) {
    const state = () => page.evaluate(() => window.__webxorcism.store.getState());
    const active = async () => (await state()).game.objectives.active;
    const waitActive = (id, timeout = 8000) =>
      page.waitForFunction((want) => window.__webxorcism.store.getState().game.objectives.active === want, id, { timeout }).then(() => true, () => false);
    const run = (line) =>
      frame.evaluate(async (text) => {
        const reg = window.win98.terminal.commands;
        const { createPosixFs } = await import(new URL('./packages/terminal/core/volume-fs.js', document.baseURI).href);
        const argv = [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
        let out = '';
        let err = '';
        const code = await reg.get(argv[0]).run({ argv, stdin: '', out: (s) => (out += s), err: (s) => (err += s), session: { cwd: '/', home: '/home/op' }, fs: createPosixFs(window.win98.vfs), commands: reg, now: () => window.win98.terminal.now(), });
        return { code, out, err };
      }, line);

    check('a new game starts at the first objective', await waitActive('s1-site'));
    const first = await state();
    check('the web root is on the disk', (await frame.evaluate(() => window.win98.vfs.exists('C:/var/www/html/wp-content/plugins/hello.php'))) === true);
    check('and the game state knows the paths the objectives watch', first.game.watch['/var/www/html/wp-content/plugins/hello.php']?.exists === true);

    // s1-site: the Browser on the site, then the page that turns it.
    await frame.evaluate(() => window.win98.open('internet', { url: 'http://www.serasoft.local' }));
    const siteFrame = async () => {
      const handle = await frame.waitForSelector('.window:last-of-type .ie-content iframe', { timeout: 8000 });
      const inner = await handle.contentFrame();
      await inner.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8000 });
      return inner;
    };
    await (await siteFrame()).evaluate(() => document.querySelector('a[href="services.html"]').click());
    check('the cursed page completes the first objective', await waitActive('s1-contain'));

    // s1-contain: disable the adapter in the panel; the web server keeps running.
    await frame.evaluate(() => window.win98.netpanel.store.setAdapterEnabled(false));
    check('disabling the adapter in the panel reaches the sim and completes the objective', await waitActive('s1-logs'));
    check('the sim says the adapter is down and the web server runs', await page.evaluate(() => { const s = window.__webxorcism.store.getState().sim; return !s.network.adapter.enabled && s.services.some((x) => x.name === 'Apache2' && x.running); }));

    // s1-logs: flag the lines in the Log Viewer's own file.
    const rows = await frame.evaluate(async () => {
      const { ENTRIES } = await import(new URL('./packages/log-viewer/data/access-log.js', document.baseURI).href);
      const ip = '10.10.162.57';
      return {
        lfi: ENTRIES.filter((r) => r.ip === ip && r.path.includes('php://filter') && r.status === 200 && r.bytes === 3412).map((r) => r.line),
        cmd: ENTRIES.filter((r) => r.ip === ip && r.path.includes('cmd=')).map((r) => r.line),
        login: ENTRIES.filter((r) => r.ip === '10.10.201.9' && r.method === 'POST' && r.path.startsWith('/wp-login.php') && r.status === 302).map((r) => r.line),
      };
    });
    const flag = (line) => frame.evaluate((l) => window.win98.game.dispatch({ t: 'log/flag', rowId: `line-${l}` }), line);
    for (const l of [...rows.lfi, ...rows.cmd, ...rows.login]) await flag(l);
    check('flagging the three findings completes the log objective', await waitActive('s1-plugin'), JSON.stringify(rows));

    // s1-plugin
    check('reading the plugin works', (await run('cat /var/www/html/wp-content/plugins/jsmol2wp/jsmol.php')).out.includes('file_get_contents'));
    check('removing the plugin', (await run('rm -r /var/www/html/wp-content/plugins/jsmol2wp')).code === 0);
    check('removing the backdoor', (await run('rm /var/www/html/wp-content/plugins/hello.php')).code === 0);
    await frame.evaluate(() => {
      const path = 'C:/var/www/html/wp-content/themes/twentytwenty/templates/template-gallery.php';
      window.win98.vfs.write(path, window.win98.vfs.read(path).split('\n').filter((l) => !l.includes('jsmol')).join('\n'));
    });
    check('taking the call out of the template completes the objective', await waitActive('s1-database'));

    // s1-database
    const users = await run('mysql wordpress -e "SELECT ID, user_login, user_registered FROM wp_users"');
    check('the users show the rogue admin', users.out.includes('wp_support') && users.out.includes('2003-11-21 02:56:09'), users.out + users.err);
    await run('mysql wordpress -e "SELECT ID, post_title, post_modified FROM wp_posts ORDER BY post_modified DESC LIMIT 3"');
    check('the objective waits for the accounts', (await active()) === 's1-database');
    await run('sudo mysql -e "SELECT user,host FROM mysql.user"');
    check('reading users, posts and accounts completes the objective', await waitActive('s1-webshells'));

    // s1-webshells
    const recent = await run('find /var/www/html -name "*.php" -mtime -1');
    check('find catches the first webshell', recent.out.includes('tmp_up.php'), recent.out);
    await run('rm /var/www/html/wp-content/uploads/2003/11/tmp_up.php');
    check('one webshell is not enough', (await active()) === 's1-webshells');
    await run('rm /var/www/html/wp-content/uploads/2003/11/avatar.jpg.php');
    check('both gone completes the objective', await waitActive('s1-haunting'));

    // s1-haunting: the last Terminal moves of Stage 1.
    check('the folder cannot be tried before the server is stopped', (await state()).game.objectives.itemDone['ha-2'] === undefined);
    await run('sudo systemctl stop apache2');
    await run('rm -rf /var/www/html');
    check('the held folder is recorded', (await state()).game.discoveries['haunt:folder-held'] !== undefined);
    await run('sudo pkill -9 apache');
    check('the malware answers and the last objective of Stage 1 opens', await waitActive('s1-escape'));
  },
};
