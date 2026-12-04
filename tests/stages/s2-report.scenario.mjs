// The Incident Report (stage2 Phase 5): five answers and a lesson, written into the game state, then submitted.
export default {
  checkpoint: 's2-safe-mode',
  async expect({ page, frame, check }) {
    const report = () => page.evaluate(() => window.__webxorcism.store.getState().game.report);
    await frame.evaluate(() => window.win98.open('incident-report'));
    await frame.waitForSelector('#ir-who', { timeout: 8000 });
    check('the app is on the Start menu and the desktop', await frame.evaluate(() => (window.win98.programExtras ?? []).some((p) => p.id === 'incident-report') && (window.win98.desktopExtras ?? []).some((p) => p.id === 'incident-report')));
    check('submit is off while the report is empty', await frame.locator('.ir button', { hasText: 'Submit report' }).isDisabled());
    for (const field of ['who', 'what', 'where', 'why', 'how']) {
      await frame.fill(`#ir-${field}`, `the ${field}`);
      await frame.locator(`#ir-${field}`).blur();
    }
    check('each answer is saved in the game state when the field loses focus', (await report()).how === 'the how' && (await report()).who === 'the who');
    check('submit is still off without a lesson', await frame.locator('.ir button', { hasText: 'Submit report' }).isDisabled());
    await frame.fill('#ir-lesson', '<b>An alert for failed backups</b>');
    await frame.locator('.ir button', { hasText: 'Add' }).click();
    check('a lesson is added as text, never as markup', (await report()).lessons[0] === '<b>An alert for failed backups</b>' && (await frame.locator('.ir li b').count()) === 0);
    check('submit turns on', await frame.locator('.ir button', { hasText: 'Submit report' }).isEnabled());
    await frame.locator('.ir button', { hasText: 'Submit report' }).click();
    check('submitting seals the report', (await report()).submitted === true && (await frame.locator('#ir-who').isDisabled()));
    // Closing and opening again shows the same report.
    await frame.evaluate(async () => { for (const w of window.win98.wm.list().filter((x) => x.appId === 'incident-report')) await window.win98.wm.close(w, { force: true }); });
    await frame.evaluate(() => window.win98.open('incident-report'));
    await frame.waitForSelector('#ir-who', { timeout: 8000 });
    check('reopened, it shows what was written', (await frame.inputValue('#ir-how')) === 'the how' && (await frame.locator('#ir-how').isDisabled()));
  },
};
