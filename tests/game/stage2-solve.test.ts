/**
 * The whole of Stage 2 played through the objective engine: every item is finished the way its hints say, with the
 * real Terminal commands, the sim, the game actions the apps send and the files the bridges keep. If a predicate
 * can never become true, or an item needs something the game does not provide, this test stops at that item.
 */
import { describe, expect, it } from 'vitest';
import { bindObjectives } from '../../src/core/objectives/bind';
import { CHECKPOINT_FLAG } from '../../src/core/checkpoint';
import { dispatchGameAction } from '../../src/core/game-actions';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { GAME_OBJECTIVES, WATCHED_PATHS } from '../../src/game/objectives';
import { backupSet } from '../../src/game/stage2/backup-set';
import { DISCOVERY } from '../../src/game/stage2/discoveries';
import { OVERWRITTEN_PHOTOS, PLANTED, REQUIRED, TRAP_DOCUMENTS, originalPath, recoveredPath } from '../../src/game/stage2/salvage';
import {
  BACKDOOR_RULES,
  BINARIES,
  PHASE_NAMES,
  RECOVERED_DIR,
  TIMELINE_EXPECTED,
} from '../../src/game/stage2/story';
import { createText, TEXT_TABLES } from '../../src/game/stage2/text';
import { stage2Params } from '../../src/game/stage2/text/params';
import { STAGE1_OBJECTIVE_TEXT, stage1ObjectiveParams } from '../../src/game/stage1/objective-text';
import { SAFE_BOOT, makeHarness, type Harness } from '../support/command-harness';
import { evidenceName } from '../../src/game/stage2/salvage';

