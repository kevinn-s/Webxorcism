/**
 * The event map of the core bus. Grows with each increment; only events that something emits are listed.
 */
import type { BusErrorEvents } from './bus';
import type { ActionResult, GameAction } from './game-actions';

export interface SeraEvents extends BusErrorEvents {
  'host:ready': { packagesFailed: string[] };
  /** A game action from an app was applied or refused. The bark planner (increment 6) listens here. */
  'game:action': { action: GameAction; result: ActionResult };
  'game:action-refused': { reason: string };
  'sys:storage-error': { message: string };
  /** A stage jump finished: state applied, files written, windows opened (Core design rule 4, last step). */
  'checkpoint:applied': { id: string; problems: string[] };
}
