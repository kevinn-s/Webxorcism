import { describe, expect, it } from 'vitest';
import { STAGE_SAVE_KEY, SAVE_KEY } from '../../src/core/save';
import { STAGE_VOLUME_DB, VOLUME_DB, planBoot, settingsKeyFor } from '../../src/scene/stage';
import { applyCheckpointToDesktop } from '../../src/bridge/checkpoint-desktop';
import { resolveCheckpoint, type CheckpointDef } from '../../src/core/checkpoint';
import { CHECKPOINTS } from '../../src/game/checkpoints';
// The real upstream volume (Core Req 11.6), constructed without IndexedDB.
import { VirtualFileSystem, storageNames } from '../../vendor/win98/packages/core/index.js';

function env(search: string, enabled = true) {
  const removed: string[] = [];
  const deleted: string[] = [];
  return {
    removed,
    deleted,
    env: {
      search,
      enabled,
      list: CHECKPOINTS,
      storage: { removeItem: (k: string) => void removed.push(k) },
      deleteDatabase: async (name: string) => void deleted.push(name),
    },
  };
}

describe('stage mode', () => {
  it('normal boot: no checkpoint, normal save key and volume, nothing cleared', async () => {
    const t = env('');
    const plan = await planBoot(t.env);
    expect(plan).toEqual({ ok: true, value: { stage: false, checkpoint: null, saveKey: SAVE_KEY, volumeDb: VOLUME_DB } });
    expect(t.removed).toEqual([]);
    expect(t.deleted).toEqual([]);
  });

  it('production ignores ?stage= (Core Req 13.5)', async () => {
    const t = env('?stage=s2-safe-mode', false);
    const plan = await planBoot(t.env);
    expect(plan.ok && plan.value.stage).toBe(false);
    expect(t.deleted).toEqual([]);
  });

  it('a stage jump uses and clears the stage storage only (Core Req 13.6)', async () => {
    const t = env('?stage=s2-safe-mode');
    const plan = await planBoot(t.env);
    expect(plan.ok && plan.value).toMatchObject({ stage: true, saveKey: STAGE_SAVE_KEY, volumeDb: STAGE_VOLUME_DB });
    expect(plan.ok && plan.value.checkpoint?.id).toBe('s2-safe-mode');
    expect(t.removed).toEqual([STAGE_SAVE_KEY, settingsKeyFor(STAGE_VOLUME_DB)]);
    expect(t.deleted).toEqual([STAGE_VOLUME_DB]);
  });

  it('an unknown or malformed id is refused before anything is cleared', async () => {
    for (const search of ['?stage=nope', '?stage=..%2F..', '?stage=']) {
      const t = env(search);
      const plan = await planBoot(t.env);
      expect(plan.ok).toBe(false);
      expect(t.deleted).toEqual([]);
    }
  });

  it('P-03: storage names follow the db parameter and refuse unsafe values', () => {
    expect(storageNames('')).toEqual({ db: 'webxorcism-volume', settingsKey: 'webxorcism-volume:settings' });
    expect(storageNames('?db=webxorcism-volume-stage')).toEqual({ db: STAGE_VOLUME_DB, settingsKey: settingsKeyFor(STAGE_VOLUME_DB) });
    expect(storageNames('?db=../../x').db).toBe('webxorcism-volume');
    expect(storageNames('?db=' + 'a'.repeat(65)).db).toBe('webxorcism-volume');
  });

  it('writes checkpoint files through PosixFs onto the real upstream volume and opens windows', async () => {
    const vfs = new VirtualFileSystem();
    vfs.seed();
    const opened: string[] = [];
    const list: CheckpointDef[] = [
      { id: 'a', order: 0, title: 'A', summary: 'a', files: { '/Windows/Temp/wdog.exe': 'MZ', '/srv/new/dir/note.txt': 'hi' }, open: [{ appId: 'terminal' }] },
    ];
    const cp = resolveCheckpoint(list, 'a');
    if (!cp.ok) throw new Error('resolve failed');
    const problems = await applyCheckpointToDesktop({ vfs, open: (id) => void opened.push(id) }, cp.value);
    expect(problems).toEqual([]);
    expect(vfs.stat('C:/Windows/Temp/wdog.exe')?.content).toBe('MZ');
    expect(vfs.stat('C:/srv/new/dir/note.txt')?.content).toBe('hi');
    expect(opened).toEqual(['terminal']);
  });

  it('reports a file it cannot write instead of throwing', async () => {
    const vfs = new VirtualFileSystem();
    vfs.seed();
    vfs.write('C:/locked.txt', 'x');
    vfs.setAttributes('C:/locked.txt', { readonly: true });
    const list: CheckpointDef[] = [{ id: 'a', order: 0, title: 'A', summary: 'a', files: { '/locked.txt': 'y' } }];
    const cp = resolveCheckpoint(list, 'a');
    if (!cp.ok) throw new Error('resolve failed');
    const problems = await applyCheckpointToDesktop({ vfs }, cp.value);
    expect(problems).toEqual(['write /locked.txt: EACCES']);
  });
});