const text = createText({ ...stage2Params(), ...stage1ObjectiveParams() }, { tables: { ...TEXT_TABLES, en: { ...TEXT_TABLES.en, ...STAGE1_OBJECTIVE_TEXT } } });
/** The `$ ...` command lines of an item's third hint, in order. */
const commandsOf = (itemId: string): string[] => [...text.get(`item.${itemId}.hint.3`).matchAll(/`\$ ([^`]+)`/g)].map((m) => m[1]!);

function setup() {
  const h = makeHarness({ sim: SAFE_BOOT });
  h.store.update((s) => ({ ...s, flags: { ...s.flags, [CHECKPOINT_FLAG]: 's2-safe-mode' } }));
  bindObjectives(h.store, GAME_OBJECTIVES, CHECKPOINTS);
  const game = (raw: unknown) => {
    let ok = false;
    h.store.update((s) => {
      const out = dispatchGameAction(s, raw, { now: 1000, examiner: 'test' });
      ok = out.result.ok;
      return out.state;
    });
    return ok;
  };
  /** What the disk watcher reports to the game. */
  const watch = () =>
    h.store.update((s) => ({ ...s, game: { ...s.game, watch: Object.fromEntries(WATCHED_PATHS.map((p) => [p, { exists: h.fs.exists(p) }])) } }));
  const active = () => h.store.getState().game.objectives.active;
  return { h, game, watch, active };
}

async function runAll(h: Harness, lines: readonly string[]) {
  for (const line of lines) {
    const res = await h.run(line);
    expect(res.exitCode, `${line}\n${res.stdout}\n${res.stderr}`).toBe(0);
  }
}

describe('Stage 2, start to finish', () => {
  it('can be completed by following the hints', async () => {
    const { h, game, watch, active } = setup();
    expect(active()).toBe('s2-timeline');

    // 2.1 The timeline: the first accepted record of every slot.
    for (const [slotId, ids] of Object.entries(TIMELINE_EXPECTED)) game({ t: 'timeline/pin', slotId, recordId: (ids as readonly string[])[0] });
    expect(active(), 'timeline').toBe('s2-origin');

    // 2.2 The origin: read the stager, look at the payload's bytes, and set both aside.
    const stager = (BINARIES as readonly { id: string; role: string }[]).find((b) => b.role === 'stager')!.id;
    const payload = (BINARIES as readonly { id: string; role: string }[]).find((b) => b.role === 'payload')!.id;
    game({ t: 'evidence/inspect', fileId: stager, tab: 'text' });
    game({ t: 'evidence/tag', fileId: stager, tag: 'evidence', fileName: 'upd_check.bat', filePath: 'C:/SERA/Temp' });
    game({ t: 'evidence/inspect', fileId: payload, tab: 'hex' });
    game({ t: 'evidence/tag', fileId: payload, tag: 'evidence', fileName: 'msupd32.exe', filePath: 'C:/SERA/Temp' });
    expect(active(), 'origin').toBe('s2-persistence');

    // 2.3 Persistence: the Terminal items, the hosts file, the firewall exceptions.
    for (const id of ['pe-1', 'pe-2', 'pe-3', 'pe-4', 'pe-5']) await runAll(h, commandsOf(id));
    await runAll(h, commandsOf('pe-6'));
    for (const rule of BACKDOOR_RULES as readonly { discovery: string }[]) game({ t: 'discover', id: rule.discovery, via: 'netpanel:properties' });
    expect(active(), 'persistence').toBe('s2-salvage');

    // 2.4 Salvage: the disk, the needed files, the planted ones, the clean versions.
    game({ t: 'discover', id: DISCOVERY.diskSourceAdded, via: 'forensics' });
    for (const id of REQUIRED) game({ t: 'evidence/tag', fileId: id, tag: 'restore', fileName: id, filePath: id });
    for (const id of PLANTED) game({ t: 'evidence/tag', fileId: id, tag: 'evidence', fileName: id, filePath: id });
    for (const id of OVERWRITTEN_PHOTOS) game({ t: 'evidence/stage-clean', fileId: id });
    expect(active(), 'salvage').toBe('s2-eradicate');

    // 3.1 Eradication.
    await runAll(h, commandsOf('er-1'));
    // The hint says "and the same for" the payload: the second rename is not written out.
    const params = stage2Params();
    await runAll(h, [`mv "${params.triagePath}\\${params.payloadName}" "${params.triagePath}\\${params.payloadName}${PHASE_NAMES.sampleExtension}"`]);
    for (const id of ['er-2', 'er-3', 'er-4', 'er-5', 'er-6', 'er-7']) await runAll(h, commandsOf(id));
    await h.run('cat /SERA/system32/drivers/etc/hosts');
    // er-8: the hosts file is cleaned (the bridge tells the sim when the file changes).
    h.step({ t: 'hosts/set-from-text', text: '127.0.0.1 localhost\n' });
    h.step({ t: 'fw/set', on: true });
    for (const rule of BACKDOOR_RULES as readonly { id: string }[]) h.step({ t: 'fw/delete-rule', id: rule.id });
    for (const id of TRAP_DOCUMENTS) {
      game({ t: 'evidence/tag', fileId: id, tag: 'quarantine', fileName: id, filePath: id });
      game({ t: 'evidence/stage-clean', fileId: id });
    }
    watch();
    expect(active(), 'eradicate').toBe('s2-restore');

    // 3.2 Restore: the backup drive, the hash, the export, the repairs, the clean backup.
    for (const [path, content] of Object.entries(backupSet())) {
      h.fs.mkdir(path.slice(0, path.lastIndexOf('/')), { parents: true });
      h.fs.writeFile(path, content);
    }
    await runAll(h, commandsOf('re-1'));
    const recovered = PHASE_NAMES.webRoot;
    expect(recovered).toBeTruthy();
    h.fs.mkdir('/mnt/e/Recovered', { parents: true });
    for (const id of REQUIRED) h.fs.writeFile(recoveredPath(id, RECOVERED_DIR), `recovered ${evidenceName(id)}`);
    h.fs.writeFile('/mnt/e/Recovered/manifest.txt', 'manifest');
    watch();
    // What a normal run leaves after Stage 1: the web folder (and the file server's) are still on the disk.
    h.fs.mkdir('/var/www/html/wp-content/uploads/2003/11', { parents: true });
    h.fs.writeFile('/var/www/html/index.php', '<?php // site');
    h.fs.mkdir('/srv/fileserver', { parents: true });
    h.fs.writeFile('/srv/fileserver/readme.txt', 'shared files');
    await runAll(h, commandsOf('re-3'));
    await runAll(h, commandsOf('re-4'));
    await runAll(h, commandsOf('re-5'));
    await runAll(h, commandsOf('re-6'));
    watch();
    await runAll(h, commandsOf('re-7'));
    watch();
    expect(h.store.getState().game.objectives.itemDone, JSON.stringify(h.store.getState().game.objectives.itemDone)).toHaveProperty('re-7');
    expect(active(), 'restore').toBe('s2-recover');

    // 4 Recover: the files go back, the database is cleaned, the doors are locked.
    for (const id of REQUIRED) {
      const original = originalPath(id);
      h.fs.mkdir(original.slice(0, original.lastIndexOf('/')), { parents: true });
      h.fs.writeFile(original, `recovered ${evidenceName(id)}`);
    }
    watch();
    for (const id of ['rc-2', 'rc-3', 'rc-4']) await runAll(h, commandsOf(id));
    game({ t: 'discover', id: DISCOVERY.wpKeysRotated, via: 'notepad:wp-config' });
    // The network is checked as a normal boot would show it.
    h.step({ t: 'power/off' });
    h.step({ t: 'power/on' });
    h.step({ t: 'boot', mode: 'normal' });
    await runAll(h, commandsOf('rc-6'));
    expect(h.store.getState().game.objectives.itemDone, JSON.stringify(h.store.getState().game.objectives.itemDone)).toHaveProperty('rc-6');
    expect(active(), 'recover').toBe('s2-close');

    // 5 Close: the report, and the site.
    for (const field of ['who', 'what', 'where', 'why', 'how']) game({ t: 'report/set-field', field, value: `the ${field} of it` });
    game({ t: 'report/add-lesson', text: 'An alert when the nightly backup fails.' });
    game({ t: 'report/submit' });
    game({ t: 'discover', id: DISCOVERY.siteVerified, via: 'browser:site' });
    expect(active()).toBeNull();
    expect(h.store.getState().game.objectives.done['s2-close']).toBe(true);
  });
});
