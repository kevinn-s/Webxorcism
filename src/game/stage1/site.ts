/**
 * When the Browser shows the site, and when it hangs (stage1 Req 1). The virus has changed the page source, so the
 * site shows its horror version whenever it loads (decision S1-3), until the player has dealt with it.
 *
 * STAND-IN: the author's site does not exist yet, so `SITE_URL_PATTERNS` matches the placeholder page in the web
 * root. Replace the patterns with the real address when the site is provided (stage1 Req 11.1).
 */
import { createRandom } from '../../../apps/story/random.js';

/**
 * The addresses that show the horror version of the site: the home page, the about page and the news page of the
 * placeholder site. The gallery shows a plugin error instead (plot step 13) and a missing page shows the Browser's own
 * "cannot be displayed", so neither hangs the Browser.
 */
export const HORROR_URL_PATTERNS: readonly RegExp[] = [
  /^(?:file:\/*)?[a-z]:[\\/]var[\\/]www[\\/]html[\\/](?:index|about|news)\.html?$/i,
  /^https?:\/\/(?:www\.)?sera-?ws01(?:[:/]|$)/i,
];

export const isHorrorUrl = (url: string) => HORROR_URL_PATTERNS.some((re) => re.test(url.trim()));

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
