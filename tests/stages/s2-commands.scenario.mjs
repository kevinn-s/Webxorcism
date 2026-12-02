// Stage 2 Terminal commands on the running desktop (webxorcism-stage2 task 9).
// The game registers its commands in the Terminal's shared registry, and a command changes the sim and records
// a discovery through the same paths an app uses.
export default {
  checkpoint: 's2-safe-mode',
  reaches: 's2-safe-mode',

  async expect({ page, frame, check }) {
    const names = await frame.evaluate(() => {
      const reg = window.win98.terminal?.commands;
      return reg ? ['tasklist', 'schtasks', 'sc', 'reg', 'net', 'attrib', 'del', 'rmdir', 'takeown', 'icacls', 'sfc', 'chkdsk', 'bootrec', 'netstat', 'md5sum', 'sha1sum', 'unzip', 'mysql', 'cp', 'tail', 'wc', 'find'].filter((n) => !reg.get(n)) : ['no registry'];
    });
    check('sys.terminal.commands holds the core and Stage 2 commands', names.length === 0, names.join());

    // Run a command the way a window would: the registry's own definition, with a context.
    const run = (line) =>
      frame.evaluate(async (argv) => {
        const reg = window.win98.terminal.commands;
        let out = '';
        let err = '';
        const code = await reg.get(argv[0]).run({ argv, stdin: '', out: (s) => (out += s), err: (s) => (err += s), session: { cwd: '/home/op', home: '/home/op' }, fs: null });
        return { code, out, err };
      }, line.split(' '));

    const tasks = await run('schtasks /query /v');
    check('schtasks /query /v lists the intruder tasks', tasks.code === 0 && tasks.out.includes('NetInterfaceCheck'), tasks.err || tasks.out.slice(0, 200));
    const list = await run('tasklist /svc');
    check('tasklist /svc runs in Safe Mode', list.code === 0 && list.out.includes('explorer.exe'), list.err);
    const found = await page.evaluate(() => Object.keys(window.__webxorcism.store.getState().game.discoveries).sort());
    check('the commands recorded their discoveries', found.includes('scan:processes') && found.includes('task:NetInterfaceCheck'), found.join());

    const del = await run('schtasks /delete /tn NetInterfaceCheck /f');
    const log = await page.evaluate(() => window.__webxorcism.store.getState().simLog.map((a) => a.t).join());
    check('schtasks /delete goes through the sim and is logged', del.code === 0 && log.endsWith('task/delete'), log);
    const gone = await page.evaluate(() => !window.__webxorcism.store.getState().sim.tasks.some((t) => t.name === 'NetInterfaceCheck'));
    check('the task is gone from the sim', gone);

    const drop = await run("mysql -e DROP");
    check('mysql refuses what it cannot parse, in the server\'s words', drop.code === 1 && /ERROR 1064/.test(drop.err), drop.err);
  },
};
