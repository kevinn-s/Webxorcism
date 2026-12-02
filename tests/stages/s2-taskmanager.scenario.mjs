// Task Manager (webxorcism-stage1 increment S1-1; the app is shared with Stage 2).
// It replaces the upstream Task Manager under the same id, lists the game's processes from sys.game, ends them
// through the sim, shows a refusal, and closes a Not Responding window without a prompt.
export default {
  checkpoint: 's2-safe-mode',
  reaches: 's2-safe-mode',

  async expect({ page, frame, check }) {
    const opened = await frame.evaluate(async () => {
      const win = await window.win98.open('taskmanager');
      return { title: win?.title, ours: !!document.querySelector('.tm'), tabs: [...document.querySelectorAll('.tm-tab')].map((t) => t.textContent) };
    });
    check('Ctrl+Alt+Del and the Start menu open our Task Manager, not the upstream one', opened.ours && opened.tabs.join() === 'Applications,Processes,Performance', JSON.stringify(opened));

    const click = (selector, text) =>
      frame.evaluate(
        ([sel, txt]) => {
          const el = [...document.querySelectorAll(sel)].find((e) => !txt || e.textContent.trim() === txt || e.textContent.includes(txt));
          el?.click();
          return !!el;
        },
        [selector, text],
      );
    const rows = () => frame.evaluate(() => [...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)));

    await click('.tm-tab', 'Processes');
    const procs = await rows();
    const names = procs.map((r) => r[0]);
    check('the Processes tab lists the sim processes', names.includes('explorer.exe') && names.includes('System') && names.includes('svchost.exe'), names.join());
    const simCount = await page.evaluate(() => window.__webxorcism.store.getState().sim.processes.length);
    check('it lists exactly the sim processes', procs.length === simCount, `${procs.length} rows, ${simCount} processes`);

    // A system process: the sim refuses and the dialog says why.
    await click('.tm-panel:not([hidden]) tbody tr', 'System');
    await click('.tm-button', 'End Process');
    await frame.waitForSelector('.dialog-buttons button');
    await click('.dialog-buttons button', 'Yes');
    await frame.waitForFunction(() => [...document.querySelectorAll('.dialog-message p')].some((p) => p.textContent.includes('Access is denied')));
    await click('.dialog-buttons button', 'OK');
    const stillThere = await page.evaluate(() => window.__webxorcism.store.getState().sim.processes.some((p) => p.name === 'System'));
    check('ending a SYSTEM process is refused with "Access is denied." and nothing changes', stillThere);

    // A user process ends through the sim and is logged.
    await click('.tm-panel:not([hidden]) tbody tr', 'explorer.exe');
    await click('.tm-button', 'End Process');
    await frame.waitForSelector('.dialog-buttons button');
    await click('.dialog-buttons button', 'Yes');
    await page.waitForFunction(() => !window.__webxorcism.store.getState().sim.processes.some((p) => p.name === 'explorer.exe'));
    const log = await page.evaluate(() => window.__webxorcism.store.getState().simLog.at(-1));
    check('ending a user process goes through the sim and is logged as proc/end by gui', log?.t === 'proc/end' && log?.by === 'gui', JSON.stringify(log));
    await frame.waitForFunction(() => ![...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].some((tr) => tr.children[0].textContent === 'explorer.exe'));
    check('the list updates when the sim changes', true);

    // A fork shows up without any click.
    await page.evaluate(() => {
      const parent = window.__webxorcism.store.getState().sim.processes.find((p) => p.name === 'svchost.exe');
      window.__webxorcism.sim.step({ t: 'proc/spawn', pid: parent.pid, count: 30 });
    });
    await frame.waitForFunction(() => document.querySelectorAll('.tm-panel:not([hidden]) tbody tr').length > 30);
    check('forked processes appear in the list', true);
    await click('.tm-tab', 'Performance');
    const perf = await frame.evaluate(() => document.querySelector('.tm-status')?.textContent);
    check('the status bar counts the processes', /Processes: \d{2,}/.test(perf ?? ''), perf);

    // Applications: a window the game marks Not Responding says so, and End Task closes it with no prompt.
    await frame.evaluate(async () => {
      const w = await window.win98.open('notepad');
      w.notResponding = true;
      w.onBeforeClose = async () => false; // a hung app would never answer a save prompt
    });
    await click('.tm-tab', 'Applications');
    const apps = await rows();
    check('the Applications tab shows Not Responding', apps.some((r) => r[1] === 'Not Responding'), JSON.stringify(apps));
    await click('.tm-panel:not([hidden]) tbody tr', 'Not Responding');
    await click('.tm-button', 'End Task');
    await frame.waitForFunction(() => ![...document.querySelectorAll('.tm-panel:not([hidden]) tbody tr')].some((tr) => tr.children[1]?.textContent === 'Not Responding'));
    const left = await frame.evaluate(() => window.win98.wm.list().filter((w) => w.appId === 'notepad' && !w.closed).length);
    check('End Task closes a Not Responding window although it refuses to close', left === 0);
  },
};
