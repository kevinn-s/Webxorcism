import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BACKDROP_KEYS } from '../../src/core/backdrop';
import {
  CHECKPOINT_FLAG,
  applyCheckpoint,
  parseStageParam,
  reach,
  resolveCheckpoint,
  validateCheckpoints,
  type CheckpointDef,
} from '../../src/core/checkpoint';
import { persistedOf } from '../../src/core/game-state';
import { decodeSave, encodeSave } from '../../src/core/save';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { arbGameState, arbPath } from '../support/arb-state';
import { fcOpts } from '../support/fc';

const word = fc.stringMatching(/^[a-z0-9]{1,6}$/);
const arbCpId = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join('-'));
const arbFlagKey = fc.tuple(fc.constantFrom('stage1', 'stage2', 'm-x'), fc.stringMatching(/^[A-Za-z0-9_.-]{1,10}$/)).map(([a, b]) => `${a}:${b}`);
const arbFlags = fc.dictionary(arbFlagKey, fc.oneof(fc.boolean(), fc.integer(), fc.string({ maxLength: 8 })), { maxKeys: 4 });
const arbFiles = fc.dictionary(arbPath.filter((p) => p !== '/'), fc.string({ maxLength: 10 }), { maxKeys: 3 });

/** Valid lists: unique ids, strictly increasing order, valid flags, paths, backdrops and appIds. */
const arbList: fc.Arbitrary<CheckpointDef[]> = fc
  .uniqueArray(arbCpId, { minLength: 1, maxLength: 6 })
  .chain((ids) =>
    fc.tuple(
      fc.constant(ids),
      fc.array(fc.integer({ min: 1, max: 10 }), { minLength: ids.length, maxLength: ids.length }),
      fc.array(
        fc.record(
          {
            flags: arbFlags,
            files: arbFiles,
            backdrop: fc.constantFrom(...BACKDROP_KEYS),
            cwd: arbPath,
            open: fc.array(fc.record({ appId: fc.constantFrom('terminal', 'forensics') }), { maxLength: 2 }),
          },
          { requiredKeys: [] },
        ),
        { minLength: ids.length, maxLength: ids.length },
      ),
    ),
  )
  .map(([ids, steps, deltas]) => {
    let order = -1;
    return ids.map((id, i) => {
      order += steps[i]!;
      return { id, order, title: `T ${id}`, summary: `S ${id}`, ...deltas[i] };
    });
  });

