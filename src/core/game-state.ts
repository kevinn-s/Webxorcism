/**
 * GameState: the typed state of the game (Core design "GameState", extended by webxorcism-stage2).
 *
 * Differences from the core sketch, recorded in the stage2 design:
 * - `settings.renderMode` is replaced by `viewMode` (the iframe decision removed `flat`; Core Req 22.4 needs
 *   the view mode instead). `fourThree` is accepted so saves stay valid once 4:3 mode exists.
 * - `boot` and `sim` are added by their own increments (8 and 4); they are not part of this file yet.
 * - `game` holds the Stage 2 objective, hint, judgement and discovery state, so it survives closing a window
 *   and reloading the page (stage2 Req 1.2, 3.3).
 *
 * Every validator here is total: it never throws and returns a valid value (the default) for invalid input.
 */
import { DEFAULT_BACKDROP, isBackdropKey, type BackdropKey } from './backdrop';
import { decodeSimLog, type SimAction } from './sim/actions';
import { emptySim, type SimState } from './sim/model';

export type FlagValue = boolean | number | string;
export type ViewMode = 'monitor' | 'fourThree';
export type Tag = 'restore' | 'quarantine' | 'evidence';
export const TAGS: readonly Tag[] = ['restore', 'quarantine', 'evidence'];
export type InspectTab = 'hex' | 'text' | 'app' | 'meta' | 'prev';
export const INSPECT_TABS: readonly InspectTab[] = ['hex', 'text', 'app', 'meta', 'prev'];
export type HintTier = 0 | 1 | 2 | 3;

/** Record ids, slot ids, item ids, objective ids, discovery ids: short, no spaces, no path separators. */
export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:@%-]{0,127}$/;
export const FLAG_KEY_RE = /^[a-z0-9-]+:[A-Za-z0-9_.-]+$/;
export const MAX_HISTORY = 200;
export const MAX_TEXT = 4000;
export const MAX_CUSTODY = 1000;

export interface CustodyRecord {
  readonly who: string;
  readonly whenMs: number;
  /** "Evidence", "Quarantine" or "Note", as in the Forensic Viewer. */
  readonly action: string;
  readonly fileId: string;
  readonly fileName: string;
  readonly filePath: string;
  readonly note: string;
}

export interface Judgements {
  readonly pins: Readonly<Record<string, string>>;
  readonly tags: Readonly<Record<string, Tag>>;
  readonly stagedClean: Readonly<Record<string, true>>;
  /** Key `${fileId}:${tab}`. */
  readonly inspected: Readonly<Record<string, true>>;
  readonly flags: Readonly<Record<string, true>>;
  readonly custody: readonly CustodyRecord[];
}

export interface Report {
  readonly who: string;
  readonly what: string;
  readonly where: string;
  readonly why: string;
  readonly how: string;
  readonly lessons: readonly string[];
  readonly submitted: boolean;
}
export const REPORT_FIELDS = ['who', 'what', 'where', 'why', 'how'] as const;
export type ReportField = (typeof REPORT_FIELDS)[number];

export interface FsFact {
  readonly exists: boolean;
  readonly hash?: string;
}

export interface StageState {
  readonly objectives: {
    readonly active: string | null;
    readonly done: Readonly<Record<string, true>>;
    readonly introduced: Readonly<Record<string, { readonly narration: boolean; readonly banner: boolean }>>;
    readonly itemDone: Readonly<Record<string, true>>;
  };
  readonly hints: Readonly<Record<string, HintTier>>;
  readonly judgements: Judgements;
  readonly discoveries: Readonly<Record<string, { readonly at: number; readonly via: string }>>;
  readonly watch: Readonly<Record<string, FsFact>>;
  readonly report: Report;
}

