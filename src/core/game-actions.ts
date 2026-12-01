/**
 * Game actions: the named, one-record-at-a-time changes the Build apps may ask for through `sys.game.dispatch`
 * (stage2 Req 3.1 to 3.3, design "Bridge for the iframe apps").
 *
 * The reducer is pure and total. Its input comes from another JavaScript realm (the desktop iframe), so every
 * field is validated here, at the trust boundary; an invalid action is refused with a reason and changes
 * nothing. There are no bulk actions: each action names exactly one record.
 */
import {
  INSPECT_TABS,
  MAX_CUSTODY,
  MAX_TEXT,
  REPORT_FIELDS,
  isId,
  isObj,
  isTag,
  isText,
  type CustodyRecord,
  type GameState,
  type InspectTab,
  type ReportField,
  type StageState,
  type Tag,
} from './game-state';

export type GameAction =
  | { t: 'evidence/tag'; fileId: string; tag: Tag; fileName?: string; filePath?: string }
  | { t: 'evidence/untag'; fileId: string }
  | { t: 'evidence/stage-clean'; fileId: string }
  | { t: 'evidence/inspect'; fileId: string; tab: InspectTab }
  | { t: 'custody/note'; index: number; note: string }
  | { t: 'timeline/pin'; slotId: string; recordId: string }
  | { t: 'timeline/unpin'; slotId: string }
  | { t: 'log/flag'; rowId: string }
  | { t: 'log/unflag'; rowId: string }
  | { t: 'discover'; id: string; via: string }
  | { t: 'report/set-field'; field: ReportField; value: string }
  | { t: 'report/add-lesson'; text: string }
  | { t: 'report/remove-lesson'; index: number }
  | { t: 'report/submit' };

export type GameActionType = GameAction['t'];

export const GAME_ACTION_TYPES: readonly GameActionType[] = [
  'evidence/tag',
  'evidence/untag',
  'evidence/stage-clean',
  'evidence/inspect',
  'custody/note',
  'timeline/pin',
  'timeline/unpin',
  'log/flag',
  'log/unflag',
  'discover',
  'report/set-field',
  'report/add-lesson',
  'report/remove-lesson',
  'report/submit',
];

export interface ActionContext {
  now: number;
  examiner: string;
}

export type ActionResult = { ok: true; changed: boolean } | { ok: false; reason: string };

/** Custody action labels, matching the Forensic Viewer ("Evidence", "Quarantine"). */
const CUSTODY_LABEL: Partial<Record<Tag, string>> = { evidence: 'Evidence', quarantine: 'Quarantine' };

/** Validate an untrusted value into a GameAction, or return the reason it is refused. */
export function parseGameAction(x: unknown): { ok: true; action: GameAction } | { ok: false; reason: string } {
  if (!isObj(x) || typeof x.t !== 'string') return { ok: false, reason: 'not an action' };
  const bad = (field: string) => ({ ok: false as const, reason: `${x.t}: invalid ${field}` });
  const isIndex = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < MAX_CUSTODY;
  switch (x.t) {
    case 'evidence/tag':
      if (!isId(x.fileId)) return bad('fileId');
      if (!isTag(x.tag)) return bad('tag');
      if (x.fileName !== undefined && !isText(x.fileName, 260)) return bad('fileName');
      if (x.filePath !== undefined && !isText(x.filePath, 1024)) return bad('filePath');
      return {
        ok: true,
        action: { t: x.t, fileId: x.fileId, tag: x.tag, fileName: x.fileName as string | undefined, filePath: x.filePath as string | undefined },
      };
    case 'evidence/untag':
    case 'evidence/stage-clean':
      return isId(x.fileId) ? { ok: true, action: { t: x.t, fileId: x.fileId } } : bad('fileId');
    case 'evidence/inspect':
      if (!isId(x.fileId)) return bad('fileId');
      if (typeof x.tab !== 'string' || !(INSPECT_TABS as readonly string[]).includes(x.tab)) return bad('tab');
      return { ok: true, action: { t: x.t, fileId: x.fileId, tab: x.tab as InspectTab } };
    case 'custody/note':
      if (!isIndex(x.index)) return bad('index');
      if (!isText(x.note)) return bad('note');
      return { ok: true, action: { t: x.t, index: x.index, note: x.note } };
    case 'timeline/pin':
      if (!isId(x.slotId)) return bad('slotId');
      if (!isId(x.recordId)) return bad('recordId');
      return { ok: true, action: { t: x.t, slotId: x.slotId, recordId: x.recordId } };
    case 'timeline/unpin':
      return isId(x.slotId) ? { ok: true, action: { t: x.t, slotId: x.slotId } } : bad('slotId');
    case 'log/flag':
    case 'log/unflag':
      return isId(x.rowId) ? { ok: true, action: { t: x.t, rowId: x.rowId } } : bad('rowId');
    case 'discover':
      if (!isId(x.id)) return bad('id');
      if (!isText(x.via, 200)) return bad('via');
      return { ok: true, action: { t: x.t, id: x.id, via: x.via } };
    case 'report/set-field':
      if (typeof x.field !== 'string' || !(REPORT_FIELDS as readonly string[]).includes(x.field)) return bad('field');
      if (!isText(x.value)) return bad('value');
      return { ok: true, action: { t: x.t, field: x.field as ReportField, value: x.value } };
    case 'report/add-lesson':
      if (!isText(x.text) || x.text.trim() === '') return bad('text');
      return { ok: true, action: { t: x.t, text: x.text } };
    case 'report/remove-lesson':
      return isIndex(x.index) ? { ok: true, action: { t: x.t, index: x.index } } : bad('index');
    case 'report/submit':
      return { ok: true, action: { t: x.t } };
    default:
      return { ok: false, reason: `unknown action ${String(x.t).slice(0, 40)}` };
  }
}

