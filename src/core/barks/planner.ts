/**
 * The pure bark planner (stage2 Req 5.1 to 5.5): decide the outcome of a judgement and the text key to show.
 * No randomness, no clock, no state: the same event and index always plan the same bark.
 *
 * Outcome:
 * - pin: right when the pinned record belongs in the slot it was pinned to, otherwise wrong.
 * - every other action: the outcome of the scripted bark that matches it; with no scripted match, wrong
 *   (a neutral line), because a mundane action should read as ordinary, not as a discovery.
 *
 * Key:
 * - the scripted bark for (action, record, detail, outcome) if there is one;
 * - otherwise the generic line for (action, outcome). A generic wrong line is marked `neutral`, so the queue
 *   rotates it through the neutral variants and two wrong actions in a row do not read identically.
 */
import type { Bark, BarkEvent, BarkIndex, BarkOutcome, ExpectedPins } from './types';

const matches = (def: { records: readonly string[]; detail?: readonly string[] }, record: string, detail?: string) =>
  def.records.includes(record) && (def.detail === undefined || (detail !== undefined && def.detail.includes(detail)));

/** The outcome of a pin: right only when the record is one the slot accepts. */
export function pinOutcome(slotId: string | undefined, record: string, expected: ExpectedPins): BarkOutcome {
  return slotId !== undefined && (expected[slotId] ?? []).includes(record) ? 'right' : 'wrong';
}

export function planBark(ev: BarkEvent, expected: ExpectedPins, index: BarkIndex): Bark | null {
  const base = { action: ev.action, record: ev.record };

  if (ev.action === 'pin') {
    const outcome = pinOutcome(ev.slotId, ev.record, expected);
    const scripted = index.barks.find((b) => b.action === 'pin' && b.outcome === outcome && matches(b, ev.record, ev.detail));
    if (scripted) return { ...base, outcome, key: scripted.key, neutral: false };
    const generic = index.generic.find((g) => g.action === 'pin' && g.outcome === outcome);
    return generic ? { ...base, outcome, key: generic.key, neutral: outcome === 'wrong' } : null;
  }

  // Every other action: a scripted bark carries its own outcome; without one the action is ordinary (neutral).
  const scripted = index.barks.find((b) => b.action === ev.action && matches(b, ev.record, ev.detail));
  if (scripted) return { ...base, outcome: scripted.outcome, key: scripted.key, neutral: false };
  const generic = index.generic.find((g) => g.action === ev.action && g.outcome === 'wrong');
  return generic ? { ...base, outcome: 'wrong', key: generic.key, neutral: true } : null;
}