export interface GameState {
  readonly host: { readonly ready: boolean; readonly packagesFailed: readonly string[] };
  readonly session: { readonly cwd: string; readonly history: readonly string[] };
  readonly settings: { readonly skipPost: boolean; readonly viewMode: ViewMode };
  readonly scene: { readonly backdrop: BackdropKey };
  readonly flags: Readonly<Record<string, FlagValue>>;
  readonly game: StageState;
  /** The simulated system (Core Req 14.4). Rebuilt on load from the story seed and `simLog`; not saved itself. */
  readonly sim: SimState;
  /** Every sim action that changed the sim, in order. This is what the save keeps. */
  readonly simLog: readonly SimAction[];
}

export type PersistedState = Pick<GameState, 'session' | 'settings' | 'scene' | 'flags' | 'game' | 'simLog'>;

export const HOME = '/home/op';

export function defaultStageState(): StageState {
  return {
    objectives: { active: null, done: {}, introduced: {}, itemDone: {} },
    hints: {},
    judgements: { pins: {}, tags: {}, stagedClean: {}, inspected: {}, flags: {}, custody: [] },
    discoveries: {},
    watch: {},
    report: { who: '', what: '', where: '', why: '', how: '', lessons: [], submitted: false },
  };
}

export function defaultGameState(): GameState {
  return {
    host: { ready: false, packagesFailed: [] },
    session: { cwd: HOME, history: [] },
    // skipPost stays true until the POST screen exists (stage2 Req 11.8).
    settings: { skipPost: true, viewMode: 'monitor' },
    scene: { backdrop: DEFAULT_BACKDROP },
    flags: {},
    game: defaultStageState(),
    sim: emptySim(),
    simLog: [],
  };
}

// ---------------------------------------------------------------------------------------------------------
// Validators (total). Used by the save decoder and by the game action reducer at the trust boundary.

type Obj = Record<string, unknown>;
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isId = (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x);
export const isText = (x: unknown, max = MAX_TEXT): x is string => typeof x === 'string' && x.length <= max;
export const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
export const isTag = (x: unknown): x is Tag => typeof x === 'string' && (TAGS as readonly string[]).includes(x);

/** Canonical absolute POSIX path: starts with `/`, no empty, `.` or `..` segments, no trailing slash. */
export function isCanonicalPath(x: unknown): x is string {
  if (typeof x !== 'string' || !x.startsWith('/') || x.length > 1024) return false;
  if (x === '/') return true;
  if (x.endsWith('/')) return false;
  return x
    .slice(1)
    .split('/')
    .every((s) => s !== '' && s !== '.' && s !== '..' && !s.includes('\0') && !s.includes('\\'));
}

/** Keep only the entries whose key is an id and whose value passes `ok`. */
function idMap<V>(x: unknown, ok: (v: unknown) => v is V): Record<string, V> {
  const out: Record<string, V> = {};
  if (!isObj(x)) return out;
  for (const [k, v] of Object.entries(x)) if (isId(k) && ok(v)) out[k] = v;
  return out;
}
const isTrue = (v: unknown): v is true => v === true;
const isHintTier = (v: unknown): v is HintTier => v === 0 || v === 1 || v === 2 || v === 3;
const isInspectKey = (k: string) => {
  const i = k.lastIndexOf(':');
  return i > 0 && (INSPECT_TABS as readonly string[]).includes(k.slice(i + 1)) && isId(k.slice(0, i));
};

export function decodeCustody(x: unknown): CustodyRecord | null {
  if (!isObj(x)) return null;
  const { who, whenMs, action, fileId, fileName, filePath, note } = x;
  if (!isText(who, 200) || !isTime(whenMs) || !isText(action, 40) || !isId(fileId)) return null;
  if (!isText(fileName, 260) || !isText(filePath, 1024) || !isText(note)) return null;
  return { who, whenMs, action, fileId, fileName, filePath, note };
}

