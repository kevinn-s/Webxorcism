/** fast-check run count: 200 locally, overridden in CI with FC_NUM_RUNS=1000 (Core Req 19.1). */
export const RUNS = Number(process.env.FC_NUM_RUNS ?? 200);
export const fcOpts = { numRuns: RUNS };
