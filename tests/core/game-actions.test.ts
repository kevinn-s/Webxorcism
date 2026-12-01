import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyGameAction, dispatchGameAction, parseGameAction, type GameAction } from '../../src/core/game-actions';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { arbGameState } from '../support/arb-state';
import { fcOpts } from '../support/fc';

const ctx = { now: 1000, examiner: 'A. Reyes (IR analyst)' };
const run = (s: GameState, a: GameAction) => applyGameAction(s, a, ctx);

describe('game actions', () => {
  it('tagging Evidence or Quarantine records custody; Restore does not', () => {
    let s = defaultGameState();
    s = run(s, { t: 'evidence/tag', fileId: 'doc-q4', tag: 'restore', fileName: 'Q4_Financial_Report.doc' }).state;
    expect(s.game.judgements.custody).toHaveLength(0);
    s = run(s, { t: 'evidence/tag', fileId: 'doc-q4', tag: 'quarantine', fileName: 'Q4_Financial_Report.doc', filePath: 'C:/My Documents/Q4_Financial_Report.doc' }).state;
    expect(s.game.judgements.tags['doc-q4']).toBe('quarantine');
    expect(s.game.judgements.custody).toEqual([
      { who: ctx.examiner, whenMs: 1000, action: 'Quarantine', fileId: 'doc-q4', fileName: 'Q4_Financial_Report.doc', filePath: 'C:/My Documents/Q4_Financial_Report.doc', note: '' },
    ]);
    // Same tag again: no change and no second custody record.
    const again = run(s, { t: 'evidence/tag', fileId: 'doc-q4', tag: 'quarantine' });
    expect(again.state).toBe(s);
    expect(again.result).toEqual({ ok: true, changed: false });
  });

  it('a pinned record moves between slots and occupies at most one', () => {
    let s = defaultGameState();
    s = run(s, { t: 'timeline/pin', slotId: 'execution', recordId: 'ev-1' }).state;
    s = run(s, { t: 'timeline/pin', slotId: 'persistence', recordId: 'ev-1' }).state;
    expect(s.game.judgements.pins).toEqual({ persistence: 'ev-1' });
    s = run(s, { t: 'timeline/pin', slotId: 'persistence', recordId: 'ev-2' }).state;
    expect(s.game.judgements.pins).toEqual({ persistence: 'ev-2' });
    s = run(s, { t: 'timeline/unpin', slotId: 'persistence' }).state;
    expect(s.game.judgements.pins).toEqual({});
  });

  it('the first discovery wins', () => {
    let s = defaultGameState();
    s = run(s, { t: 'discover', id: 'task:NetInterfaceCheck', via: 'schtasks /query /v' }).state;
    const later = applyGameAction(s, { t: 'discover', id: 'task:NetInterfaceCheck', via: 'other' }, { ...ctx, now: 9 });
    expect(later.state).toBe(s);
    expect(s.game.discoveries['task:NetInterfaceCheck']).toEqual({ at: 1000, via: 'schtasks /query /v' });
  });

  it('flags, inspect, stage-clean, custody notes and the report', () => {
    let s = defaultGameState();
    s = run(s, { t: 'log/flag', rowId: 'line-42' }).state;
    s = run(s, { t: 'evidence/inspect', fileId: 'file-payload-exe', tab: 'hex' }).state;
    s = run(s, { t: 'evidence/stage-clean', fileId: 'img-0733' }).state;
    s = run(s, { t: 'evidence/tag', fileId: 'f', tag: 'evidence' }).state;
    s = run(s, { t: 'custody/note', index: 0, note: 'hash taken' }).state;
    expect(s.game.judgements.flags).toEqual({ 'line-42': true });
    expect(s.game.judgements.inspected).toEqual({ 'file-payload-exe:hex': true });
    expect(s.game.judgements.stagedClean).toEqual({ 'img-0733': true });
    expect(s.game.judgements.custody[0]!.note).toBe('hash taken');
    expect(run(s, { t: 'custody/note', index: 5, note: 'x' }).result.ok).toBe(false);
    s = run(s, { t: 'log/unflag', rowId: 'line-42' }).state;
    expect(s.game.judgements.flags).toEqual({});

    s = run(s, { t: 'report/set-field', field: 'who', value: 'svc_sys' }).state;
    s = run(s, { t: 'report/add-lesson', text: 'Alert on failed backups' }).state;
    s = run(s, { t: 'report/submit' }).state;
    expect(s.game.report).toMatchObject({ who: 'svc_sys', lessons: ['Alert on failed backups'], submitted: true });
    expect(run(s, { t: 'report/set-field', field: 'what', value: 'x' }).result.ok).toBe(false);
  });

  it('refuses bulk or malformed actions without changing state', () => {
    const s = defaultGameState();
    const bad: unknown[] = [
      null,
      'evidence/tag',
      { t: 'evidence/tag-all', tag: 'evidence' },
      { t: 'evidence/tag', fileId: ['a', 'b'], tag: 'evidence' },
      { t: 'evidence/tag', fileId: 'a', tag: 'delete' },
      { t: 'evidence/inspect', fileId: 'a', tab: 'run' },
      { t: 'timeline/pin', slotId: '../x', recordId: 'ev' },
      { t: 'report/set-field', field: '__proto__', value: 'x' },
      { t: 'discover', id: 'a', via: 'x'.repeat(500) },
      { t: 'custody/note', index: -1, note: '' },
    ];
    for (const raw of bad) {
      const out = dispatchGameAction(s, raw, ctx);
      expect(out.result.ok).toBe(false);
      expect(out.state).toBe(s);
    }
  });

  it('dispatch is total: never throws, and refusals keep the state reference', () => {
    fc.assert(
      fc.property(arbGameState, fc.anything(), (s, raw) => {
        const out = dispatchGameAction(s, raw, ctx);
        if (!out.result.ok) expect(out.state).toBe(s);
        if (out.result.ok && !out.result.changed) expect(out.state).toBe(s);
      }),
      fcOpts,
    );
  });

  it('parse accepts each documented action shape', () => {
    expect(parseGameAction({ t: 'report/submit' }).ok).toBe(true);
    expect(parseGameAction({ t: 'evidence/untag', fileId: 'x' }).ok).toBe(true);
    expect(parseGameAction({ t: 'report/remove-lesson', index: 0 }).ok).toBe(true);
  });
});