export function decodeStage(x: unknown): StageState {
  const d = defaultStageState();
  if (!isObj(x)) return d;
  const o = isObj(x.objectives) ? x.objectives : {};
  const introduced: Record<string, { narration: boolean; banner: boolean }> = {};
  if (isObj(o.introduced))
    for (const [k, v] of Object.entries(o.introduced))
      if (isId(k) && isObj(v) && typeof v.narration === 'boolean' && typeof v.banner === 'boolean')
        introduced[k] = { narration: v.narration, banner: v.banner };
  const j = isObj(x.judgements) ? x.judgements : {};
  const inspected: Record<string, true> = {};
  if (isObj(j.inspected)) for (const [k, v] of Object.entries(j.inspected)) if (v === true && isInspectKey(k)) inspected[k] = true;
  const custody = Array.isArray(j.custody)
    ? j.custody.slice(0, MAX_CUSTODY).map(decodeCustody).filter((c): c is CustodyRecord => c !== null)
    : [];
  const r = isObj(x.report) ? x.report : {};
  const field = (v: unknown) => (isText(v) ? v : '');
  const lessons = Array.isArray(r.lessons) ? r.lessons.filter((l): l is string => isText(l)).slice(0, 50) : [];
  return {
    objectives: {
      active: isId(o.active) ? o.active : null,
      done: idMap(o.done, isTrue),
      introduced,
      itemDone: idMap(o.itemDone, isTrue),
    },
    hints: idMap(x.hints, isHintTier),
    judgements: {
      pins: idMap(j.pins, isId),
      tags: idMap(j.tags, isTag),
      stagedClean: idMap(j.stagedClean, isTrue),
      inspected,
      flags: idMap(j.flags, isTrue),
      custody,
    },
    discoveries: idMap(
      x.discoveries,
      (v): v is { at: number; via: string } => isObj(v) && isTime(v.at) && isText(v.via, 200),
    ),
    watch: decodeWatch(x.watch),
    report: {
      who: field(r.who),
      what: field(r.what),
      where: field(r.where),
      why: field(r.why),
      how: field(r.how),
      lessons,
      submitted: r.submitted === true,
    },
  };
}

function decodeWatch(x: unknown): Record<string, FsFact> {
  const out: Record<string, FsFact> = {};
  if (!isObj(x)) return out;
  for (const [k, v] of Object.entries(x)) {
    if (!isCanonicalPath(k) || !isObj(v) || typeof v.exists !== 'boolean') continue;
    out[k] = typeof v.hash === 'string' && v.hash.length <= 128 ? { exists: v.exists, hash: v.hash } : { exists: v.exists };
  }
  return out;
}

/** Decode the persisted part of GameState; each invalid field falls back to its default (Core Req 9.2). */
export function decodePersisted(x: unknown): PersistedState {
  const d = defaultGameState();
  const o = isObj(x) ? x : {};
  const s = isObj(o.session) ? o.session : {};
  const history = Array.isArray(s.history)
    ? s.history.filter((h): h is string => isText(h, 2000)).slice(-MAX_HISTORY)
    : [];
  const st = isObj(o.settings) ? o.settings : {};
  const sc = isObj(o.scene) ? o.scene : {};
  const flags: Record<string, FlagValue> = {};
  if (isObj(o.flags))
    for (const [k, v] of Object.entries(o.flags))
      if (FLAG_KEY_RE.test(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || isText(v, 200)))
        flags[k] = v;
  return {
    session: { cwd: isCanonicalPath(s.cwd) ? s.cwd : d.session.cwd, history },
    settings: {
      skipPost: typeof st.skipPost === 'boolean' ? st.skipPost : d.settings.skipPost,
      viewMode: st.viewMode === 'monitor' || st.viewMode === 'fourThree' ? st.viewMode : d.settings.viewMode,
    },
    scene: { backdrop: isBackdropKey(sc.backdrop) ? sc.backdrop : DEFAULT_BACKDROP },
    flags,
    game: decodeStage(o.game),
    simLog: decodeSimLog(o.simLog),
  };
}

export function persistedOf(s: GameState): PersistedState {
  return { session: s.session, settings: s.settings, scene: s.scene, flags: s.flags, game: s.game, simLog: s.simLog };
}

export function withPersisted(s: GameState, p: PersistedState): GameState {
  return { ...s, ...p };
}
