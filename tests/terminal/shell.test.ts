import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { tokenize, quote } from '../../apps/terminal/core/tokenize.js';
import { parse } from '../../apps/terminal/core/parse.js';
import { createRegistry } from '../../apps/terminal/core/registry.js';
import { execute } from '../../apps/terminal/core/execute.js';

const tok = (line: string, env: Record<string, string> = {}) => tokenize(line, env) as any;

describe('tokenizer', () => {
  it('splits words and operators with columns that strictly increase', () => {
    const r = tok('echo a | grep b');
    expect(r.ok).toBe(true);
    const cols = r.value.map((t: any) => t.col);
    for (let i = 1; i < cols.length; i++) expect(cols[i]).toBeGreaterThan(cols[i - 1]);
    expect(r.value.map((t: any) => t.value)).toEqual(['echo', 'a', '|', 'grep', 'b']);
  });

  it('single quotes are literal; double quotes expand variables', () => {
    expect(tok("echo '$X'", { X: 'v' }).value[1].value).toBe('$X');
    expect(tok('echo "$X"', { X: 'v' }).value[1].value).toBe('v');
  });

  it('unknown variables expand to empty; $? reads env', () => {
    expect(tok('echo $NOPE').value[1].value).toBe('');
    expect(tok('echo $?', { '?': '3' }).value[1].value).toBe('3');
  });

  it('backslash escapes the next character', () => {
    expect(tok('echo a\\ b').value.length).toBe(2);
    expect(tok('echo a\\ b').value[1].value).toBe('a b');
  });

  it('reports unterminated quotes with a column, never throws', () => {
    expect(tok("echo 'x").ok).toBe(false);
    expect(tok('echo "x').ok).toBe(false);
  });

  it('Property 17: tokenizer is total (never throws) on arbitrary input', () => {
    fc.assert(
      fc.property(fc.string(), s => {
        expect(() => tokenize(s.replace(/\n/g, ' '), {})).not.toThrow();
      }),
    );
  });

  it('Property 16: quote round trip', () => {
    fc.assert(
      fc.property(fc.string(), s => {
        const r = tokenize(quote(s), {}) as any;
        expect(r.ok).toBe(true);
        expect(r.value).toHaveLength(1);
        expect(r.value[0].value).toBe(s);
      }),
    );
  });
});

describe('parser', () => {
  const parseLine = (line: string) => {
    const t = tok(line);
    return parse(t.value) as any;
  };

  it('empty input yields no items', () => {
    expect(parseLine('').value).toEqual({ items: [] });
  });

  it('builds pipelines and and-or lists', () => {
    const r = parseLine('a | b && c || d ; e');
    expect(r.ok).toBe(true);
    expect(r.value.items).toHaveLength(2);
    expect(r.value.items[0].first.commands).toHaveLength(2);
    expect(r.value.items[0].rest.map((x: any) => x.op)).toEqual(['&&', '||']);
  });

  it('captures redirects on a command', () => {
    const r = parseLine('echo hi > out.txt');
    expect(r.value.items[0].first.commands[0].redirects).toEqual([{ op: '>', target: 'out.txt' }]);
  });

  it('reports a leading pipe as a syntax error with a column', () => {
    const r = parseLine('| a');
    expect(r.ok).toBe(false);
    expect(r.error.col).toBe(0);
  });

  it('Property 18: parser is total and every command has >= 1 argv word', () => {
    fc.assert(
      fc.property(fc.string(), s => {
        const t = tokenize(s.replace(/\n/g, ' '), {}) as any;
        if (!t.ok) return;
        const r = parse(t.value) as any;
        expect(() => r).not.toThrow();
        if (r.ok)
          for (const item of r.value.items)
            for (const pl of [item.first, ...item.rest.map((x: any) => x.pipeline)])
              for (const cmd of pl.commands) expect(cmd.argv.length).toBeGreaterThanOrEqual(1);
      }),
    );
  });
});

/** A registry with a few test commands and a no-op fs, to drive the executor directly. */
function execDeps() {
  const registry = createRegistry();
  registry.register({
    name: 'echo',
    summary: '',
    usage: '',
    run: (ctx: any) => {
      ctx.out(ctx.argv.slice(1).join(' ') + '\n');
      return 0;
    },
  });
  registry.register({
    name: 'fail',
    summary: '',
    usage: '',
    run: () => 1,
  });
  registry.register({
    name: 'upper',
    summary: '',
    usage: '',
    run: (ctx: any) => {
      ctx.out(ctx.stdin.toUpperCase());
      return 0;
    },
  });
  const fs = { writeFile: () => ({ ok: true, value: undefined }) };
  const session: any = {
    user: 'op',
    hostname: 'sera-ws01',
    cwd: '/home/op',
    home: '/home/op',
    env: { '?': '0' },
    history: [],
  };
  return { deps: { commands: registry, fs, host: null }, session };
}

const run = async (line: string) => {
  const { deps, session } = execDeps();
  const t = tok(line);
  const tree = parse(t.value) as any;
  return execute(tree.value, session, deps as any);
};

describe('executor', () => {
  it('Property 20: a pipeline feeds stdout to the next stdin', async () => {
    const r = await run('echo hello | upper');
    expect(r.stdout).toBe('HELLO\n');
  });

  it('Property 19: && short-circuits on failure, || on success', async () => {
    expect((await run('fail && echo nope')).stdout).toBe('');
    expect((await run('fail || echo yes')).stdout).toBe('yes\n');
  });

  it('exit code of a missing command is 127', async () => {
    const r = await run('nosuchcmd');
    expect(r.exitCode).toBe(127);
    expect(r.stderr).toContain('command not found');
  });

  it('$? carries the last status', async () => {
    const r = await run('fail');
    expect(r.session.env['?']).toBe('1');
  });
});
