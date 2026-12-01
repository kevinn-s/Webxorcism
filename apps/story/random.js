/**
 * Seeded pseudo-random numbers (mulberry32). The same seed always gives the same sequence, so the story's
 * generated logs are identical on every load (Core Req 14.6). The default seed is 1, as in stage mode.
 */
export const DEFAULT_SEED = 1;

/** @param {number} [seed] */
export function createRandom(seed = DEFAULT_SEED) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [min, max], both included. */
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: list => list[Math.floor(next() * list.length)],
    chance: p => next() < p
  };
}
