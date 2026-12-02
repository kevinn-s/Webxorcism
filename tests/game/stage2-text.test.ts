import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EVIDENCE } from '../../apps/forensics/data/evidence.js';
import { registerCoreCommands } from '../../apps/terminal/core/commands.js';
import { parse } from '../../apps/terminal/core/parse.js';
import { createRegistry } from '../../apps/terminal/core/registry.js';
import { tokenize } from '../../apps/terminal/core/tokenize.js';
import { applyCheckpoint, resolveCheckpoint } from '../../src/core/checkpoint';
import { defaultGameState } from '../../src/core/game-state';
import { SELECTORS, type SelectorName } from '../../src/core/selectors';
import { SIM_ACTION_TYPES } from '../../src/core/sim/actions';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { BARKS, GENERIC_BARKS, NEUTRAL_BARK_KEYS } from '../../src/game/stage2/barks';
import { DISCOVERY } from '../../src/game/stage2/discoveries';
import { ALL_ITEMS, OBJECTIVES } from '../../src/game/stage2/objectives';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { PLANTED, REQUIRED } from '../../src/game/stage2/salvage';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import * as story from '../../src/game/stage2/story';
import { STAGE2_COMMAND_NAMES, stage2Command } from '../../src/game/stage2/terminal-commands';
import { TEXT_TABLES, createText, formatText, placeholdersOf } from '../../src/game/stage2/text';
import en from '../../src/game/stage2/text/en.json';
import { textKey } from '../../src/game/stage2/text/keys';
import { stage2Params } from '../../src/game/stage2/text/params';
import { renderTextReference } from '../../src/game/stage2/text/reference';
import { usedTextKeys } from '../../src/game/stage2/text/used';

const table = en as Record<string, string>;
const params = stage2Params();
const used = usedTextKeys();
const text = (key: string) => formatText(table[key] ?? '', params);

/** Fail with one line per violation, each naming the key and the rule it breaks. */
function expectNoViolations(violations: string[]) {
  if (violations.length) throw new Error(`\n${violations.length} violation(s):\n  - ${violations.join('\n  - ')}`);
}

// ---------------------------------------------------------------------------------------------------------
// The rules, as functions, so each can be tested on its own

const BANNED_WORDS = /\b(correct|wrong|incorrect)\b/i;
const bannedWord = (s: string) => BANNED_WORDS.exec(s)?.[1] ?? null;

/**
 * Command names. Names that are not English words are flagged anywhere; names that are ("find", "copy", "net",
 * "move") only as "the X command" or inside a code span, so "Copy before you delete." is fine in tier 1.
 */
const DISTINCT_COMMANDS = 'schtasks|tasklist|attrib|takeown|icacls|sfc|chkdsk|bootrec|rmdir|netstat|mysql|mysqldump|vssadmin|grep|regedit';
const SHARED_COMMANDS = 'sc|reg|net|find|del|cat|ls|cp|mv|rm|hash|unzip|copy|move|md5sum|sha1sum';
const COMMAND_NAME = new RegExp(
  `\\b(?:${DISTINCT_COMMANDS})\\b|\\b(?:${SHARED_COMMANDS})\\s+command\\b|\`(?:${DISTINCT_COMMANDS}|${SHARED_COMMANDS})\``,
  'i',
);
const commandName = (s: string) => COMMAND_NAME.exec(s)?.[0] ?? null;

/** The apps and areas a tier 1 hint may point at. */
const AREA_NAME = /\b(Terminal|Event Viewer|Forensic Viewer|Network & Firewall|Notepad|Explorer|Incident Report|Browser|boot menu|behind the machine)\b/;
const areaName = (s: string) => AREA_NAME.exec(s)?.[1] ?? null;

