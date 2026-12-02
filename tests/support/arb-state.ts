/** fast-check generators for valid GameStates. */
import fc from 'fast-check';
import { BACKDROP_KEYS } from '../../src/core/backdrop';
import { INSPECT_TABS, TAGS, defaultGameState, type GameState, type StageState } from '../../src/core/game-state';
import type { SimAction } from '../../src/core/sim/actions';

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

const arbName = fc.constantFrom('wdog.exe', 'NetCheck', 'svc_sys', 'ApacheHelperSvc', 'NetInterfaceCheck', 'Apache2', 'nope');
const arbBinPath = fc.constantFrom(
  'C:/WINDOWS/Temp/upd_check.bat',
  'C:/WINDOWS/Temp/msupd32.exe',
  'C:/WINDOWS/Temp/wdog.exe',
  'C:/WINDOWS/system32/apache_helper.exe',
  'C:/nope.exe',
);
const arbBool = fc.boolean();

/** Valid sim actions, any of the named types (stage 2 design: the vocabulary of `simStep`). */
export const arbSimAction: fc.Arbitrary<SimAction> = fc.oneof(
  fc.constantFrom<SimAction>({ t: 'power/on' }, { t: 'power/off' }, { t: 'repair/sfc' }, { t: 'repair/chkdsk' }, { t: 'repair/bootrec' }),
  fc.constantFrom<'normal' | 'safe'>('normal', 'safe').map((mode): SimAction => ({ t: 'boot', mode })),
  arbBool.map((plugged): SimAction => ({ t: 'net/set-lan', plugged })),
  arbBool.map((enabled): SimAction => ({ t: 'net/set-adapter', enabled })),
  fc.record({ on: arbBool, blockAllExceptions: arbBool }).map((r): SimAction => ({ t: 'fw/set', ...r })),
  fc.tuple(fc.constantFrom('backdoor-1337', 'backdoor-4444', 'builtin-http', 'nope'), arbBool).map(([id, enabled]): SimAction => ({ t: 'fw/set-rule-enabled', id, enabled })),
  fc.constantFrom('backdoor-1337', 'backdoor-4444', 'builtin-http', 'nope').map((id): SimAction => ({ t: 'fw/delete-rule', id })),
  fc.tuple(fc.constantFrom(4, 28, 32, 100, 9999), fc.constantFrom<'gui' | 'kill'>('gui', 'kill')).map(([pid, by]): SimAction => ({ t: 'proc/end', pid, by })),
  fc.record({ pid: fc.constantFrom(4, 28, 100, 9999), count: fc.integer({ min: 1, max: 50 }) }).map(({ pid, count }): SimAction => ({ t: 'proc/spawn', pid, count })),
  arbName.map((name): SimAction => ({ t: 'service/delete', name })),
  arbName.map((name): SimAction => ({ t: 'service/stop', name })),
  arbName.map((name): SimAction => ({ t: 'service/start', name })),
  arbName.map((name): SimAction => ({ t: 'task/delete', name })),
  arbName.map((name): SimAction => ({ t: 'account/delete', name })),
  fc.constantFrom<SimAction>(
    { t: 'reg/delete-value', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', name: 'NetCheck' },
    { t: 'reg/delete-entry', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager', name: 'BootExecute', entry: 'autocheck apache_helper' },
  ),
  fc.string({ maxLength: 60 }).map((text): SimAction => ({ t: 'hosts/set-from-text', text })),
  fc.constantFrom('C', 'D', 'E', 'Z').map((letter): SimAction => ({ t: 'drive/mount', letter })),
  fc.tuple(arbBinPath, arbBool, arbBool).map(([path, readonly, system]): SimAction => ({ t: 'binary/attrib', path, readonly, system })),
  arbBinPath.map((path): SimAction => ({ t: 'binary/delete', path })),
  arbBinPath.map((path): SimAction => ({ t: 'sample/keep', path })),
  fc.constantFrom('C:/var/www/html', 'C:/srv/fileserver', 'C:/nope').map((path): SimAction => ({ t: 'repair/unlock-dir', path })),
  fc.constantFrom('C:/var/www/html', 'C:/srv/fileserver', 'C:/nope').map((path): SimAction => ({ t: 'repair/take-ownership', path })),
  fc.record({ diskErrors: fc.integer({ min: 0, max: 9 }), bootSector: fc.boolean() }).map(({ diskErrors, bootSector }): SimAction => ({ t: 'damage/apply', systemFiles: ['C:/WINDOWS/system32/hal.dll'], diskErrors, bootSector, lockedDirs: ['C:/var/www/html'] })),
  fc.constantFrom<SimAction>(
    { t: 'db/drop-user', user: 'backup', host: '%' },
    { t: 'db/set-password', user: 'root', host: 'localhost' },
    { t: 'db/wp-password', login: 'admin' },
    { t: 'db/import', file: 'C:/Recovered/db_clean.sql' },
  ),
);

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
    simLog: fc.array(arbSimAction, { maxLength: 8 }),
  })
  .map((r) => ({
    ...defaultGameState(),
    session: { cwd: r.cwd, history: r.history },
    settings: { skipPost: r.skipPost, viewMode: r.viewMode },
    scene: { backdrop: r.backdrop },
    flags: r.flags,
    game: r.game,
    simLog: r.simLog,
  }));