function withGame(s: GameState, game: StageState): GameState {
  return { ...s, game };
}

function omit<V>(rec: Readonly<Record<string, V>>, key: string): Record<string, V> {
  const next = { ...rec };
  delete next[key];
  return next;
}

/** Apply one validated action. Returns the same state reference when nothing changes. */
export function applyGameAction(s: GameState, a: GameAction, ctx: ActionContext): { state: GameState; result: ActionResult } {
  const g = s.game;
  const j = g.judgements;
  const unchanged = { state: s, result: { ok: true, changed: false } as ActionResult };
  const refuse = (reason: string) => ({ state: s, result: { ok: false, reason } as ActionResult });
  const changed = (game: StageState) => ({ state: withGame(s, game), result: { ok: true, changed: true } as ActionResult });
  const judge = (patch: Partial<StageState['judgements']>) => changed({ ...g, judgements: { ...j, ...patch } });

  switch (a.t) {
    case 'evidence/tag': {
      if (j.tags[a.fileId] === a.tag) return unchanged;
      const label = CUSTODY_LABEL[a.tag];
      let custody = j.custody;
      if (label) {
        if (custody.length >= MAX_CUSTODY) return refuse('custody log is full');
        const rec: CustodyRecord = {
          who: ctx.examiner,
          whenMs: ctx.now,
          action: label,
          fileId: a.fileId,
          fileName: a.fileName ?? a.fileId,
          filePath: a.filePath ?? '',
          note: '',
        };
        custody = [...custody, rec];
      }
      return judge({ tags: { ...j.tags, [a.fileId]: a.tag }, custody });
    }
    case 'evidence/untag':
      return a.fileId in j.tags ? judge({ tags: omit(j.tags, a.fileId) }) : unchanged;
    case 'evidence/stage-clean':
      return j.stagedClean[a.fileId] ? unchanged : judge({ stagedClean: { ...j.stagedClean, [a.fileId]: true } });
    case 'evidence/inspect': {
      const key = `${a.fileId}:${a.tab}`;
      return j.inspected[key] ? unchanged : judge({ inspected: { ...j.inspected, [key]: true } });
    }
    case 'custody/note': {
      const rec = j.custody[a.index];
      if (!rec) return refuse('custody/note: no such record');
      if (rec.note === a.note) return unchanged;
      const custody = j.custody.map((r, i) => (i === a.index ? { ...r, note: a.note } : r));
      return judge({ custody });
    }
    case 'timeline/pin': {
      if (j.pins[a.slotId] === a.recordId) return unchanged;
      // A record occupies at most one slot: pinning it elsewhere moves it (as in the Event Viewer model).
      const pins: Record<string, string> = {};
      for (const [slot, rec] of Object.entries(j.pins)) if (rec !== a.recordId) pins[slot] = rec;
      pins[a.slotId] = a.recordId;
      return judge({ pins });
    }
    case 'timeline/unpin':
      return a.slotId in j.pins ? judge({ pins: omit(j.pins, a.slotId) }) : unchanged;
    case 'log/flag':
      return j.flags[a.rowId] ? unchanged : judge({ flags: { ...j.flags, [a.rowId]: true } });
    case 'log/unflag':
      return j.flags[a.rowId] ? judge({ flags: omit(j.flags, a.rowId) }) : unchanged;
    case 'discover':
      // The first discovery wins; later ones change nothing (progress is monotonic).
      if (g.discoveries[a.id]) return unchanged;
      return changed({ ...g, discoveries: { ...g.discoveries, [a.id]: { at: ctx.now, via: a.via } } });
    case 'report/set-field':
      if (g.report.submitted) return refuse('report is already submitted');
      if (g.report[a.field] === a.value) return unchanged;
      return changed({ ...g, report: { ...g.report, [a.field]: a.value } });
    case 'report/add-lesson':
      if (g.report.submitted) return refuse('report is already submitted');
      if (g.report.lessons.length >= 50) return refuse('too many lessons');
      return changed({ ...g, report: { ...g.report, lessons: [...g.report.lessons, a.text.slice(0, MAX_TEXT)] } });
    case 'report/remove-lesson':
      if (g.report.submitted) return refuse('report is already submitted');
      if (a.index >= g.report.lessons.length) return refuse('report/remove-lesson: no such lesson');
      return changed({ ...g, report: { ...g.report, lessons: g.report.lessons.filter((_, i) => i !== a.index) } });
    case 'report/submit':
      return g.report.submitted ? unchanged : changed({ ...g, report: { ...g.report, submitted: true } });
  }
}

/** Parse and apply in one step, for the bridge. */
export function dispatchGameAction(s: GameState, raw: unknown, ctx: ActionContext): { state: GameState; result: ActionResult; action: GameAction | null } {
  const parsed = parseGameAction(raw);
  if (!parsed.ok) return { state: s, result: { ok: false, reason: parsed.reason }, action: null };
  return { ...applyGameAction(s, parsed.action, ctx), action: parsed.action };
}
