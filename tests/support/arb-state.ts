/** fast-check generators for valid GameStates. */
import fc from 'fast-check';
import { BACKDROP_KEYS } from '../../src/core/backdrop';
import { INSPECT_TABS, TAGS, defaultGameState, type GameState, type StageState } from '../../src/core/game-state';

const idChar = fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._:-');
export const arbId = fc
  .tuple(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'), fc.array(idChar, { maxLength: 20 }))
  .map(([h, t]) => h + t.join(''));
const arbText = fc.string({ maxLength: 60 });
const arbTime = fc.integer({ min: 0, max: 2_000_000_000_000 });
const arbSeg = fc
  .array(fc.constantFrom(...'abcdefgh xyz-_.0123456789'), { minLength: 1, maxLength: 8 })
  .map((c) => c.join(''))
  .filter((s) => s !== '.' && s !== '..');
export const arbPath = fc.array(arbSeg, { maxLength: 4 }).map((segs) => '/' + segs.join('/'));
const trueMap = fc.dictionary(arbId, fc.constant(true as const), { maxKeys: 5 });

const arbCustody = fc.record({
  who: arbText,
  whenMs: arbTime,
  action: fc.constantFrom('Evidence', 'Quarantine', 'Note'),
  fileId: arbId,
  fileName: arbText,
  filePath: arbText,
  note: arbText,
});

export const arbStage: fc.Arbitrary<StageState> = fc.record({
  objectives: fc.record({
    active: fc.option(arbId, { nil: null }),
    done: trueMap,
    introduced: fc.dictionary(arbId, fc.record({ narration: fc.boolean(), banner: fc.boolean() }), { maxKeys: 4 }),
    itemDone: trueMap,
  }),
  hints: fc.dictionary(arbId, fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const), { maxKeys: 5 }),
  judgements: fc.record({
    pins: fc.dictionary(arbId, arbId, { maxKeys: 6 }),
    tags: fc.dictionary(arbId, fc.constantFrom(...TAGS), { maxKeys: 6 }),
    stagedClean: trueMap,
    inspected: fc
      .array(fc.tuple(arbId, fc.constantFrom(...INSPECT_TABS)), { maxLength: 5 })
      .map((pairs) => Object.fromEntries(pairs.map(([id, tab]) => [`${id}:${tab}`, true as const]))),
    flags: trueMap,
    custody: fc.array(arbCustody, { maxLength: 4 }),
  }),
  discoveries: fc.dictionary(arbId, fc.record({ at: arbTime, via: arbText }), { maxKeys: 5 }),
  watch: fc.dictionary(
    arbPath,
    fc.oneof(fc.record({ exists: fc.boolean() }), fc.record({ exists: fc.boolean(), hash: fc.hexaString({ maxLength: 40 }) })),
    { maxKeys: 4 },
  ),
  report: fc.record({
    who: arbText,
    what: arbText,
    where: arbText,
    why: arbText,
    how: arbText,
    lessons: fc.array(arbText, { maxLength: 4 }),
    submitted: fc.boolean(),
  }),
});

export const arbGameState: fc.Arbitrary<GameState> = fc
  .record({
    cwd: arbPath,
    history: fc.array(fc.string({ maxLength: 40 }), { maxLength: 30 }),
    skipPost: fc.boolean(),
    viewMode: fc.constantFrom('monitor' as const, 'fourThree' as const),
    backdrop: fc.constantFrom(...BACKDROP_KEYS),
    flags: fc.dictionary(
      fc.tuple(fc.constantFrom('core', 'stage2', 'm-1'), arbSeg.filter((s) => /^[A-Za-z0-9_.-]+$/.test(s))).map(([a, b]) => `${a}:${b}`),
      fc.oneof(fc.boolean(), fc.integer(), fc.string({ maxLength: 20 })),
      { maxKeys: 5 },
    ),
    game: arbStage,
  })
  .map((r) => ({
    ...defaultGameState(),
    session: { cwd: r.cwd, history: r.history },
    settings: { skipPost: r.skipPost, viewMode: r.viewMode },
    scene: { backdrop: r.backdrop },
    flags: r.flags,
    game: r.game,
  }));
