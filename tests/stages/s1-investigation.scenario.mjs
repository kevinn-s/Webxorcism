// The investigation on the live desktop (webxorcism-stage1 part 2 and the placeholder site of part 4): plot steps 2,
// 9 to 13 and 17 to 18. Commands run the way a window runs them (the shared registry's own definitions) with the
// Terminal's story clock; the Browser is the real one.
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
    const browserPage = (path) =>
      frame.evaluate(async (p) => {
        const win = await window.win98.open('internet', { path: p });
        // A file opens in a sandboxed frame; a page the Browser makes itself (such as "cannot be displayed") is in its own content.
        const html = win.body.querySelector('iframe')?.srcdoc ?? win.body.querySelector('.ie-page')?.textContent ?? '';
        return { id: win.id, html, title: win.title };
      }, path);

    // The pages are on the disk, rendered from the web root.
    const pages = await frame.evaluate(() => ['index', 'about', 'news', 'gallery', 'contact', 'shop'].map((n) => window.win98.vfs.exists(`C:/var/www/html/${n}.html`)));
    check('index, about, news and gallery exist; contact and shop do not (the 404s)', pages.join() === 'true,true,true,true,false,false', pages.join());
    const missing = await browserPage('C:/var/www/html/contact.html');
    check('a missing page shows the Browser\'s own "cannot be displayed"', missing.html.includes('The page cannot be displayed'), missing.html.slice(0, 80));
    const home = await browserPage('C:/var/www/html/news.html');
    check('a cursed page carries the injected text and a jump scare', home.html.includes('everything is new today') && home.html.includes('class="scare"'));
    const gallery = await browserPage('C:/var/www/html/gallery.html');
    check('the gallery works while the plugin is installed', gallery.html.includes('Molecule viewer') && !gallery.html.includes('Fatal error'));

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

    // Step 10: remove the plugin. The gallery now throws, until the call is taken out (step 13).
    const rmPlugin = await run('rm -r /var/www/html/wp-content/plugins/jsmol2wp');
    check('step 10: the plugin folder can be removed', rmPlugin.code === 0, rmPlugin.err);
    await frame.waitForFunction(() => window.win98.vfs.read('C:/var/www/html/gallery.html')?.includes('Fatal error'));
    const broken = await browserPage('C:/var/www/html/gallery.html');
    check('step 13 pending: the gallery now shows the PHP error', broken.html.includes('Call to undefined function jsmol_viewer()'));
    check('and the features are not disabled yet', (await flag('stage1:features-disabled')) === false);

    const grepTemplate = await run('grep -rn jsmol /var/www/html/wp-content/themes');
    check('step 13: grep finds the template that still calls the plugin', grepTemplate.out.includes('template-gallery.php:6:'), grepTemplate.out);
    // The player takes the call out in an editor; the scenario writes the file the same way.
    await frame.evaluate(() => {
      const path = 'C:/var/www/html/wp-content/themes/twentytwenty/templates/template-gallery.php';
      const text = window.win98.vfs.read(path).split('\n').filter((l) => !l.includes('jsmol')).join('\n');
      window.win98.vfs.write(path, text);
    });
    await frame.waitForFunction(() => !window.win98.vfs.read('C:/var/www/html/gallery.html')?.includes('Fatal error'));
    const clean = await browserPage('C:/var/www/html/gallery.html');
    check('step 13: with the call gone the gallery is clean', !clean.html.includes('Fatal error') && !clean.html.includes('jsmol'));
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

    // The Browser still hangs on the cursed home page (the injected content is in the database until Stage 2).
    await frame.evaluate(() => window.win98.open('internet', { path: 'C:/var/www/html/index.html' }).then(() => true));
    await frame.waitForFunction(() => window.win98.wm.list().some((w) => w.appId === 'internet' && w.notResponding), null, { timeout: 12000 });
    check('the cursed home page still hangs the Browser', true);
    const hung = await frame.evaluate(() => window.win98.wm.list().filter((w) => w.appId === 'internet' && w.notResponding).map((w) => w.title));
    check('only the horror pages hang: the 404 and the gallery stay responsive', hung.length >= 1 && hung.every((t) => !/gallery|contact/.test(t)), hung.join(' | '));
  },
};
