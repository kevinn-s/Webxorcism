/**
 * Checkpoints (Core design "Checkpoints", Core Req 13): one data type for player progress and developer stage
 * jumps. Pure and DOM-free.
 *
 * Extension for webxorcism-stage2: a jump also resets `GameState.game` to its default, so no judgement or
 * objective progress from a later part survives a jump to an earlier one (rule 1, "jump replaces"). The
 * per-checkpoint `game` and `sim` deltas are added with the increments that create that state (4 and 11).
 */
import { DEFAULT_BACKDROP, isBackdropKey, type BackdropKey } from './backdrop';
import { FLAG_KEY_RE, HOME, defaultStageState, isCanonicalPath, type FlagValue, type GameState } from './game-state';
import { err, ok, type Result } from './result';
import { parseSimAction, type SimAction } from './sim/actions';
import { emptySim, type SimState } from './sim/model';
import { replaySim, type SimRule } from './sim/step';

export type CheckpointId = string;
export const CHECKPOINT_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const CHECKPOINT_FLAG = 'core:checkpoint';

export interface OpenWindow {
  readonly appId: string;
  readonly args?: Readonly<Record<string, unknown>>;
}

export interface CheckpointDef {
  readonly id: CheckpointId;
  readonly order: number;
  readonly title: string;
  readonly summary: string;
  readonly backdrop?: BackdropKey;
  readonly cwd?: string;
  readonly flags?: Readonly<Record<string, FlagValue>>;
  readonly files?: Readonly<Record<string, string>>;
  /** Modified times (epoch ms) of files, by path. Applied after the files are written. */
  readonly times?: Readonly<Record<string, number>>;
  /** Paths that earlier checkpoints wrote and this one takes away again (files and times). */
  readonly removed?: readonly string[];
  readonly open?: readonly OpenWindow[];
  /** Sim actions applied, in order, after the story baseline. Deltas fold like flags (core rule 4). */
  readonly sim?: readonly SimAction[];
}

export interface ResolvedCheckpoint {
  readonly id: CheckpointId;
  readonly title: string;
  readonly backdrop: BackdropKey;
  readonly cwd: string;
  readonly flags: Readonly<Record<string, FlagValue>>;
  readonly files: Readonly<Record<string, string>>;
  readonly times: Readonly<Record<string, number>>;
  readonly open: readonly OpenWindow[];
  /** Every sim action of every checkpoint up to this one, in order. */
  readonly sim: readonly SimAction[];
}

export type CheckpointError =
  | { code: 'bad-id' | 'duplicate-id' | 'order' | 'bad-flag' | 'bad-path' | 'bad-backdrop' | 'bad-open' | 'bad-text' | 'bad-sim'; checkpoint: string; detail: string }
  | { code: 'unknown-id'; checkpoint: string; detail: string }
  | { code: 'malformed-id'; checkpoint: string; detail: string };

const isFlagValue = (v: unknown): v is FlagValue =>
  typeof v === 'boolean' || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

/** Report every rule each checkpoint breaks (Core Property 49). */
export function validateCheckpoints(list: readonly CheckpointDef[]): Result<void, CheckpointError[]> {
  const errors: CheckpointError[] = [];
  const seen = new Set<string>();
  let lastOrder = -Infinity;
  for (const cp of list) {
    const id = typeof cp.id === 'string' ? cp.id : String(cp.id);
    const add = (code: Exclude<CheckpointError['code'], 'unknown-id' | 'malformed-id'>, detail: string) =>
      errors.push({ code, checkpoint: id, detail });
    if (!CHECKPOINT_ID_RE.test(id)) add('bad-id', 'id must match ' + CHECKPOINT_ID_RE.source);
    if (seen.has(id)) add('duplicate-id', 'id is used twice');
    seen.add(id);
    if (typeof cp.order !== 'number' || !Number.isFinite(cp.order) || cp.order <= lastOrder)
      add('order', `order ${String(cp.order)} must be greater than ${String(lastOrder)}`);
    if (typeof cp.order === 'number' && Number.isFinite(cp.order)) lastOrder = Math.max(lastOrder, cp.order);
    if (typeof cp.title !== 'string' || !cp.title.trim() || typeof cp.summary !== 'string' || /\n/.test(cp.summary))
      add('bad-text', 'title must be non-empty and summary one line');
    for (const [k, v] of Object.entries(cp.flags ?? {}))
      if (!FLAG_KEY_RE.test(k) || !isFlagValue(v)) add('bad-flag', `flag ${k}`);
    if (cp.flags && CHECKPOINT_FLAG in cp.flags) add('bad-flag', `${CHECKPOINT_FLAG} is set by resolution, not by data`);
    if (cp.cwd !== undefined && !isCanonicalPath(cp.cwd)) add('bad-path', `cwd ${cp.cwd}`);
    for (const p of Object.keys(cp.files ?? {})) if (!isCanonicalPath(p) || p === '/') add('bad-path', `file ${p}`);
    for (const [p, t] of Object.entries(cp.times ?? {})) if (!isCanonicalPath(p) || p === '/' || typeof t !== 'number' || !Number.isFinite(t) || t < 0) add('bad-path', `time ${p}`);
    for (const p of cp.removed ?? []) if (!isCanonicalPath(p) || p === '/') add('bad-path', `removed ${p}`);
    if (cp.backdrop !== undefined && !isBackdropKey(cp.backdrop)) add('bad-backdrop', `backdrop ${String(cp.backdrop)}`);
    for (const w of cp.open ?? []) if (typeof w.appId !== 'string' || !w.appId) add('bad-open', 'appId must be non-empty');
    for (const a of cp.sim ?? []) {
      const parsed = parseSimAction(a);
      if (!parsed.ok) add('bad-sim', parsed.reason);
    }
  }
  return errors.length ? err(errors) : ok(undefined);
}

