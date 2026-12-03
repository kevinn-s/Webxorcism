/**
 * Story time for the Terminal. Stage 1 is played at about 14:00 on 21 Nov 2003 (game-plot.md "Timeline anchor"); the
 * clock starts there and runs at real speed, so `find -mtime` and `date` agree with the dates the story gives files.
 */
import { at } from '../../../apps/story/time.js';

export const STORY_START: number = at('2003-11-21 14:00:00');

/** The story time `elapsedMs` after the start. Negative or non-finite elapsed time counts as zero. */
export const storyNow = (start: number, elapsedMs: number): number => start + (Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0);
