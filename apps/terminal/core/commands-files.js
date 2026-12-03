/**
 * Core file built-ins added for the Stage 2 walkthrough: cp, tail, wc and a read-only find. They follow the
 * same contract as `commands.js` (each `run(ctx)` returns an exit code) and act only through `ctx.fs`.
 */

import { basename, resolvePath, resolveUserPath } from './posix-path.js';
import { formatFsError } from './result.js';

const abs = (ctx, p) => resolveUserPath(ctx.session.cwd, p, ctx.session.home);

/** Split argv into combinable short flags and operands. Returns `{ error }` on an unknown flag. */
function splitArgs(argv, flagChars) {
  const flags = new Set();
  const operands = [];
  let noMore = false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (!noMore && a === '--') {
      noMore = true;
      continue;
    }
    if (!noMore && a.length > 1 && a[0] === '-' && a[1] !== '-') {
      for (const c of a.slice(1)) {
        if (flagChars.includes(c)) flags.add(c);
        else return { error: `invalid option -- '${c}'` };
      }
    } else operands.push(a);
  }
  return { flags, operands };
}

/** Parse the `-n COUNT` / `-nCOUNT` option shared by head and tail. Returns `{ count, rest }` or `{ error }`. */
function lineCount(args, name) {
  if (args[0] === '-n') {
    const count = parseInt(args[1], 10);
    if (!Number.isFinite(count) || count < 0) return { error: `${name}: invalid number of lines` };
    return { count, rest: args.slice(2) };
  }
  if (args[0]?.startsWith('-n')) {
    const count = parseInt(args[0].slice(2), 10);
    if (!Number.isFinite(count) || count < 0) return { error: `${name}: invalid number of lines` };
    return { count, rest: args.slice(1) };
  }
  return { count: 10, rest: args };
}

/** Source text of a command: the named file or standard input. */
function readSource(ctx, name, file) {
  if (!file) return { ok: true, text: ctx.stdin };
  const r = ctx.fs.readFile(abs(ctx, file));
  if (!r.ok) {
    ctx.err(formatFsError(name, r.error) + '\n');
    return { ok: false };
  }
  return { ok: true, text: r.value };
}

