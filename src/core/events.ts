/**
 * The event map of the core bus. Grows with each increment; only events that something emits are listed.
 */
import type { BusErrorEvents } from './bus';
import type { ActionResult, GameAction } from './game-actions';
import type { SimAction } from './sim/actions';

export interface SeraEvents extends BusErrorEvents {
  'host:ready': { packagesFailed: string[] };
  /** A game action from an app was applied or refused. The bark planner (increment 6) listens here. */
  'game:action': { action: GameAction; result: ActionResult };
  'game:action-refused': { reason: string };
  'sys:storage-error': { message: string };
  /** The sim changed through `simStep` (Core Req 14.3). */
  'sim:changed': { type: string; action?: SimAction };
  /** `simStep` refused an action. `reason` is the text an app shows, for example "Access is denied." */
  'sim:denied': { type: string; reason: string; code?: string };
  /** A stage jump finished: state applied, files written, windows opened (Core design rule 4, last step). */
  'checkpoint:applied': { id: string; problems: string[] };
}
