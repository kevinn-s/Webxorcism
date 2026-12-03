// The lockout, entered by a jump (webxorcism-stage1 S1-6 and S1-8). The wiper's damage is written on the way in,
// input is dead, and with nobody holding the key the PC turns off by itself after 60 seconds, with no failed state.
export default {
  checkpoint: 's1-lockout',

  async expect({ page, frame, check }) {
    const state = () => page.evaluate(() => window.__webxorcism.store.getState());
    check('the jump lands in the lockout', await page.evaluate(() => window.__webxorcism.haunting().phase() === 'lockout'));
    check('the damage the wiper would have written is there', (await state()).sim.damage.lockedDirs.length === 2);
    check('Start is gone and input is blocked', (await frame.evaluate(() => getComputedStyle(document.querySelector('#start-button')).display)) === 'none' && (await page.evaluate(() => document.getElementById('fx-input').classList.contains('on'))));
    check('the prompt names the key', await page.evaluate(() => document.querySelector('#fx-input .qta p').textContent.includes('SPACE')));

    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    check('other keys do nothing', await page.evaluate(() => window.__webxorcism.haunting().phase() === 'lockout'));

    await page.evaluate(() => window.__webxorcism.time.advance(54000));
    await page.waitForTimeout(400);
    check('54 seconds in (real time keeps running too, so this leaves a margin), the PC is still on', (await state()).sim.power === 'on');
    await page.evaluate(() => window.__webxorcism.time.advance(8000));
    await page.waitForFunction(() => window.__webxorcism.haunting().phase() === 'done', null, { timeout: 5000 });
    const end = await state();
    check('after 60 seconds the PC turns off by itself', end.sim.power === 'off');
    check('Stage 1 is complete, the same as after a hold', end.flags['stage1:complete'] === true && end.flags['stage1:haunting'] === 'done');
    check('the screen goes dark', await page.evaluate(() => document.getElementById('fx-input').classList.contains('off')));
    // Stage 2 begins on the same dark screen: the boot loop takes over, waiting for the LAN cable and the power.
    await page.waitForFunction(() => window.__webxorcism.boot()?.shown() === 'off', null, { timeout: 5000 });
    check('the boot loop takes over on the dark screen', true);
    await page.waitForFunction(() => !document.getElementById('fx-input'), null, { timeout: 5000 });
    check('and the Stage 1 input block has let go of the keys', true);
  },
};
