/**
 * Typed access to the one story file. The data lives in `apps/story/` (plain JavaScript, so the apps inside the
 * desktop iframe can import it too, Core Req 14.6). Game code imports from here.
 *
 * `STORY.examiner` is kept for the bridge; the Forensic Viewer's own `STORY` is now built from the same file.
 */
import { EXAMINER } from '../../../apps/story/index.js';

export * from '../../../apps/story/index.js';
export const STORY = Object.freeze({ examiner: EXAMINER });
