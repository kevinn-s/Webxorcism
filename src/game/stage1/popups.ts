/**
 * Which pop-up the flood shows next (stage1 Req 4). The list is data (`text/popups.json`) for the author to edit.
 * `system` pop-ups are genuine Windows errors; `malware` pop-ups are the haunting's own voice. The flood opens with
 * real-looking errors, so it first reads as a machine failing, and turns into the malware's voice as it goes on.
 *
 * `popupFor(n)` is a pure function of the pop-up number and the seed, so a replay shows the same pop-ups.
 */
import { createRandom } from '../../../apps/story/random.js';
import list from './text/popups.json';

export type PopupKind = 'system' | 'malware';
export interface PopupDef {
  readonly id: string;
  readonly kind: PopupKind;
  readonly icon: 'error' | 'warning';
  readonly title: string;
  readonly text: string;
}

export const POPUPS: readonly PopupDef[] = list as readonly PopupDef[];

/** The first pop-ups are all system errors. */
export const SYSTEM_ONLY_COUNT = 4;
/** The chance that a pop-up speaks in the malware's voice starts here and rises, to the cap. */
const MALWARE_CHANCE_START = 0.2;
const MALWARE_CHANCE_RISE = 0.03;
const MALWARE_CHANCE_CAP = 0.7;

export const malwareChance = (n: number) => (n < SYSTEM_ONLY_COUNT ? 0 : Math.min(MALWARE_CHANCE_CAP, MALWARE_CHANCE_START + (n - SYSTEM_ONLY_COUNT) * MALWARE_CHANCE_RISE));

export function popupFor(n: number, seed = 1): PopupDef {
  const rng = createRandom((seed * 7919 + n * 104729) >>> 0);
  const kind: PopupKind = rng.chance(malwareChance(n)) ? 'malware' : 'system';
  const pool = POPUPS.filter((p) => p.kind === kind);
  // Walk the pool from a seeded start, so consecutive pop-ups of one kind differ.
  const offset = rng.int(0, pool.length - 1);
  return pool[(offset + Math.floor(n / 2)) % pool.length]!;
}

/** Where on the desktop pop-up `n` opens, as fractions of the free area (0 to 1), seeded. */
export function popupSpot(n: number, seed = 1): { x: number; y: number } {
  const rng = createRandom((seed * 31 + n * 2654435761) >>> 0);
  return { x: rng.next(), y: rng.next() };
}
