import { describe, expect, it } from 'vitest';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { evaluate } from '../../src/core/objectives/engine';
import { simStep } from '../../src/core/sim/step';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { GAME_OBJECTIVES, WATCHED_PATHS } from '../../src/game/objectives';
import { seedStage1Sim } from '../../src/game/stage1/sim-seed';
import { STAGE1_OBJECTIVE_TEXT, stage1ObjectiveParams } from '../../src/game/stage1/objective-text';
import { COMMAND_ROWS, LFI_ROWS, LOGIN_ROWS, STAGE1_ITEMS, STAGE1_OBJECTIVES } from '../../src/game/stage1/objectives';
import { BACKDOOR, PLUGIN_DIR, WEBSHELL_RECENT, WEBSHELL_STOMPED } from '../../src/game/stage1/webroot';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { DISCOVERY } from '../../src/game/stage2/discoveries';
import { formatText, placeholdersOf } from '../../src/game/stage2/text';
import { HORROR_SEEN_FLAG } from '../../src/game/stage1/site';

const table = STAGE1_OBJECTIVE_TEXT;
const params = stage1ObjectiveParams();

describe('the Stage 1 text', () => {
  const keys = STAGE1_OBJECTIVES.flatMap((o) => [o.text.title, o.text.narration, ...o.items.flatMap((i) => [i.text.goal, ...i.text.hints])]);
  it('has every key the objectives use, and no other', () => {
    expect(keys.filter((k) => !(k in table))).toEqual([]);
    expect(Object.keys(table).filter((k) => !keys.includes(k))).toEqual([]);
  });
  it('fills every placeholder from the story, and leaves none over', () => {
    for (const [key, template] of Object.entries(table)) {
      for (const name of placeholdersOf(template)) expect(params, `${key} uses {${name}}`).toHaveProperty(name);
      expect(formatText(template, params), key).not.toMatch(/\{[A-Za-z]/);
    }
  });
  it('never uses the banned words', () => {
    expect(Object.entries(table).filter(([, v]) => /\b(correct|wrong|incorrect)\b/i.test(v)).map(([k]) => k)).toEqual([]);
  });
  it('keeps command syntax out of tiers 1 and 2, and a literal command line in tier 3 of the Terminal items', () => {
    const terminal = ['pl-1', 'pl-2', 'pl-3', 'db-1', 'db-2', 'db-3', 'ws-1', 'ws-2', 'ha-1', 'ha-2', 'ha-3'];
    for (const item of STAGE1_ITEMS) {
      const [t1, t2, t3] = item.text.hints.map((k) => table[k]!);
      for (const t of [t1!, t2!]) expect(t, item.id).not.toMatch(/`[^`]*`|(^|\s)-{1,2}[a-z]\b/);
      expect(t1!, item.id).not.toMatch(/\b(grep|find|mysql|systemctl|pkill|cat|rm|ls)\b/i);
      if (terminal.includes(item.id)) expect(t3!, item.id).toMatch(/`\$ [^`]+`/);
    }
  });
  it('has one narration line and a goal for each objective', () => {
    for (const o of STAGE1_OBJECTIVES) {
      expect(table[o.text.title]).toBeTruthy();
      expect(table[o.text.narration]).not.toMatch(/\n/);
      for (const i of o.items) expect(table[i.text.goal]).toBeTruthy();
    }
  });
});

describe('the Stage 1 objective structure', () => {
  it('ids are unique and every objective reaches a checkpoint that exists, in order', () => {
    const ids = GAME_OBJECTIVES.flatMap((o) => [o.id, ...o.items.map((i) => i.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    let last = -Infinity;
    for (const o of STAGE1_OBJECTIVES) {
      const cp = CHECKPOINTS.find((c) => c.id === o.checkpoint);
      expect(cp, o.id).toBeDefined();
      expect(cp!.order).toBeGreaterThan(last);
      last = cp!.order;
    }
    expect(last).toBeLessThan(100);
  });
  it('finds the log lines to flag in the real access log', () => {
    expect(LFI_ROWS.length).toBeGreaterThan(0);
    expect(COMMAND_ROWS.length).toBeGreaterThan(1);
    expect(LOGIN_ROWS.length).toBe(1);
  });
  it('asks the bridge to watch the three files and the plugin folder', () => {
    for (const p of [PLUGIN_DIR, BACKDOOR, WEBSHELL_RECENT, WEBSHELL_STOMPED]) expect(WATCHED_PATHS).toContain(p);
  });
});

describe('playing Stage 1 through the objectives', () => {
  const start = (): GameState => ({ ...defaultGameState(), sim: seedStage1Sim() });
  const active = (s: GameState) => evaluate(GAME_OBJECTIVES, s, CHECKPOINTS);
  const activeId = (s: GameState) => s.game.objectives.active;
  const withGame = (s: GameState, patch: Partial<GameState['game']>): GameState => ({ ...s, game: { ...s.game, ...patch } });
  const gone = (s: GameState, ...paths: string[]) => withGame(s, { watch: { ...s.game.watch, ...Object.fromEntries(paths.map((p) => [p, { exists: false }])) } });
  const step = (s: GameState, action: Parameters<typeof simStep>[1]): GameState => ({ ...s, sim: simStep(s.sim, action, STAGE2_RULES).state });

  it('moves through every objective in plot order and ends at the first Stage 2 objective', () => {
    let s = active(start());
    expect(activeId(s)).toBe('s1-site');
    // Opening a window or doing nothing completes nothing.
    expect(activeId(active(s))).toBe('s1-site');

    s = active({ ...s, flags: { ...s.flags, [HORROR_SEEN_FLAG]: true } });
    expect(activeId(s)).toBe('s1-contain');

    s = active(step(s, { t: 'net/set-adapter', enabled: false }));
    expect(activeId(s)).toBe('s1-logs');

    const flag = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, true as const]));
    s = active(withGame(s, { judgements: { ...s.game.judgements, flags: flag([LFI_ROWS[0]!]) } }));
    expect(activeId(s)).toBe('s1-logs');
    s = active(withGame(s, { judgements: { ...s.game.judgements, flags: flag([LFI_ROWS[0]!, ...COMMAND_ROWS.slice(0, -1)]) } }));
    expect(s.game.objectives.itemDone['lg-2']).toBeUndefined();
    s = active(withGame(s, { judgements: { ...s.game.judgements, flags: flag([LFI_ROWS[0]!, ...COMMAND_ROWS, LOGIN_ROWS[0]!]) } }));
    expect(activeId(s)).toBe('s1-plugin');

    s = active(gone(s, PLUGIN_DIR, BACKDOOR));
    expect(activeId(s)).toBe('s1-plugin');
    s = active({ ...s, flags: { ...s.flags, 'stage1:features-disabled': true } });
    expect(activeId(s)).toBe('s1-database');

    const found = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { at: 1, via: 'terminal:mysql' }]));
    s = active(withGame(s, { discoveries: found([DISCOVERY.dbUsers, DISCOVERY.dbPosts]) }));
    expect(activeId(s)).toBe('s1-database');
    s = active(withGame(s, { discoveries: found([DISCOVERY.dbUsers, DISCOVERY.dbPosts, DISCOVERY.dbAccounts]) }));
    expect(activeId(s)).toBe('s1-webshells');

    s = active(gone(s, WEBSHELL_RECENT));
    expect(activeId(s)).toBe('s1-webshells');
    s = active(gone(s, WEBSHELL_STOMPED));
    expect(activeId(s)).toBe('s1-haunting');

    // The reply cannot count before the folder was tried, and the folder before the server was stopped.
    s = active(withGame(s, { discoveries: { ...s.game.discoveries, ...found(['haunt:reply:1']) } }));
    expect(s.game.objectives.itemDone['ha-3']).toBeUndefined();
    s = active(step(s, { t: 'service/stop', name: 'Apache2' }));
    expect(s.game.objectives.itemDone['ha-1']).toBe(true);
    s = active(withGame(s, { discoveries: { ...s.game.discoveries, ...found([DISCOVERY.folderHeld]) } }));
    expect(activeId(s)).toBe('s1-escape');

    s = active({ ...s, flags: { ...s.flags, 'stage1:complete': true } });
    expect(activeId(s)).toBe('s2-isolate');
  });

  it('a jump to a Stage 1 checkpoint leaves the matching objective open', () => {
    const at = (id: string): GameState => active({ ...start(), flags: { 'core:checkpoint': id } });
    expect(activeId(at('s1-start'))).toBe('s1-site');
    expect(activeId(at('s1-freeze'))).toBe('s1-contain');
    expect(activeId(at('s1-haunting'))).toBe('s1-haunting');
    expect(activeId(at('s1-lockout'))).toBe('s1-escape');
    expect(activeId(at('s1-complete'))).toBe('s2-isolate');
  });
});
