/**
 * Background packet traffic for the Activity counters. It only feeds `store.recordTraffic`, which ignores
 * packets while the adapter is not connected, so Disable or an unplugged cable freezes the counters.
 * Deterministic (fixed-seed LCG) so two runs of the same stage show the same numbers.
 * Game logic can stop it and drive the counters itself (for example a burst while the malware calls home).
 *
 * @param {{ recordTraffic(p: { sent?: number, received?: number }): boolean }} store
 * @param {{ intervalMs?: number, seed?: number }} [options]
 */
export function createTrafficSimulator(store, { intervalMs = 1000, seed = 98 } = {}) {
  let rng = seed >>> 0 || 1;
  const next = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 2 ** 32;
  };
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  const tick = () => {
    // A quiet server: a few packets out, a few more in (requests are small, responses carry the pages).
    store.recordTraffic({ sent: 1 + Math.floor(next() * 4), received: 2 + Math.floor(next() * 6) });
  };
  return {
    start() {
      if (timer === null) timer = setInterval(tick, intervalMs);
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
    get running() {
      return timer !== null;
    },
    /** One step now (used by tests and stages instead of waiting for the timer). */
    tick
  };
}
