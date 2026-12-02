/**
 * The wiper's look (plot step 25), as pure functions: how much of a text is eaten at each step, and which of the
 * desktop's things go. The bridge applies these to the desktop document; nothing here touches the DOM.
 */
import { createRandom } from '../../../apps/story/random.js';

/** Characters the wiper writes over text. */
export const GARBLE = '▓▒░█¥§¶Ð╬¿Ø¤ß';

/** Fraction of the wipe done after `step` of `of` steps (0 to 1). */
export const wipeProgress = (step: number, of: number) => Math.max(0, Math.min(1, of <= 0 ? 1 : step / of));

/**
 * Overwrite part of `text`. Each non-space character is replaced with probability `amount` (0 to 1). The result has
 * the same length, so layouts do not jump, and the same text, amount and seed give the same result.
 */
export function garble(text: string, amount: number, seed: number): string {
  if (amount <= 0) return text;
  const rng = createRandom(seed >>> 0);
  let out = '';
  for (const ch of text) out += ch !== ' ' && rng.chance(Math.min(1, amount)) ? GARBLE[rng.int(0, GARBLE.length - 1)]! : ch;
  return out;
}

/** How far a window is torn at this progress, in degrees of skew and px of shift. Zero until a quarter of the way. */
export function tearFor(progress: number, seed: number): { skew: number; shift: number } {
  const p = Math.max(0, (progress - 0.25) / 0.75);
  if (p <= 0) return { skew: 0, shift: 0 };
  const rng = createRandom(seed >>> 0);
  const sign = rng.chance(0.5) ? 1 : -1;
  return { skew: Number((sign * rng.next() * 6 * p).toFixed(2)), shift: Math.round(sign * rng.next() * 40 * p) };
}

/** Whether a desktop icon is already gone at this progress. The icons disappear in the second half, in a seeded order. */
export function iconGone(progress: number, seed: number): boolean {
  if (progress < 0.5) return false;
  return createRandom(seed >>> 0).next() < (progress - 0.5) / 0.5;
}
