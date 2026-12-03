/**
 * When the Browser hangs (stage1 Req 1). The site itself (which pages are cursed) is in `website.ts`. The virus
 * has changed the page source, so the cursed page shows whenever the site loads (decision S1-3).
 */
import { createRandom } from '../../../apps/story/random.js';


/** Set once the Browser has loaded the horror page. */
export const HORROR_SEEN_FLAG = 'stage1:horror-page-shown';
/** Set when the site has been made safe again (plot step 13, not built yet). */
export const SITE_FIXED_FLAG = 'stage1:site-fixed';

/** The site is still modified: not fixed, and Stage 1 is not over. */
export const siteIsModified = (flags: Readonly<Record<string, unknown>>) => flags[SITE_FIXED_FLAG] !== true && flags['stage1:complete'] !== true;

/** The Browser hangs this long (ms) after the horror page loads. Both ends are in the requirement: 4 to 8 seconds. */
export const FREEZE_MIN_MS = 4000;
export const FREEZE_MAX_MS = 8000;

/** The delay for the `n`th load, seeded, so a replay hangs at the same moments. */
export function freezeDelay(seed: number, n: number): number {
  return createRandom((seed * 7907 + n * 15485863) >>> 0).int(FREEZE_MIN_MS, FREEZE_MAX_MS);
}