describe('checkpoints', () => {
  it('the real list is valid and every Stage 2 objective has a checkpoint', () => {
    expect(validateCheckpoints(CHECKPOINTS)).toEqual({ ok: true, value: undefined });
    const ids = CHECKPOINTS.map((c) => c.id);
    for (const id of ['s2-isolate', 's2-safe-mode', 's2-timeline', 's2-origin', 's2-persistence', 's2-salvage', 's2-eradicate', 's2-restore', 's2-recover', 's2-close'])
      expect(ids).toContain(id);
    const start = resolveCheckpoint(CHECKPOINTS, 's2-safe-mode');
    expect(start.ok && start.value.flags).toMatchObject({
      [CHECKPOINT_FLAG]: 's2-safe-mode',
      'stage1:malware-planted': true,
      'stage1:rogue-wp-admin': true,
      'stage1:backup-db-account': true,
    });
    // The LAN and boot facts moved from flags into the sim (increment 4): see tests/game/stage2-story.test.ts.
    expect(start.ok && 'stage2:boot-mode' in start.value.flags).toBe(false);
    expect(start.ok && start.value.sim.map((a) => a.t)).toEqual(['net/set-lan', 'power/on', 'power/off', 'power/on', 'boot']);
    // Stage 2 order values start at 100 (stage2 Req 12.3).
    expect(CHECKPOINTS.filter((c) => c.id.startsWith('s2-')).every((c) => c.order >= 100)).toBe(true);
  });

  it('Property 49: valid lists validate; any single violation is reported against that checkpoint', () => {
    fc.assert(
      fc.property(arbList, fc.nat(), fc.integer({ min: 0, max: 5 }), (list, pick, kind) => {
        expect(validateCheckpoints(list).ok).toBe(true);
        const i = pick % list.length;
        const broken = list.map((c) => ({ ...c }));
        const target = broken[i]!;
        const breakers: (() => string)[] = [
          () => ((target.id = 'Bad Id'), 'Bad Id'),
          () => ((target.flags = { 'NOT A KEY': true }), target.id),
          () => ((target.cwd = 'relative'), target.id),
          () => ((target.backdrop = 'l7-none' as never), target.id),
          () => ((target.open = [{ appId: '' }]), target.id),
          () => {
            if (list.length < 2) return ((target.id = 'Bad Id'), 'Bad Id');
            const j = i === 0 ? 1 : i;
            broken[j] = { ...broken[j]!, order: broken[j - 1]!.order };
            return broken[j]!.id;
          },
        ];
        const name = breakers[kind]!();
        const res = validateCheckpoints(broken);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.some((e) => e.checkpoint === name)).toBe(true);
      }),
      fcOpts,
    );
  });

  it('Property 50: resolution is a fold of the deltas', () => {
    fc.assert(
      fc.property(arbList, (list) => {
        let prevFlags: Record<string, unknown> = {};
        let prevFiles: Record<string, string> = {};
        for (const cp of list) {
          const r = resolveCheckpoint(list, cp.id);
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          const expected = { ...prevFlags, ...cp.flags, [CHECKPOINT_FLAG]: cp.id };
          expect(r.value.flags).toEqual(expected);
          expect(r.value.files).toEqual({ ...prevFiles, ...cp.files });
          expect(r.value.open).toEqual(cp.open ?? []);
          prevFlags = { ...prevFlags, ...cp.flags };
          prevFiles = { ...prevFiles, ...cp.files };
        }
      }),
      fcOpts,
    );
  });

  it('Property 51: a jump replaces flags, backdrop, cwd and the game slice, and keeps the rest', () => {
    fc.assert(
      fc.property(arbGameState, arbList, fc.nat(), (s, list, pick) => {
        const r = resolveCheckpoint(list, list[pick % list.length]!.id);
        if (!r.ok) return;
        const next = applyCheckpoint(s, r.value);
        expect(next.flags).toEqual(r.value.flags);
        expect(next.scene.backdrop).toBe(r.value.backdrop);
        expect(next.session.cwd).toBe(r.value.cwd);
        expect(next.session.history).toBe(s.session.history);
        expect(next.settings).toBe(s.settings);
        expect(next.game.judgements.tags).toEqual({});
        expect(next.game.objectives.done).toEqual({});
      }),
      fcOpts,
    );
  });

  it('Property 52: apply is idempotent and its result survives a save round trip', () => {
    fc.assert(
      fc.property(arbGameState, arbList, fc.nat(), (s, list, pick) => {
        const r = resolveCheckpoint(list, list[pick % list.length]!.id);
        if (!r.ok) return;
        const once = applyCheckpoint(s, r.value);
        expect(applyCheckpoint(once, r.value)).toEqual(once);
        const decoded = decodeSave(encodeSave(once, 0));
        expect(decoded.ok && decoded.value.state).toEqual(persistedOf(once));
      }),
      fcOpts,
    );
  });

  it('Property 53: progress is monotonic; unknown ids change nothing', () => {
    fc.assert(
      fc.property(arbGameState, arbList, fc.nat(), fc.nat(), (s, list, a, b) => {
        const ida = list[a % list.length]!.id;
        const idb = list[b % list.length]!.id;
        const start = { ...s, flags: {} };
        const after = reach(reach(start, list, ida), list, idb);
        const order = (id: string) => list.find((c) => c.id === id)!.order;
        const expected = order(ida) >= order(idb) ? ida : idb;
        expect(after.flags[CHECKPOINT_FLAG]).toBe(expected);
        expect(reach(after, list, 'no-such-checkpoint-x')).toBe(after);
      }),
      fcOpts,
    );
  });

  it('Property 54: stage parameter parsing', () => {
    fc.assert(
      fc.property(arbList, fc.string(), fc.nat(), (list, junk, pick) => {
        expect(parseStageParam(`?stage=${list[0]!.id}`, false, list)).toEqual({ ok: true, value: null });
        const id = list[pick % list.length]!.id;
        expect(parseStageParam(`?stage=${id}`, true, list)).toEqual({ ok: true, value: id });
        expect(parseStageParam('?other=1', true, list)).toEqual({ ok: true, value: null });
        const res = parseStageParam('?stage=' + encodeURIComponent(junk), true, list);
        if (/[^a-z0-9-]/.test(junk)) expect(res.ok).toBe(false);
        expect(() => parseStageParam(junk, true, list)).not.toThrow();
      }),
      fcOpts,
    );
    expect(parseStageParam('?stage=nope-nope', true, CHECKPOINTS)).toMatchObject({ ok: false, error: { code: 'unknown-id' } });
    expect(parseStageParam('?stage=%3Cscript%3E', true, CHECKPOINTS)).toMatchObject({ ok: false, error: { code: 'malformed-id' } });
  });
});
