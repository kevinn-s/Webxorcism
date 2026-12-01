/**
 * Stage mode (Core design "Checkpoints" rules 3 to 6): `?stage=<id>` starts the game at a checkpoint, in
 * development builds only, with its own save key and volume database so a developer run never touches a real
 * playthrough. Each jump starts from an empty stage volume and a deleted stage save.
 */
import {
  parseStageParam,
  resolveCheckpoint,
  type CheckpointDef,
  type CheckpointError,
  type ResolvedCheckpoint,
} from '../core/checkpoint';
import { err, ok, type Result } from '../core/result';
import { SAVE_KEY, STAGE_SAVE_KEY } from '../core/save';

/** Matches DEFAULT_VOLUME_DB in vendor/win98/packages/core/index.js (patch P-03). */
export const VOLUME_DB = 'webxorcism-volume';
export const STAGE_VOLUME_DB = 'webxorcism-volume-stage';
/** P-03 derives the upstream settings key from the database name. */
export const settingsKeyFor = (db: string) => `${db}:settings`;

export interface BootPlan {
  readonly stage: boolean;
  readonly checkpoint: ResolvedCheckpoint | null;
  readonly saveKey: string;
  readonly volumeDb: string;
}

export interface StageEnv {
  search: string;
  enabled: boolean;
  list: readonly CheckpointDef[];
  storage: { removeItem(key: string): void } | null;
  deleteDatabase: (name: string) => Promise<void>;
}

/** Decide how to boot and, in stage mode, clear the stage storage first (rule 4, steps 1 and 2). */
export async function planBoot(env: StageEnv): Promise<Result<BootPlan, CheckpointError>> {
  const parsed = parseStageParam(env.search, env.enabled, env.list);
  if (!parsed.ok) return parsed;
  if (parsed.value === null) return ok({ stage: false, checkpoint: null, saveKey: SAVE_KEY, volumeDb: VOLUME_DB });
  const resolved = resolveCheckpoint(env.list, parsed.value);
  if (!resolved.ok) return err(resolved.error);
  try {
    env.storage?.removeItem(STAGE_SAVE_KEY);
    env.storage?.removeItem(settingsKeyFor(STAGE_VOLUME_DB));
  } catch {
    // Storage may be unavailable; the stage then runs without persistence.
  }
  await env.deleteDatabase(STAGE_VOLUME_DB);
  return ok({ stage: true, checkpoint: resolved.value, saveKey: STAGE_SAVE_KEY, volumeDb: STAGE_VOLUME_DB });
}

/** Delete an IndexedDB database; resolves on success, error or block so boot never hangs. */
export function deleteIndexedDb(name: string, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = finish;
      req.onerror = finish;
      req.onblocked = finish;
    } catch {
      finish();
    }
    setTimeout(finish, timeoutMs);
  });
}

/** Developer-facing message for a bad `?stage=` value, rendered as plain text. */
export function showStageError(error: CheckpointError, list: readonly CheckpointDef[]): void {
  const pre = document.createElement('pre');
  pre.id = 'stage-error';
  pre.style.cssText = 'position:fixed;inset:0;margin:0;padding:24px;background:#050708;color:#e8e2d0;font:14px/1.5 monospace;z-index:10;overflow:auto';
  pre.textContent = [
    `Stage jump refused: ${error.code} "${error.checkpoint}" (${error.detail}).`,
    '',
    'Known checkpoints:',
    ...list.map((cp) => `  ${cp.id.padEnd(16)} ${cp.title}`),
  ].join('\n');
  document.body.append(pre);
  console.error(pre.textContent);
}
