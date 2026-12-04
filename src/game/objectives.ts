/** Every objective of the game in play order: Stage 1, then Stage 2. */
import type { ObjectiveDef } from '../core/objectives/types';
import { STAGE1_OBJECTIVES } from './stage1/objectives';
import { OBJECTIVES as STAGE2_OBJECTIVES } from './stage2/objectives';

export const GAME_OBJECTIVES: readonly ObjectiveDef[] = [...STAGE1_OBJECTIVES, ...STAGE2_OBJECTIVES];

/** Every terminal path an item asks the bridge to report on. */
export const WATCHED_PATHS: readonly string[] = [...new Set(GAME_OBJECTIVES.flatMap((o) => o.items.flatMap((i) => i.watchPaths ?? [])))];
