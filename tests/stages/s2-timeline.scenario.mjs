// Phase 2.1 (webxorcism-stage2 Req 1.7, 2.3): from the Safe Mode start, play the timeline objective through the
// real bridge (`sys.game.dispatch`, as the Event Viewer will) and check that the objective engine, wired into the
// running game, completes it, calls `reach`, and moves on. A wrong pin must not finish it.
//
// The record ids are written out on purpose: a scenario is a black-box check against the shipped story.
const ACCEPTED = [
  ['initial-access', 'ev-sec-528-attacker'],
  ['execution', 'ev-sec-592-payload'],
  ['persistence', 'ev-sys-7045-apachehelper'],
  ['account-creation', 'ev-sec-624-svcsys'],
  ['defense-evasion', 'ev-sys-7036-av-stopped'],
  ['wiper-shutdown', 'ev-sys-6008-unexpected'],
];

export default {
  checkpoint: 's2-safe-mode',
  reaches: 's2-timeline',

  async steps({ page, frame, check }) {
    const objectives = () => page.evaluate(() => window.__webxorcism.store.getState().game.objectives);
    const checkpoint = () => page.evaluate(() => window.__webxorcism.store.getState().flags['core:checkpoint']);
    const pin = (slotId, recordId) => frame.evaluate((a) => window.win98.game.dispatch({ t: 'timeline/pin', ...a }), { slotId, recordId });

    check('the timeline objective starts active', (await objectives()).active === 's2-timeline');

    // Five right pins and one record that does not belong in the last slot (an older, unrelated shutdown).
    for (const [slot, id] of ACCEPTED.slice(0, -1)) await pin(slot, id);
    await pin('wiper-shutdown', 'ev-sys-6008-old');
    const wrong = await objectives();
    check('a wrong record in a slot does not complete the objective', wrong.active === 's2-timeline' && !wrong.itemDone['tl-1'], JSON.stringify(wrong.itemDone));
    check('the checkpoint has not moved yet', (await checkpoint()) === 's2-safe-mode');

    await pin('wiper-shutdown', 'ev-sys-6008-unexpected');
    const after = await objectives();
    check('the right record completes the item and the objective', after.itemDone['tl-1'] === true && after.done['s2-timeline'] === true, JSON.stringify(after.done));
    check('the next objective is active and has not been introduced yet', after.active === 's2-origin' && !after.introduced['s2-origin'], after.active);
    check('reach moved the checkpoint to s2-timeline', (await checkpoint()) === 's2-timeline');

    // Progress is monotonic: undoing a pin afterwards does not undo the objective.
    await frame.evaluate(() => window.win98.game.dispatch({ t: 'timeline/unpin', slotId: 'execution' }));
    const undone = await objectives();
    check('removing a pin afterwards does not undo progress', undone.done['s2-timeline'] === true && undone.itemDone['tl-1'] === true && undone.active === 's2-origin');
  },
};