/** Fold the deltas of every checkpoint up to `id` (Core Property 50). `open` is the latest checkpoint's only. */
export function resolveCheckpoint(list: readonly CheckpointDef[], id: CheckpointId): Result<ResolvedCheckpoint, CheckpointError> {
  const index = list.findIndex((cp) => cp.id === id);
  if (index < 0) return err({ code: 'unknown-id', checkpoint: id, detail: 'no such checkpoint' });
  let backdrop: BackdropKey = DEFAULT_BACKDROP;
  let cwd = HOME;
  let flags: Record<string, FlagValue> = {};
  let files: Record<string, string> = {};
  let times: Record<string, number> = {};
  const sim: SimAction[] = [];
  for (const cp of list.slice(0, index + 1)) {
    if (cp.backdrop !== undefined) backdrop = cp.backdrop;
    if (cp.cwd !== undefined) cwd = cp.cwd;
    flags = { ...flags, ...cp.flags };
    files = { ...files, ...cp.files };
    times = { ...times, ...cp.times };
    for (const gone of cp.removed ?? []) {
      delete files[gone];
      delete times[gone];
    }
    sim.push(...(cp.sim ?? []));
  }
  const last = list[index]!;
  flags[CHECKPOINT_FLAG] = last.id;
  return ok({ id: last.id, title: last.title, backdrop, cwd, flags, files, times, open: last.open ?? [], sim });
}

/** The story baseline a checkpoint's sim actions are applied to, and the rules that handle them. */
export interface SimBase {
  readonly baseline: SimState;
  readonly rules: readonly SimRule[];
}
const EMPTY_BASE: SimBase = { baseline: emptySim(), rules: [] };

/**
 * Stage jump: replace flags, backdrop and cwd, reset the game slice, and rebuild the sim from the baseline plus
 * the checkpoint's sim actions (Core Property 51, rule 1). Actions the sim refuses or that change nothing are
 * left out of the log, so the saved log replays to exactly the same state.
 */
export function applyCheckpoint(state: GameState, cp: ResolvedCheckpoint, base: SimBase = EMPTY_BASE): GameState {
  const simLog: SimAction[] = [];
  let sim = base.baseline;
  for (const action of cp.sim) {
    const next = replaySim(sim, [action], base.rules);
    if (next !== sim) simLog.push(action);
    sim = next;
  }
  return {
    ...state,
    flags: { ...cp.flags },
    scene: { ...state.scene, backdrop: cp.backdrop },
    session: { ...state.session, cwd: cp.cwd },
    game: defaultStageState(),
    sim,
    simLog,
  };
}

/** Player progress: move `core:checkpoint` forward only (Core Property 53). Unknown ids change nothing. */
export function reach(state: GameState, list: readonly CheckpointDef[], id: CheckpointId): GameState {
  const target = list.find((cp) => cp.id === id);
  if (!target) return state;
  const currentId = state.flags[CHECKPOINT_FLAG];
  const current = typeof currentId === 'string' ? list.find((cp) => cp.id === currentId) : undefined;
  if (current && current.order >= target.order) return state;
  return { ...state, flags: { ...state.flags, [CHECKPOINT_FLAG]: target.id } };
}

/**
 * Read `?stage=<id>` (Core Property 54). Returns null when stages are disabled or no stage is asked for.
 * Never throws; the id is only looked up in the list, never used to build code, selectors or URLs.
 */
export function parseStageParam(search: string, enabled: boolean, list: readonly CheckpointDef[]): Result<CheckpointId | null, CheckpointError> {
  if (!enabled) return ok(null);
  let raw: string | null;
  try {
    raw = new URLSearchParams(typeof search === 'string' ? search : '').get('stage');
  } catch {
    return err({ code: 'malformed-id', checkpoint: '', detail: 'unreadable query string' });
  }
  if (raw === null) return ok(null);
  const shown = raw.slice(0, 64);
  if (!CHECKPOINT_ID_RE.test(raw)) return err({ code: 'malformed-id', checkpoint: shown, detail: 'id must match ' + CHECKPOINT_ID_RE.source });
  if (!list.some((cp) => cp.id === raw)) return err({ code: 'unknown-id', checkpoint: shown, detail: 'no such checkpoint' });
  return ok(raw);
}
