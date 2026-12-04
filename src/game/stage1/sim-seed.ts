/**
 * The sim at the start of the haunting: the machine is on, in a normal boot, with the intruder's services, tasks
 * and processes running, and nothing broken yet. The wiper (plot step 25) is what writes the `damage` list that
 * the Stage 2 seed starts with, so this baseline has none.
 *
 * It is built from the Stage 2 seed, so the story data (names, paths, logs) cannot drift between the stages.
 * A test checks that this baseline plus the end of Stage 1 equals the Stage 2 seed (S1-P5).
 */
import type { SimState } from '../../core/sim/model';
import { replaySim } from '../../core/sim/step';
import { STAGE2_RULES } from '../stage2/rules';
import { seedStage2Sim } from '../stage2/sim-seed';

export function seedStage1Sim(seed?: number): SimState {
  const end = seedStage2Sim(seed);
  // The server is online while the player works on it (plot step 3 cuts it off); the Stage 2 seed has the adapter down.
  const healthy: SimState = {
    ...end,
    damage: { systemFiles: [], diskErrors: 0, bootSector: false, lockedDirs: [], ownedDirs: [] },
    network: { ...end.network, adapter: { ...end.network.adapter, enabled: true } },
  };
  return replaySim(healthy, [{ t: 'power/on' }, { t: 'boot', mode: 'normal' }], STAGE2_RULES);
}
