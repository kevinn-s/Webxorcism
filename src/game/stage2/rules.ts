/**
 * Stage 2 story rules for `simStep` (Core Req 14.2): behaviour that belongs to the story, not to the OS.
 * The first matching rule wins; the default reducer handles everything else.
 */
import { defaultReduce, type SimRule } from '../../core/sim/step';

/** Phase 3 keeps the evidence first: the dropper and the payload cannot be deleted until a defanged copy exists. */
export const evidenceFirstRule: SimRule = {
  id: 'stage2/evidence-first',
  applies: (s, a) =>
    a.t === 'binary/delete' &&
    s.binaries.some((b) => b.present && b.path.toLowerCase() === a.path.toLowerCase() && (b.role === 'stager' || b.role === 'payload') && !b.sampleKept),
  run: (s) => ({ state: s, result: { ok: false, reason: 'Access is denied.', code: 'evidence-not-kept' } }),
};

/**
 * `sfc` and `chkdsk` rewrite disk structures, so repairing before the salvage destroys the Shadow Copies and
 * the data of deleted files (game-plot.md 2.4). Only a repair that changed something has this cost.
 */
export const repairDestroysShadowCopiesRule: SimRule = {
  id: 'stage2/repair-destroys-shadow-copies',
  applies: (s, a) => (a.t === 'repair/sfc' || a.t === 'repair/chkdsk') && s.shadowCopies.length > 0,
  run: (s, a) => {
    const out = defaultReduce(s, a);
    if (!out.result.ok || out.state === s) return out;
    return { state: { ...out.state, shadowCopies: [] }, result: out.result };
  },
};

export const STAGE2_RULES: readonly SimRule[] = [evidenceFirstRule, repairDestroysShadowCopiesRule];