const COMMANDS = 'schtasks|tasklist|sc|reg|net|attrib|takeown|icacls|sfc|chkdsk|bootrec|rmdir|netstat|mysql|vssadmin|find|grep|cat|ls|cp|mv|rm|del|hash|unzip';
const FLAG = /(?:^|\s)(\/[A-Za-z]{1,2}|-{1,2}[A-Za-z][A-Za-z0-9-]*)(?=\s|$|[.,;:)`"])/;
const OPERATOR = /\s(\|\||&&|\||>>?|<)\s/;
const COMMAND_IN_CODE = new RegExp('`(?:' + COMMANDS + ')\\s+\\S[^`]*`');
/** Command syntax: a flag such as `/v` or `-r`, a shell operator, or a command line inside a code span. */
function commandSyntax(s: string): string | null {
  return FLAG.exec(s)?.[1] ?? OPERATOR.exec(s)?.[1] ?? COMMAND_IN_CODE.exec(s)?.[0] ?? null;
}

describe('the rule checks catch what they are meant to catch', () => {
  it('command syntax: flags, operators and command lines in code are found; plain guidance is not', () => {
    for (const bad of ['Run schtasks /query /v and look.', 'Use `reg query HKLM` first.', 'Pipe it: dir | find x', 'Try attrib -r -s -h on it.', 'A flag /s here.'])
      expect(commandSyntax(bad), bad).not.toBeNull();
    for (const ok of [
      'Read-only, system and hidden flags stand in the way. Clear them first.',
      'Accounts are removed with the net command.',
      'Open `wdog.exe` and read it. A harmless-sounding name. See /var/www/html.',
      'Query scheduled tasks in the Terminal.',
    ])
      expect(commandSyntax(ok), ok).toBeNull();
  });

  it('banned words: correct, wrong and incorrect, as whole words, any case', () => {
    for (const bad of ['That is correct.', 'Wrong one.', 'an incorrect guess', 'WRONG']) expect(bannedWord(bad), bad).not.toBeNull();
    for (const ok of ['Copyrighted', 'Strange...', 'It is a normal request.', 'corrected', 'Right away', 'The right door.', 'wrongdoing']) expect(bannedWord(ok), ok).toBeNull();
  });

  it('command names: found as bare names, "the X command" and code spans; ordinary words are not', () => {
    for (const bad of [
      'Run schtasks and look.',
      'Accounts are removed with the net command.',
      'The find command can do that.',
      'Use `reg` for it.',
      'The mysql client reads it.',
      'Then chkdsk.',
    ])
      expect(commandName(bad), bad).not.toBeNull();
    for (const ok of [
      'Copy before you delete.',
      'Find the account the attacker created.',
      'The Terminal can list what is running.',
      'The database client in the Terminal.',
      'The Network & Firewall panel.',
      'Look for a net of connections, and the move you want to make.',
      'The registry holds three places.',
    ])
      expect(commandName(ok), ok).toBeNull();
  });

  it('areas: the apps and places a tier 1 hint may point at', () => {
    for (const ok of ['The Terminal can show it.', 'The Forensic Viewer shows bytes.', 'The cables behind the machine.', 'The boot menu, early in startup.', 'The Network & Firewall panel.'])
      expect(areaName(ok), ok).not.toBeNull();
    for (const bad of ['Some folders refuse you.', 'Services that start with the machine.', 'A text file that rewrites names.'])
      expect(areaName(bad), bad).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
// The string table

describe('en.json against the code', () => {
  it('every key used in code exists in en.json', () => {
    expectNoViolations(used.filter((k) => !(k in table)).map((k) => `${k}: used by the code but missing from en.json (every key used in code must exist)`));
  });

  it('en.json has no unused key', () => {
    const usedSet = new Set(used);
    expectNoViolations(Object.keys(table).filter((k) => !usedSet.has(k)).map((k) => `${k}: in en.json but no code uses it (no unused keys)`));
  });

  it('code uses no key twice under different definitions, and every key follows the naming scheme', () => {
    const scheme = /^(objective\.[a-z0-9-]+\.(title|narration|outro)|item\.[a-z0-9-]+\.(goal|hint\.[123])|bark\.(generic\.[a-z-]+|[a-z-]+\.[a-z0-9-]+|neutral)\.(right|wrong|[1-9])|hud\.[a-z]+\.[a-z]+)$/;
    expectNoViolations(Object.keys(table).filter((k) => !scheme.test(k)).map((k) => `${k}: does not follow the key scheme (objective.<id>.*, item.<id>.*, bark.<action>.<group>.<outcome>)`));
    expect(new Set(used).size).toBe(used.length);
  });

  it('keys written as literals anywhere in src/ exist in en.json', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    const literal = /['"`]((?:objective|item|bark|hud)\.[a-z0-9][a-z0-9.-]*)['"`]/g;
    const violations: string[] = [];
    for (const file of files) {
      for (const m of readFileSync(file, 'utf8').matchAll(literal)) {
        if (/\.(ts|tsx|js|mjs|css|json|html)$/.test(m[1]!)) continue; // a file name in a comment, not a text key
        if (!(m[1]! in table)) violations.push(`${m[1]}: written in ${relative(process.cwd(), file)} but missing from en.json (every key used in code must exist)`);
      }
    }
    expectNoViolations(violations);
  });

  it('every text is non-empty and has no stray spaces', () => {
    expectNoViolations(
      Object.entries(table)
        .filter(([, v]) => typeof v !== 'string' || v.trim() === '' || v !== v.trim() || /\s{2,}/.test(v))
        .map(([k]) => `${k}: empty, or with leading, trailing or doubled spaces (text must be clean)`),
    );
  });
});

describe('items and objectives', () => {
  it('every item has a goal and three hint tiers, in en.json', () => {
    const violations: string[] = [];
    for (const item of ALL_ITEMS) {
      if (!table[item.text.goal]) violations.push(`${item.text.goal}: item ${item.id} has no goal text (every item needs a goal)`);
      if (item.text.hints.length !== 3) violations.push(`item.${item.id}.hint: ${item.text.hints.length} tiers (every item needs three hint tiers)`);
      item.text.hints.forEach((key, i) => {
        if (key !== textKey.itemHint(item.id, (i + 1) as 1 | 2 | 3)) violations.push(`${key}: not the key for tier ${i + 1} of ${item.id} (tiers are 1 direction, 2 method, 3 answer)`);
        if (!table[key]) violations.push(`${key}: item ${item.id} has no text for tier ${i + 1} (every item needs three hint tiers)`);
      });
    }
    expectNoViolations(violations);
    expect(ALL_ITEMS.length).toBeGreaterThanOrEqual(40);
  });

  it('hint tiers 1 and 2 contain no command syntax', () => {
    const violations: string[] = [];
    for (const item of ALL_ITEMS) {
      ([1, 2] as const).forEach((tier) => {
        const key = textKey.itemHint(item.id, tier);
        const found = commandSyntax(text(key));
        if (found) violations.push(`${key}: tier ${tier} contains command syntax "${found}" (tiers 1 and 2 give direction and method, not flags, operators or command lines)`);
      });
    }
    expectNoViolations(violations);
  });

  it('hint tier 1 names the app or area and never a command name; command names start in tier 2', () => {
    const violations: string[] = [];
    for (const item of ALL_ITEMS) {
      const key = textKey.itemHint(item.id, 1);
      const line = text(key);
      const command = commandName(line);
      if (command) violations.push(`${key}: tier 1 names the command "${command}" (tier 1 names the app or area only; move command names to tier 2)`);
      if (!areaName(line))
        violations.push(`${key}: tier 1 names no app or area (tier 1 says where to look, for example the Terminal, the Forensic Viewer or the Event Viewer)`);
    }
    expectNoViolations(violations);
  });

  it('at least some tier 2 lines name the command to use, so the move from tier 1 to tier 2 adds something', () => {
    const named = ALL_ITEMS.filter((i) => commandName(text(textKey.itemHint(i.id, 2))));
    expect(named.length).toBeGreaterThanOrEqual(15);
  });

  it('every objective has a title and a one-line narration, and only the last has an outro', () => {
    const violations: string[] = [];
    for (const o of OBJECTIVES) {
      if (!table[o.text.title]) violations.push(`${o.text.title}: objective ${o.id} has no title`);
      const narration = table[o.text.narration] ?? '';
      if (!narration) violations.push(`${o.text.narration}: objective ${o.id} has no narration`);
      if (/\n/.test(narration) || narration.length > 220) violations.push(`${o.text.narration}: narration must be one short line (at most 220 characters)`);
      if (o.text.outro && o !== OBJECTIVES.at(-1)) violations.push(`${o.text.outro}: only the last objective has an outro`);
    }
    expectNoViolations(violations);
  });

  it('tracker goals state goals, not commands', () => {
    expectNoViolations(ALL_ITEMS.flatMap((i) => (commandSyntax(text(i.text.goal)) ? [`${i.text.goal}: goal contains command syntax (items are goals, never commands)`] : [])));
  });

  it('banner titles are plain text with no label or badge wording', () => {
    expectNoViolations(OBJECTIVES.filter((o) => /new objective/i.test(text(o.text.title))).map((o) => `${o.text.title}: banner shows the title only (decision 12)`));
  });
});

describe('barks', () => {
  const barkKeys = Object.keys(table).filter((k) => k.startsWith('bark.'));

  it('no bark uses a banned word (correct, wrong, incorrect)', () => {
    expectNoViolations(
      barkKeys.flatMap((k) => {
        const hit = bannedWord(text(k));
        return hit ? [`${k}: bark says "${hit}" (barks never say correct, wrong or incorrect)`] : [];
      }),
    );
  });

  it('every bark is one short line', () => {
    expectNoViolations(barkKeys.filter((k) => /\n/.test(text(k)) || text(k).length > 160).map((k) => `${k}: a bark is one line of at most 160 characters`));
  });

  it('the uneasy and neutral tones follow the outcome', () => {
    const violations: string[] = [];
    for (const g of GENERIC_BARKS.filter((x) => x.outcome === 'wrong' && x.action !== 'denied' && x.action !== 'stage-clean' && x.action !== 'discover')) {
      if (!/normal request/i.test(text(g.key))) violations.push(`${g.key}: the neutral line is "This seems like a normal request." (stage2 Req 5.2)`);
    }
    for (const g of GENERIC_BARKS.filter((x) => x.outcome === 'right')) {
      if (!/^Okay, this is weird\./.test(text(g.key))) violations.push(`${g.key}: an uneasy line starts "Okay, this is weird." (stage2 Req 5.3)`);
    }
    expectNoViolations(violations);
    expect(NEUTRAL_BARK_KEYS).toHaveLength(4);
  });

  it('every bark trigger names a record that exists', () => {
    const eventIds = new Set(story.buildEventLog().map((e) => e.id));
    const evidenceIds = new Set((EVIDENCE as { id: string }[]).map((f) => f.id));
    const discoveryIds = new Set<string>([
      ...Object.values(DISCOVERY),
      ...(story.TASKS as readonly { discovery: string }[]).map((t) => t.discovery),
      ...(story.SERVICES as readonly { discovery: string }[]).map((t) => t.discovery),
      ...(story.BACKDOOR_RULES as readonly { discovery: string }[]).map((t) => t.discovery),
      story.REGISTRY_ITEMS.run.discovery,
      story.REGISTRY_ITEMS.ifeo.discovery,
      story.REGISTRY_ITEMS.bootExecute.discovery,
      story.ROGUE_ACCOUNT.discovery,
      story.POISONED_HOSTS.discovery,
    ]);
    // Deny codes the sim and the story rules can return.
    const denyCodes = new Set(['evidence-not-kept', 'protected-attrs', 'protected-account', 'access-denied', 'log-full']);
    const violations: string[] = [];
    for (const b of BARKS) {
      for (const r of b.records) {
        const ok =
          b.action === 'pin' ? eventIds.has(r)
            : b.action === 'tag' || b.action === 'stage-clean' || b.action === 'flag' ? evidenceIds.has(r)
              : b.action === 'discover' ? discoveryIds.has(r)
                : b.action === 'sim' ? (SIM_ACTION_TYPES as readonly string[]).includes(r)
                  : denyCodes.has(r);
        if (!ok) violations.push(`${b.key}: record "${r}" does not exist for action ${b.action} (every bark names a real record)`);
      }
      if (b.action === 'tag')
        for (const d of b.detail ?? []) if (!['restore', 'quarantine', 'evidence'].includes(d)) violations.push(`${b.key}: detail "${d}" is not a tag`);
    }
    expectNoViolations(violations);
  });

  it('every accepted timeline record and every planted file has a scripted bark for both outcomes', () => {
    const violations: string[] = [];
    for (const [slot, ids] of Object.entries(story.TIMELINE_EXPECTED) as [string, readonly string[]][])
      for (const id of ids)
        for (const outcome of ['right', 'wrong'] as const)
          if (!BARKS.some((b) => b.action === 'pin' && b.outcome === outcome && b.records.includes(id))) violations.push(`bark.pin.*.${outcome}: no scripted ${outcome} bark for ${id} (slot ${slot})`);
    for (const id of PLANTED)
      for (const outcome of ['right', 'wrong'] as const)
        if (!BARKS.some((b) => b.action === 'tag' && b.outcome === outcome && b.records.includes(id))) violations.push(`bark.tag.*.${outcome}: no scripted ${outcome} bark for planted file ${id}`);
    expectNoViolations(violations);
  });

  it('every action type has a generic fallback for each outcome it can speak', () => {
    const have = new Set(GENERIC_BARKS.map((g) => `${g.action}.${g.outcome}`));
    const violations = ['pin', 'tag', 'flag', 'discover', 'stage-clean'].flatMap((a) => (['right', 'wrong'] as const).filter((o) => !have.has(`${a}.${o}`)).map((o) => `bark.generic.${a}.${o}: missing generic fallback (unscripted records need a neutral line)`));
    expectNoViolations(violations);
  });
});

describe('placeholders follow the story', () => {
  const placeholderUse = new Map<string, string[]>();
  for (const [k, v] of Object.entries(table)) for (const name of placeholdersOf(v)) placeholderUse.set(name, [...(placeholderUse.get(name) ?? []), k]);

  it('every placeholder used in en.json has a parameter, and every parameter has a value', () => {
    const violations: string[] = [];
    for (const [name, keys] of placeholderUse) if (!(name in params)) violations.push(`${keys[0]}: placeholder {${name}} has no parameter in params.ts`);
    for (const [name, value] of Object.entries(params)) if (typeof value !== 'string' || value === '' || value === 'undefined') violations.push(`{${name}}: parameter has no value in params.ts`);
    expectNoViolations(violations);
  });

  it('every parameter is used by some text', () => {
    expectNoViolations(Object.keys(params).filter((name) => !placeholderUse.has(name)).map((name) => `{${name}}: parameter in params.ts that no text uses (remove it or use it)`));
  });

  it('no formatted text has a placeholder left over or a bare brace', () => {
    expectNoViolations(Object.keys(table).filter((k) => /[{}]/.test(text(k))).map((k) => `${k}: unresolved placeholder or stray brace after formatting`));
  });

  it('the parameters are the story data, not copies of it', () => {
    const tasks = story.TASKS as readonly { name: string; everyMinutes?: number }[];
    const services = story.SERVICES as readonly { name: string; displayName: string }[];
    const binaries = story.BINARIES as readonly { name: string; winPath: string; role: string }[];
    expect(params).toMatchObject({
      task1: tasks[0]!.name,
      task2: tasks[1]!.name,
      task3: tasks[2]!.name,
      task2Minutes: String(tasks[1]!.everyMinutes),
      service1: services[0]!.name,
      service2: services[1]!.name,
      runValue: story.REGISTRY_ITEMS.run.name,
      bootEntry: story.REGISTRY_ITEMS.bootExecute.entry,
      account: story.ROGUE_ACCOUNT.name,
      stagerName: binaries.find((b) => b.role === 'stager')!.name,
      payloadName: binaries.find((b) => b.role === 'payload')!.name,
      wdogPath: binaries.find((b) => b.name === 'wdog.exe')!.winPath,
      cutoffClock: '02:10',
      recoveredDir: 'E:\\Recovered',
    });
    // A renamed task shows up in the hint text without touching en.json.
    expect(text('item.er-4.hint.3')).toContain('$ schtasks /delete /tn NetInterfaceCheck /f');
    const renamed = createText({ ...params, task1: 'RenamedTask' }, { onProblem: () => { } });
    expect(renamed.get('item.er-4.hint.3')).toContain('/tn RenamedTask /f');
  });
});

describe('the readable reference', () => {
  it('renders every objective, every tier and every bark line from en.json', () => {
    const md = renderTextReference('en');
    for (const o of OBJECTIVES) expect(md, o.id).toContain(`## ${o.id}: ${text(o.text.title)}`);
    for (const i of ALL_ITEMS) for (const key of [i.text.goal, ...i.text.hints]) expect(md, key).toContain(text(key));
    for (const key of used.filter((k) => k.startsWith('bark.'))) expect(md, key).toContain(text(key));
    expect(md).not.toMatch(/[{}]/);
  });
});

describe('the text loader', () => {
  it('fills placeholders, keeps escaped braces, and reports an unknown placeholder once', () => {
    const problems: string[] = [];
    expect(formatText('Delete {a} and {{b}}', { a: 'x' })).toBe('Delete x and {b}');
    expect(formatText('Hi {nope}', {}, (n) => problems.push(n))).toBe('Hi {nope}');
    expect(problems).toEqual(['nope']);
    expect(placeholdersOf('{a} {b} {a} {{c}}')).toEqual(['a', 'b']);
  });

  it('a missing key returns the key and is reported once; another language falls back to English', () => {
    const problems: string[] = [];
    const t = createText({}, { onProblem: (m) => problems.push(m), tables: { en: { 'a.b': 'English' }, xx: { 'c.d': 'Other' } }, locale: 'xx' });
    expect(t.get('c.d')).toBe('Other');
    expect(t.get('a.b')).toBe('English');
    expect(t.get('x.y')).toBe('x.y');
    expect(t.get('x.y')).toBe('x.y');
    expect(problems).toHaveLength(1);
    expect(t.has('x.y')).toBe(false);
    expect(Object.keys(TEXT_TABLES)).toEqual(['en']);
  });
});

describe('the English fallback with a partial in-memory table', () => {
  it('a table that defines one key overrides it, and every other real key still resolves from English without a warning', () => {
    const problems: string[] = [];
    const partial = { 'item.pe-2.goal': 'Override used only by this test' };
    const t = createText(params, { locale: 'partial', tables: { en: table, partial }, onProblem: (m) => problems.push(m) });
    expect(t.get('item.pe-2.goal')).toBe('Override used only by this test');
    expect(t.get('item.pe-3.goal')).toBe(text('item.pe-3.goal'));
    expect(t.get('item.er-4.hint.3')).toBe(text('item.er-4.hint.3')); // placeholders are filled on the fallback path too
    expect(t.has('item.pe-3.goal')).toBe(true);
    expect(problems).toEqual([]);
    expect(Object.keys(TEXT_TABLES)).toEqual(['en']); // no second language ships
  });
});

describe('objective structure', () => {
  const base = { baseline: seedStage2Sim(), rules: STAGE2_RULES };
  const stateAt = (id: string) => {
    const r = resolveCheckpoint(CHECKPOINTS, id);
    if (!r.ok) throw new Error('resolve ' + id);
    return applyCheckpoint(defaultGameState(), r.value, base);
  };

  it('ids are unique, dependencies point at items of the same objective, and every objective has a checkpoint', () => {
    const violations: string[] = [];
    const seen = new Set<string>();
    let lastOrder = -1;
    for (const o of OBJECTIVES) {
      const cp = CHECKPOINTS.find((c) => c.id === o.checkpoint);
      if (!cp) violations.push(`${o.id}: checkpoint ${o.checkpoint} does not exist`);
      else if (cp.order <= lastOrder) violations.push(`${o.id}: objectives must be in checkpoint order`);
      lastOrder = cp?.order ?? lastOrder;
      if (o.checkpoint !== o.id) violations.push(`${o.id}: the checkpoint id is the objective id`);
      const ids = new Set(o.items.map((i) => i.id));
      for (const item of o.items) {
        if (seen.has(item.id)) violations.push(`${item.id}: item id used twice`);
        seen.add(item.id);
        for (const dep of item.dependsOn ?? []) if (!ids.has(dep)) violations.push(`${item.id}: depends on ${dep}, which is not an item of ${o.id}`);
      }
    }
    expectNoViolations(violations);
  });

  it('an item reads only selectors it declares in `watches` (stage2 Property S2-P3)', () => {
    const violations: string[] = [];
    for (const [label, state] of [['the start', defaultGameState()], ['s2-safe-mode', stateAt('s2-safe-mode')]] as const) {
      for (const item of ALL_ITEMS) {
        const read = ((name: SelectorName) => {
          if (!item.watches.includes(name)) violations.push(`${item.id}: reads "${name}" at ${label} but does not declare it in watches`);
          return SELECTORS[name](state);
        }) as Parameters<typeof item.done>[0];
        expect(() => item.done(read), `${item.id} at ${label}`).not.toThrow();
      }
    }
    expectNoViolations([...new Set(violations)]);
  });

  it('at the Safe Mode start only the Phase 1 items are done', () => {
    const state = stateAt('s2-safe-mode');
    const read = ((name: SelectorName) => SELECTORS[name](state)) as Parameters<(typeof ALL_ITEMS)[number]['done']>[0];
    const done = ALL_ITEMS.filter((i) => i.done(read)).map((i) => i.id);
    expect(done).toEqual(['iso-1', 'safe-1']);
  });

  it('the salvage sets: planted files are never required, traps and overwritten photos are', () => {
    expect(REQUIRED.some((id) => PLANTED.includes(id))).toBe(false);
    for (const id of ['doc-q4', 'doc-invoice-batch', 'pic-0733', 'pic-0784', 'del-clientdb']) expect(REQUIRED, id).toContain(id);
    expect(REQUIRED).not.toContain('del-ssn');
    expect(PLANTED).toHaveLength(8);
  });
});

describe('tier 3 command lines run through the Terminal (decision 23, 24)', () => {
  // The names of the commands the Terminal already ships (increment 9 adds the Stage 2 set; see the manifest).
  const coreNames: ReadonlySet<string> = (() => {
    const reg = createRegistry();
    registerCoreCommands(reg);
    return new Set((reg.list({ includeHidden: true }) as { name: string }[]).map((d) => d.name));
  })();

  /** The `$ ...` command lines inside a rendered hint (a code span that starts with a prompt). */
  const commandLinesOf = (s: string): string[] => {
    const out: string[] = [];
    for (const m of s.matchAll(/`([^`]*)`/g)) if (m[1]!.startsWith('$ ')) out.push(m[1]!.slice(2).trim());
    return out;
  };

  /** A flag token: `-x`, `--xyz`, or `/x` with a single segment (so a POSIX path `/WINDOWS/...` is not a flag). */
  const isFlag = (tok: string) => /^-{1,2}[A-Za-z]/.test(tok) || /^\/[A-Za-z][A-Za-z0-9]*$/.test(tok);

  const argvsOf = (script: { items: { first: { commands: { argv: string[] }[] }; rest: { pipeline: { commands: { argv: string[] }[] } }[] }[] }): string[][] => {
    const out: string[][] = [];
    for (const item of script.items) for (const p of [item.first, ...item.rest.map((r) => r.pipeline)]) for (const c of p.commands) out.push(c.argv);
    return out;
  };

  /** Validate one command line against the live tokenizer, parser and the known command set. */
  function validateLine(line: string): string[] {
    const toks = tokenize(line, {});
    if (!toks.ok) return [`does not tokenize (${toks.error.message})`];
    const tree = parse(toks.value);
    if (!tree.ok) return [`does not parse (${tree.error.message})`];
    const argvs = argvsOf(tree.value);
    if (argvs.length === 0) return ['has no command'];
    const problems: string[] = [];
    for (const argv of argvs) {
      const name = argv[0]!;
      const spec = stage2Command(name);
      if (!coreNames.has(name) && !STAGE2_COMMAND_NAMES.has(name)) {
        problems.push(`command "${name}" does not exist (not a core built-in or a Stage 2 command)`);
        continue;
      }
      if (spec) {
        for (const tok of argv.slice(1)) {
          if (isFlag(tok) && !spec.flags.includes(tok)) problems.push(`"${name}" does not accept the flag "${tok}" (accepts: ${spec.flags.join(' ') || 'none'})`);
        }
      }
    }
    return problems;
  }

  it('the checks catch a bad flag, an unknown command and a parse error (self-test)', () => {
    expect(validateLine('sfc /scannow')).toEqual([]);
    expect(validateLine('chkdsk C: /f')).toEqual([]);
    expect(validateLine('cat /WINDOWS/system32/drivers/etc/hosts')).toEqual([]); // core command, POSIX path is not a flag
    expect(validateLine('mysql wordpress -e "source E:\\x.sql"')).toEqual([]);
    expect(validateLine('sfc /nope')[0]).toMatch(/does not accept the flag/);
    expect(validateLine('frobnicate x')[0]).toMatch(/does not exist/);
    expect(validateLine("rm 'unterminated")[0]).toMatch(/does not tokenize/);
  });

  it('every command line in a tier 3 hint parses and uses a command that exists with accepted flags', () => {
    const violations: string[] = [];
    let total = 0;
    for (const item of ALL_ITEMS) {
      const line = text(textKey.itemHint(item.id, 3));
      for (const cmd of commandLinesOf(line)) {
        total += 1;
        for (const problem of validateLine(cmd)) violations.push(`item.${item.id}.hint.3: \`${cmd}\` — ${problem}`);
      }
    }
    expectNoViolations(violations);
    // Guard against the extraction silently finding nothing.
    expect(total).toBeGreaterThanOrEqual(25);
  });

  it('every Terminal item shows its exact command line in tier 3 (decision 24)', () => {
    const terminalItems = ['pe-1', 'pe-2', 'pe-3', 'pe-4', 'pe-5', 'pe-6', 'er-1', 'er-2', 'er-3', 'er-4', 'er-5', 'er-6', 'er-7', 're-1', 're-3', 're-4', 're-5', 're-6', 're-7', 'rc-2', 'rc-3', 'rc-4', 'rc-6'];
    const violations = terminalItems
      .filter((id) => commandLinesOf(text(textKey.itemHint(id, 3))).length === 0)
      .map((id) => `item.${id}.hint.3: a Terminal item must show at least one \`$ ...\` command line (decision 24)`);
    expectNoViolations(violations);
  });

  it('the user-named examples read exactly as asked', () => {
    expect(text('item.re-4.hint.3')).toContain('$ sfc /scannow');
    expect(text('item.re-4.hint.3')).toContain('$ chkdsk C: /f');
    expect(text('item.re-4.hint.3')).toContain('$ bootrec /fixboot');
    expect(text('item.rc-6.hint.3')).toContain('$ netstat -ano');
    expect(text('item.pe-1.hint.3')).toContain('$ tasklist /svc');
  });
});
