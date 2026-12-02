/**
 * Wiring the bark engine to the running game (stage2 Req 5). The pure planner and queue live in `src/core/barks`;
 * this module supplies the Stage 2 content (the bark index, the accepted pins) and maps game and sim events to
 * bark events, then feeds the queue. The HUD (increment 7) polls the queue with a clock and shows the line.
 */
import type { EventBus, Unsubscribe } from '../../core/bus';
import type { SeraEvents } from '../../core/events';
import type { GameAction } from '../../core/game-actions';
import type { GameState } from '../../core/game-state';
import type { SimAction } from '../../core/sim/actions';
import type { Store } from '../../core/store';
import { createBarkQueue, planBark, type BarkEvent, type BarkIndex, type BarkQueue, type ExpectedPins } from '../../core/barks';
import { BARKS, GENERIC_BARKS, NEUTRAL_BARK_KEYS } from './barks';
import { TIMELINE_EXPECTED } from './story';

export const BARK_INDEX: BarkIndex = { barks: BARKS, generic: GENERIC_BARKS, neutral: NEUTRAL_BARK_KEYS };
export const EXPECTED_PINS: ExpectedPins = TIMELINE_EXPECTED as unknown as ExpectedPins;

/** Map a successful game action to the bark event it should trigger, or null when the action has no bark. */
export function barkEventForAction(action: GameAction): BarkEvent | null {
  switch (action.t) {
    case 'timeline/pin':
      return { action: 'pin', record: action.recordId, slotId: action.slotId };
    case 'evidence/tag':
      return { action: 'tag', record: action.fileId, detail: action.tag };
    case 'evidence/stage-clean':
      return { action: 'stage-clean', record: action.fileId };
    case 'log/flag':
      return { action: 'flag', record: action.rowId };
    case 'discover':
      return { action: 'discover', record: action.id };
    default:
      return null; // untag, inspect, custody notes and report edits make no bark
  }
}

/** Map a sim change to a bark event. Only changes with a scripted bark produce one (the planner returns null otherwise). */
export function barkEventForSim(type: string, sim: GameState['sim'], action?: SimAction): BarkEvent | null {
  if (type === 'net/set-lan') return { action: 'sim', record: 'net/set-lan', detail: sim.network.link.plugged ? 'plugged' : 'unplugged' };
  if (action?.t === 'db/drop-user') return { action: 'sim', record: type, detail: `${action.user}@${action.host}` };
  return { action: 'sim', record: type };
}

export function barkEventForDenied(code: string | undefined): BarkEvent | null {
  return code ? { action: 'denied', record: code } : null;
}

export interface BarkController {
  poll(now: number): ReturnType<BarkQueue['poll']>;
  setNarration(active: boolean): void;
  queue: BarkQueue;
  dispose: Unsubscribe;
}

/**
 * Subscribe to the game and sim events and feed the queue. `now` is injected (the HUD passes a clock), so this
 * stays testable without a real timer. Barks fire only for successful, state-changing actions, because the
 * bridge and the sim kernel emit `game:action` and `sim:changed` only then.
 */
export function createBarkController(deps: {
  bus: EventBus<SeraEvents>;
  store: Store<GameState>;
  now: () => number;
  queue?: BarkQueue;
}): BarkController {
  const queue = deps.queue ?? createBarkQueue();
  const offer = (ev: BarkEvent | null) => {
    if (!ev) return;
    const bark = planBark(ev, EXPECTED_PINS, BARK_INDEX);
    if (bark) queue.push(bark, deps.now());
  };

  const offs: Unsubscribe[] = [
    deps.bus.on('game:action', ({ action, result }) => {
      if (result.ok) offer(barkEventForAction(action));
    }),
    deps.bus.on('sim:changed', ({ type, action }) => offer(barkEventForSim(type, deps.store.getState().sim, action))),
    deps.bus.on('sim:denied', ({ code }) => offer(barkEventForDenied(code))),
  ];

  return {
    poll: (now) => queue.poll(now),
    setNarration: (active) => queue.setNarration(active),
    queue,
    dispose: () => offs.forEach((off) => off()),
  };
}
