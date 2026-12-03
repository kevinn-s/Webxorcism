// The investigation on the live desktop (webxorcism-stage1 part 2): plot steps 9 to 13 and 17 to 18. Commands run
// the way a window runs them (the shared registry's own definitions) with the Terminal's story clock.
export default {
  checkpoint: 's1-freeze',

  async expect({ page, frame, check }) {
    const run = (line, extra = {}) =>
      frame.evaluate(
        async ([text, more]) => {
          const reg = window.win98.terminal.commands;
          const { createPosixFs } = await import(new URL('./packages/terminal/core/volume-fs.js', document.baseURI).href);
          const argv = [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
          let out = '';
          let err = '';
          const code = await reg.get(argv[0]).run({ argv, stdin: '', out: (s) => (out += s), err: (s) => (err += s), session: { cwd: '/', home: '/home/op' }, fs: createPosixFs(window.win98.vfs), commands: reg, now: () => window.win98.terminal.now(), ...more });
          return { code, out, err };
        },
        [line, extra],
      );
    const flag = (name) => page.evaluate((n) => window.__webxorcism.store.getState().flags[n], name);
    // Step 9 to 11: read the plugin, find the backdoor.
    const plugin = await run('cat /var/www/html/wp-content/plugins/jsmol2wp/jsmol.php');
    check('step 9: the plugin source shows file_get_contents on user input', plugin.out.includes('file_get_contents( $query )') && plugin.out.includes("$_GET['query']"), plugin.err);
    const ls = await run('ls -la /var/www/html/wp-content/plugins');
    const hello = ls.out.split('\n').find((l) => l.endsWith('hello.php')) ?? '';
    const akismet = ls.out.split('\n').find((l) => l.endsWith('index.php')) ?? '';
    check('step 11: hello.php carries a 2021 date like the core files', /2021-03-18 09:12/.test(hello), hello);
    check('step 11: but it is much bigger than its neighbours', Number(hello.split(/\s+/)[4]) > Number(akismet.split(/\s+/)[4]) * 4, `${hello} | ${akismet}`);
    const cat = await run('cat /var/www/html/wp-content/plugins/hello.php');
    check('step 11: cat shows the base64 blob that is evaluated', /eval\( base64_decode\( '[A-Za-z0-9+/=]{100,}' \) \);/.test(cat.out));

    // Step 10: remove the plugin. The feature is broken until the call is taken out of the template (step 13).
    const rmPlugin = await run('rm -r /var/www/html/wp-content/plugins/jsmol2wp');
    check('step 10: the plugin folder can be removed', rmPlugin.code === 0, rmPlugin.err);
    await page.waitForFunction(() => window.__webxorcism.store.getState().flags['stage1:features-disabled'] === false);
    check('and the features are not disabled yet', (await flag('stage1:features-disabled')) === false);

    const grepTemplate = await run('grep -rn jsmol /var/www/html/wp-content/themes');
    check('step 13: grep finds the template that still calls the plugin', grepTemplate.out.includes('template-gallery.php:6:'), grepTemplate.out);
    // The player takes the call out in an editor; the scenario writes the file the same way.
    await frame.evaluate(() => {
      const path = 'C:/var/www/html/wp-content/themes/twentytwenty/templates/template-gallery.php';
      const text = window.win98.vfs.read(path).split('\n').filter((l) => !l.includes('jsmol')).join('\n');
      window.win98.vfs.write(path, text);
    });
    await page.waitForFunction(() => window.__webxorcism.store.getState().flags['stage1:features-disabled'] === true, null, { timeout: 5000 });
    check('and the features count as disabled', (await flag('stage1:features-disabled')) === true);

    // Step 17: the webshells.
    const recent = await run('find /var/www/html -name "*.php" -mtime -1');
    check('step 17: find -mtime -1 catches the first webshell only', recent.out.trim() === '/var/www/html/wp-content/uploads/2003/11/tmp_up.php', recent.out);
    const grep = await run('grep -rnE "eval\\(|base64_decode\\(|system\\(|passthru\\(" /var/www/html');
    const hit = (f) => grep.out.split('\n').some((l) => l.startsWith(f + ':'));
    check('step 17: grep -rnE finds the stomped webshell and the backdoor', hit('/var/www/html/wp-content/uploads/2003/11/avatar.jpg.php') && hit('/var/www/html/wp-content/plugins/hello.php'), grep.out.slice(0, 300));
    check('and some honest files too', hit('/var/www/html/wp-includes/ID3/getid3.lib.php'));

    // Steps 12 and 18: delete the backdoor and the shells. Time-stamping works too.
    const stomp = await run('touch -r /var/www/html/wp-includes/version.php /tmp-stomp.txt');
    const times = await frame.evaluate(() => [window.win98.vfs.stat('C:/tmp-stomp.txt')?.modified, window.win98.vfs.stat('C:/var/www/html/wp-includes/version.php')?.modified]);
    check('touch -r copies a time exactly (timestomping)', stomp.code === 0 && times[0] === times[1] && times[0] > 0, JSON.stringify(times));
    const del = await run('rm /var/www/html/wp-content/plugins/hello.php /var/www/html/wp-content/uploads/2003/11/tmp_up.php /var/www/html/wp-content/uploads/2003/11/avatar.jpg.php');
    check('steps 12 and 18: the backdoor and both webshells can be deleted', del.code === 0, del.err);
    const left = await run('grep -rnE "eval\\(|passthru\\(" /var/www/html');
    check('nothing dangerous is left', left.out.trim() === '', left.out);
  },
};
