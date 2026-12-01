// Stage 2 start (webxorcism-stage2 Req 12.1, task 3.5; Core S16).
// Jump to s2-safe-mode and check the end-of-Stage-1 facts, the stage storage isolation, and that each jump
// starts from an empty stage volume and a deleted stage save.
export default {
  checkpoint: 's2-safe-mode',
  reaches: 's2-safe-mode',

  async expect({ page, frame, check, rejump }) {
    const flags = await page.evaluate(() => window.__webxorcism.store.getState().flags);
    check('end-of-Stage-1 facts are set', flags['stage1:malware-planted'] === true && flags['stage1:rogue-wp-admin'] === true && flags['stage1:backup-db-account'] === true && flags['stage1:db-password-rotated'] === false);
    check('LAN was unplugged before power on and the machine is in Safe Mode', flags['stage2:lan-at-power-on'] === 'unplugged' && flags['stage2:boot-mode'] === 'safe');
    const game = await page.evaluate(() => window.__webxorcism.store.getState().game);
    check('no judgement or objective progress yet', Object.keys(game.judgements.tags).length === 0 && Object.keys(game.objectives.done).length === 0);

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
