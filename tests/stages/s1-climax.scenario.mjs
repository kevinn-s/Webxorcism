// The climax, entered by a jump (webxorcism-stage1 S1-3, S1-4, S1-5): the helper forks, pop-ups open, the glitch
// layer rises, and it all runs on into the lockout. Also: a reload in the middle resumes instead of restarting.
export default {
  checkpoint: 's1-climax',

  async expect({ page, frame, check, rejump }) {
    const state = () => page.evaluate(() => window.__webxorcism.store.getState());
    check('the jump lands in the climax', await page.evaluate(() => window.__webxorcism.haunting().phase() === 'climax'));
    const before = (await state()).sim.processes.length;
    await page.evaluate(() => window.__webxorcism.time.advance(8000));
    await page.waitForTimeout(600);
    check('the helper multiplies', (await state()).sim.processes.length > before + 10);
    check('pop-ups open', (await frame.evaluate(() => document.querySelectorAll('.window .dialog-body').length)) > 0);
    check('the glitch is on', await page.evaluate(() => document.getElementById('fx-glitch').classList.contains('on')));
    check('Start is still there until the wipe', (await frame.evaluate(() => getComputedStyle(document.querySelector('#start-button')).display)) !== 'none');

    // Pop-ups are windows without a taskbar button, and closing one frees a slot.
    const closed = await frame.evaluate(async () => {
      const w = window.win98.wm.list().find((x) => !x.task && x.body.classList.contains('dialog-body'));
      if (!w) return false;
      await window.win98.wm.close(w, { force: true });
      return w.closed;
    });
    check('a pop-up can be closed', closed);

    await page.evaluate(() => window.__webxorcism.time.advance(30000));
    await page.waitForFunction(() => window.__webxorcism.haunting().phase() === 'lockout', null, { timeout: 8000 });
    check('it runs on into the wipe and the lockout', true);
    check('the helper stopped at its cap', (await state()).sim.processes.filter((p) => p.name === 'apache_helper.exe').length === 61);

    // Reload during the lockout: the save remembers the phase, so the lockout comes straight back.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const again = await rejump(page, 's1-lockout');
    check('a jump in the lockout shows the block at once', await again.page.evaluate(() => document.getElementById('fx-input')?.classList.contains('on')));
  },
};