/** Shell-style glob (`*` and `?`) as an anchored RegExp. */
function globToRegExp(pattern, ignoreCase) {
  const body = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${body}$`, ignoreCase ? 'i' : '');
}

/** Walk `root` depth-first (directories before their children), yielding NodeInfo with the find-style path. */
function* walk(ctx, rootAbs, rootShown) {
  const s = ctx.fs.stat(rootAbs);
  if (!s.ok) {
    yield { error: s.error };
    return;
  }
  yield { node: s.value, shown: rootShown };
  if (s.value.kind !== 'dir') return;
  const list = ctx.fs.readdir(rootAbs);
  if (!list.ok) return;
  for (const child of list.value) {
    const childAbs = resolvePath(rootAbs, child.name, '/');
    const shown = rootShown === '/' ? '/' + child.name : `${rootShown.replace(/[\\/]$/, '')}/${child.name}`;
    yield* walk(ctx, childAbs, shown);
  }
}

const DAY_MS = 86400000;

/** `-mtime N` test: `+N` older than N days, `-N` newer than N days, `N` exactly N days. */
function mtimeTest(spec, now) {
  const m = /^([+-]?)(\d+)$/.exec(spec);
  if (!m) return null;
  const n = parseInt(m[2], 10);
  return node => {
    // A file dated after the clock (a skewed or forged date, such as a 2021 file on a 2003 machine) matches no -mtime test.
    if (node.mtime > now) return false;
    const age = Math.floor((now - node.mtime) / DAY_MS);
    if (m[1] === '+') return age > n;
    if (m[1] === '-') return age < n;
    return age === n;
  };
}

/** @type {import('./types.js').CommandDef[]} */
export const FILE_COMMANDS = [
  {
    name: 'sudo',
    summary: 'run a command as root',
    usage: 'sudo command [args...]',
    async run(ctx) {
      const [, name, ...rest] = ctx.argv;
      if (!name) {
        ctx.err('usage: sudo command [args...]\n');
        return 1;
      }
      const def = ctx.commands?.get(name);
      if (!def) {
        ctx.err(`sudo: ${name}: command not found\n`);
        return 1;
      }
      // The command sees `elevated`, which the commands that need root (systemctl, pkill) check.
      return def.run({ ...ctx, argv: [name, ...rest], elevated: true });
    },
  },
  {
    name: 'cp',
    summary: 'copy a file',
    usage: 'cp source dest',
    run(ctx) {
      const operands = ctx.argv.slice(1);
      if (operands.length !== 2) {
        ctx.err('cp: usage: cp source dest\n');
        return 2;
      }
      const from = abs(ctx, operands[0]);
      let to = abs(ctx, operands[1]);
      const src = ctx.fs.stat(from);
      if (!src.ok) {
        ctx.err(formatFsError('cp', src.error) + '\n');
        return 1;
      }
      if (src.value.kind === 'dir') {
        ctx.err(`cp: -r not specified; omitting directory '${operands[0]}'\n`);
        return 1;
      }
      const destStat = ctx.fs.stat(to);
      if (destStat.ok && destStat.value.kind === 'dir') to = resolvePath(to, basename(from), ctx.session.home);
      const read = ctx.fs.readFile(from);
      if (!read.ok) {
        ctx.err(formatFsError('cp', read.error) + '\n');
        return 1;
      }
      const wrote = ctx.fs.writeFile(to, read.value);
      if (!wrote.ok) {
        ctx.err(formatFsError('cp', wrote.error) + '\n');
        return 1;
      }
      return 0;
    },
  },
  {
    name: 'tail',
    summary: 'print the last lines',
    usage: 'tail [-n count] [file]',
    run(ctx) {
      const parsed = lineCount(ctx.argv.slice(1), 'tail');
      if (parsed.error) {
        ctx.err(parsed.error + '\n');
        return 2;
      }
      const src = readSource(ctx, 'tail', parsed.rest[0]);
      if (!src.ok) return 1;
      const lines = src.text.split('\n');
      const body = lines.length && lines[lines.length - 1] === '' ? lines.slice(0, -1) : lines;
      const out = parsed.count === 0 ? [] : body.slice(-parsed.count);
      ctx.out(out.join('\n') + (out.length ? '\n' : ''));
      return 0;
    },
  },
  {
    name: 'wc',
    summary: 'count lines, words and bytes',
    usage: 'wc [-l] [-w] [-c] [file...]',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'lwc');
      if (error) {
        ctx.err(`wc: ${error}\n`);
        return 2;
      }
      const all = flags.size === 0;
      const sources = operands.length ? operands : [null];
      let code = 0;
      const totals = [0, 0, 0];
      for (const file of sources) {
        const src = readSource(ctx, 'wc', file);
        if (!src.ok) {
          code = 1;
          continue;
        }
        const lines = (src.text.match(/\n/g) ?? []).length;
        const words = src.text.split(/\s+/).filter(Boolean).length;
        const bytes = new TextEncoder().encode(src.text).length;
        totals[0] += lines;
        totals[1] += words;
        totals[2] += bytes;
        const cols = [];
        if (all || flags.has('l')) cols.push(lines);
        if (all || flags.has('w')) cols.push(words);
        if (all || flags.has('c')) cols.push(bytes);
        ctx.out(cols.join(' ') + (file ? ` ${file}` : '') + '\n');
      }
      return code;
    },
  },
  {
    name: 'find',
    summary: 'search for files (read-only)',
    usage: 'find [path...] [-name pattern] [-iname pattern] [-type f|d] [-mtime [+-]days]',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const roots = [];
      while (args.length && !args[0].startsWith('-')) roots.push(args.shift());
      const tests = [];
      while (args.length) {
        const opt = args.shift();
        const val = args.shift();
        if (val === undefined) {
          ctx.err(`find: missing argument to '${opt}'\n`);
          return 1;
        }
        if (opt === '-name' || opt === '-iname') {
          const re = globToRegExp(val, opt === '-iname');
          tests.push(node => re.test(node.name));
        } else if (opt === '-type') {
          if (val !== 'f' && val !== 'd') {
            ctx.err(`find: Unknown argument to -type: ${val}\n`);
            return 1;
          }
          tests.push(node => node.kind === (val === 'f' ? 'file' : 'dir'));
        } else if (opt === '-mtime') {
          const t = mtimeTest(val, ctx.now ? ctx.now() : Date.now());
          if (!t) {
            ctx.err(`find: invalid argument '${val}' to '-mtime'\n`);
            return 1;
          }
          tests.push(t);
        } else {
          ctx.err(`find: unknown predicate '${opt}'\n`);
          return 1;
        }
      }
      let code = 0;
      for (const root of roots.length ? roots : ['.']) {
        for (const item of walk(ctx, abs(ctx, root), root)) {
          if (item.error) {
            ctx.err(formatFsError('find', item.error) + '\n');
            code = 1;
            continue;
          }
          if (tests.every(t => t(item.node))) ctx.out(item.shown + '\n');
        }
      }
      return code;
    },
  },
];
