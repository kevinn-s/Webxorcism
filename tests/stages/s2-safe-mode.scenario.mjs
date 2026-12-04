// Stage 2 start (webxorcism-stage2 Req 12.1, task 3.5; Core S16).
// Jump to s2-safe-mode and check the end-of-Stage-1 facts, the stage storage isolation, and that each jump
// starts from an empty stage volume and a deleted stage save.
export default {
  checkpoint: 's2-safe-mode',
  reaches: 's2-safe-mode',

  async expect({ page, frame, check, rejump }) {
    const flags = await page.evaluate(() => window.__webxorcism.store.getState().flags);
    check('end-of-Stage-1 facts are set', flags['stage1:malware-planted'] === true && flags['stage1:rogue-wp-admin'] === true && flags['stage1:backup-db-account'] === true && flags['stage1:db-password-rotated'] === false);
    const sim = await page.evaluate(() => {
      const s = window.__webxorcism.store.getState().sim;
      return { power: s.power, bootMode: s.bootMode, lan: s.lanAtPowerOn, linkPlugged: s.network.link.plugged, autostartProcs: s.processes.filter((p) => p.source).length, procs: s.processes.length, tasks: s.tasks.length, binaries: s.binaries.filter((b) => b.present).length, events: s.eventLogs.length };
    });
    check('LAN was unplugged before power on and the machine is in Safe Mode', sim.power === 'on' && sim.bootMode === 'safe' && sim.lan === 'unplugged' && sim.linkPlugged === false, JSON.stringify(sim));
    check('Safe Mode runs no autostart item', sim.autostartProcs === 0 && sim.procs > 5);
    check('the malware is planted and the logs are generated', sim.tasks >= 6 && sim.binaries === 4 && sim.events > 40);
    const planted = await frame.evaluate(() => ['C:/SERA/Temp/upd_check.bat', 'C:/SERA/Temp/msupd32.exe', 'C:/SERA/Temp/wdog.exe', 'C:/SERA/system32/apache_helper.exe'].map((p) => window.win98.vfs.stat(p)?.name ?? null));
    check('the planted files are on the volume', planted.join() === 'upd_check.bat,msupd32.exe,wdog.exe,apache_helper.exe', planted.join());
    const hosts = await frame.evaluate(() => window.win98.vfs.stat('C:/SERA/system32/drivers/etc/hosts')?.content ?? '');
    check('the hosts file is poisoned', /127\.0\.0\.1\s+update\.seraav\.example/.test(hosts));
    // The sim changes through simStep, and a save keeps only the log (Core Req 14.4).
    const step = await page.evaluate(() => window.__webxorcism.sim.step({ t: 'task/delete', name: 'NetInterfaceCheck' }));
    const log = await page.evaluate(() => window.__webxorcism.store.getState().simLog.map((a) => a.t).join());
    check('simStep applies a named action and logs it', step.ok === true && log.endsWith('task/delete'), log);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const saved = await page.evaluate(() => localStorage.getItem('webxorcism-stage:save') ?? '');
    check('the save keeps the sim action log, not the sim', saved.includes('"task/delete"') && !saved.includes('ev-sec-528-attacker') && saved.length < 20000, String(saved.length));
    const game = await page.evaluate(() => window.__webxorcism.store.getState().game);
    check('no judgement has been made yet', Object.keys(game.judgements.tags).length === 0 && Object.keys(game.judgements.pins).length === 0);
    check(
      'Phase 1 is complete and the timeline objective is active, narration not yet shown',
      game.objectives.active === 's2-timeline' && Object.keys(game.objectives.done).filter((id) => id.startsWith('s2-')).sort().join() === 's2-isolate,s2-safe-mode' && Object.keys(game.objectives.done).filter((id) => id.startsWith('s1-')).length === 8 && Object.keys(game.objectives.introduced).length === 0,
      JSON.stringify(game.objectives),
    );

    check('the desktop uses the stage volume database', frame.url().includes('db=webxorcism-volume-stage'), frame.url());

    // A normal save must never be touched by a stage run (Core Req 13.6).
    await page.evaluate(() => localStorage.setItem('webxorcism:save', 'NORMAL-SAVE-MARKER'));
    await frame.evaluate(() => window.win98.game.dispatch({ t: 'evidence/tag', fileId: 'stage-marker', tag: 'restore' }));
    await frame.evaluate(async () => {
      window.win98.vfs.write('C:/stage-marker.txt', 'left over');
      await window.win98.vfs.flush();
    });
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const keys = await page.evaluate(() => ({ normal: localStorage.getItem('webxorcism:save'), stage: localStorage.getItem('webxorcism-stage:save') }));
    check('the stage run saves under webxorcism-stage:save', typeof keys.stage === 'string' && keys.stage.includes('stage-marker'));
    check('the normal save is untouched', keys.normal === 'NORMAL-SAVE-MARKER', String(keys.normal));
    const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    check('the normal volume database is not opened by a stage run', !dbs.includes('webxorcism-volume'), dbs.join(','));

    // A second jump in the same browser profile starts clean: no stage save state, no stage files left,
    // and the normal save is still untouched.
    const again = await rejump(page, 's2-safe-mode');
    const tags = await again.page.evaluate(() => window.__webxorcism.store.getState().game.judgements.tags);
    const leftover = await again.frame.evaluate(() => window.win98.vfs.exists('C:/stage-marker.txt'));
    const normal = await again.page.evaluate(() => localStorage.getItem('webxorcism:save'));
    check('a new jump starts from a deleted stage save', Object.keys(tags).length === 0, JSON.stringify(tags));
    check('a new jump starts from an empty stage volume', leftover === false);
    check('the normal save survives a second jump', normal === 'NORMAL-SAVE-MARKER', String(normal));
  },
};
