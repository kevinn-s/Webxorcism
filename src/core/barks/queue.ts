/**
 * The bark queue (stage2 Req 5.6, 5.7; Property S2-P6). Paces the subtitles so fast clicking does not stack
 * them. Pure state in a closure, driven by an injected `now`, so tests feed timestamps and the HUD feeds a clock.
 *
 * Guarantees, for any sequence of pushes and polls:
 * - displayed barks are at least `minGapMs` apart;
 * - the same bark (action, record, outcome) is not displayed twice within `dedupeMs`;
 * - at most one bark is pending (a newer push replaces an older pending one);
 * - no bark is displayed while a narration line is showing (narration takes priority, Req 5.7).
 *
 * A neutral bark's displayed line rotates through `neutral` variants, so repeated wrong actions vary.
 */
import { BARK_DEDUPE_MS, BARK_MIN_GAP_MS, type Bark } from './types';

export interface BarkQueueOptions {
  minGapMs?: number;
  dedupeMs?: number;
  /** The neutral variant keys, rotated for neutral barks. Falls back to the bark's own key when empty. */
  neutral?: readonly string[];
}

export interface ShownBark {
  readonly key: string;
  readonly action: string;
  readonly record: string;
  readonly outcome: Bark['outcome'];
}

export interface BarkQueue {
  /** Offer a planned bark. Dropped if the same bark was shown within `dedupeMs`; otherwise it becomes pending. */
  push(bark: Bark, now: number): void;
  /** The bark to display now, or null if none is due (gap not elapsed, nothing pending, or narration showing). */
  poll(now: number): ShownBark | null;
  /** A narration line blocks barks while it is showing. */
  setNarration(active: boolean): void;
  pendingCount(): 0 | 1;
}

const dedupeKey = (b: { action: string; record: string; outcome: string }) => `${b.action}|${b.record}|${b.outcome}`;

export function createBarkQueue(opts: BarkQueueOptions = {}): BarkQueue {
  const minGapMs = opts.minGapMs ?? BARK_MIN_GAP_MS;
  const dedupeMs = opts.dedupeMs ?? BARK_DEDUPE_MS;
  const neutral = opts.neutral ?? [];
  let pending: Bark | null = null;
  let lastEmitAt: number | null = null;
  let narration = false;
  let neutralCursor = 0;
  const shownAt = new Map<string, number>();

  return {
    push(bark, now) {
      const last = shownAt.get(dedupeKey(bark));
      if (last !== undefined && now - last < dedupeMs) return; // just said this
      pending = bark; // at most one pending; a newer push wins
    },
    poll(now) {
      if (narration || !pending) return null;
      if (lastEmitAt !== null && now - lastEmitAt < minGapMs) return null;
      const bark = pending;
      pending = null;
      lastEmitAt = now;
      shownAt.set(dedupeKey(bark), now);
      const key = bark.neutral && neutral.length ? neutral[neutralCursor++ % neutral.length]! : bark.key;
      return { key, action: bark.action, record: bark.record, outcome: bark.outcome };
    },
    setNarration(active) {
      narration = active;
    },
    pendingCount() {
      return pending ? 1 : 0;
    },
  };
}
