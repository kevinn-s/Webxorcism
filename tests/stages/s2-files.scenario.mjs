// The bridges that keep the disk and the game together in Stage 2: the backup drive (its set appears when E: is
// connected), the hosts file (editing it changes the sim), and wp-config.php (new keys are a recorded discovery).
export default {
  checkpoint: 's2-safe-mode',
  async expect({ page, frame, check }) {
    const run = (line) =>
      frame.evaluate(async (text) => {
        const reg = window.win98.terminal.commands;
        const { createPosixFs } = await import(new URL('./packages/terminal/core/volume-fs.js', document.baseURI).href);
        const argv = [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
        let out = '';
        let err = '';
        const code = await reg.get(argv[0]).run({ argv, stdin: '', out: (s) => (out += s), err: (s) => (err += s), session: { cwd: '/', home: '/home/op' }, fs: createPosixFs(window.win98.vfs), commands: reg, now: () => window.win98.terminal.now() });
        return { code, out, err };
      }, line);
    const state = () => page.evaluate(() => window.__webxorcism.store.getState());
    const waitFor = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 }).then(() => true, () => false);

    // The backup drive.
    check('E: holds nothing before it is connected', (await frame.evaluate(() => window.win98.vfs.exists('E:/Backups/web_clean_12nov.zip'))) === false);
    await frame.evaluate(() => window.win98.vfs.mkdir('E:/', { recursive: true }));
    check('connecting E: puts the dated backup set on it', await frame.waitForFunction(() => window.win98.vfs.exists('E:/Backups/web_clean_12nov.zip') && window.win98.vfs.exists('E:/Backups/backup.log') && window.win98.vfs.exists('E:/Backups/db_clean.sql'), null, { timeout: 8000 }).then(() => true, () => false));
    check('and the sim knows the drive is mounted', (await state()).sim.drives.find((d) => d.letter === 'E')?.mounted === true);
    const hash = await run('md5sum /mnt/e/Backups/web_clean_12nov.zip');
    check('the archive hash matches the log, which is a discovery', hash.code === 0 && (await state()).game.discoveries['hash:web_clean_12nov'] !== undefined, hash.err);
    // After Stage 1 the web folder's parent is there; the stage jump starts without it.
    await run('mkdir -p /var/www/html');
    await run('takeown /f "C:\\var\\www\\html" /r');
    await run('icacls "C:\\var\\www\\html" /reset /t');
    const unzip = await run('unzip "E:\\Backups\\web_clean_12nov.zip" -d "C:\\var\\www\\html"');
    check('the archive unpacks into the web root', unzip.code === 0 && (await frame.evaluate(() => window.win98.vfs.exists('C:/var/www/html/wp-config.php'))), unzip.err);

    // The hosts file.
    check('the hosts file starts poisoned in the sim', (await state()).sim.hosts.some((h) => h.ip === '127.0.0.1' && /seraav/.test(h.host)));
    await frame.evaluate(() => {
      const path = 'C:/SERA/system32/drivers/etc/hosts';
      window.win98.vfs.write(path, window.win98.vfs.read(path).split('\n').filter((l) => !/seraav/.test(l)).join('\n'));
    });
    check('cleaning the file in an editor clears the sim', await waitFor(() => !window.__webxorcism.store.getState().sim.hosts.some((h) => /seraav/.test(h.host))));

    // wp-config.php: the old keys do not count, new ones do.
    check('the restored config has not rotated anything yet', (await state()).game.discoveries['cred:wp-config-keys-rotated'] === undefined);
    await frame.evaluate(() => {
      const path = 'C:/var/www/html/wp-config.php';
      let n = 0;
      window.win98.vfs.write(path, window.win98.vfs.read(path).replace(/(define\(\s*'(?:DB_PASSWORD|[A-Z_]+_(?:KEY|SALT))',\s*)'[^']*'/g, (_, head) => `${head}'new-secret-${++n}-xyz'`));
    });
    check('replacing the eight keys and the password records the discovery', await waitFor(() => window.__webxorcism.store.getState().game.discoveries['cred:wp-config-keys-rotated'] !== undefined));
  },
};
