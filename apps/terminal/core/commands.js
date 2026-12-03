/**
 * The M2 core built-ins. Each `run(ctx)` returns an exit code (0 ok, 1 error, 2 usage). They act on files
 * through `ctx.fs` (PosixFs) and read the session through `ctx.session`; they change the session only via
 * `ctx.setCwd` / `ctx.setEnv`. Volume commands for the walkthrough (find, grep -r, touch -r, rm -rf, ...) and
 * the system commands (sudo, mysql, ...) are added later on top of this same registry.
 */

import { BRAND, UNAME_ALL } from './brand.js';
import { basename, resolvePath, resolveUserPath, toVolume } from './posix-path.js';
import { formatFsError } from './result.js';
import { FILE_COMMANDS } from './commands-files.js';

/** Split argv into flags (short, combinable) and positional operands, stopping flag parsing after `--`. */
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

const abs = (ctx, p) => resolveUserPath(ctx.session.cwd, p, ctx.session.home);

/** The wall clock of the story: +0700 (game-plot.md "Timeline anchor"). */
export const WALL_OFFSET_MS = 7 * 60 * 60 * 1000;
/** `2003-11-21 02:29` in story time. */
export const wallMinute = ms => new Date(ms + WALL_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');

/** Column formatting for `ls -l`. */
function longLine(node) {
  const type = node.kind === 'dir' ? 'd' : '-';
  const perm = node.readOnly ? 'r--r--r--' : 'rw-rw-rw-';
  const size = String(node.size).padStart(8);
  const date = node.mtime ? wallMinute(node.mtime) : '                ';
  const name = node.name + (node.kind === 'dir' ? '/' : '');
  return `${type}${perm} 1 ${BRAND.user} ${BRAND.user} ${size} ${date} ${name}`;
}

/** @type {import('./types.js').CommandDef[]} */
export const CORE_COMMANDS = [
  {
    name: 'help',
    summary: 'list available commands',
    usage: 'help [command]',
    run(ctx) {
      const reg = ctx.commands;
      if (reg && ctx.argv[1]) {
        const def = reg.get(ctx.argv[1]);
        if (!def) {
          ctx.err(`help: no help topics match '${ctx.argv[1]}'\n`);
          return 1;
        }
        ctx.out(`${def.name} - ${def.summary}\nusage: ${def.usage}\n`);
        return 0;
      }
      const defs = reg ? reg.list() : [];
      ctx.out('Available commands:\n');
      for (const d of defs) ctx.out(`  ${d.name.padEnd(10)} ${d.summary}\n`);
      return 0;
    },
  },
  {
    name: 'pwd',
    summary: 'print the working directory',
    usage: 'pwd',
    run(ctx) {
      ctx.out(ctx.session.cwd + '\n');
      return 0;
    },
  },
  {
    name: 'cd',
    summary: 'change the working directory',
    usage: 'cd [dir]',
    run(ctx) {
      const target = ctx.argv[1] ? abs(ctx, ctx.argv[1]) : ctx.session.home;
      const s = ctx.fs.stat(target);
      if (!s.ok) {
        ctx.err(formatFsError('cd', s.error) + '\n');
        return 1;
      }
      if (s.value.kind !== 'dir') {
        ctx.err(`cd: ${target}: Not a directory\n`);
        return 1;
      }
      ctx.setCwd(target);
      ctx.setEnv('PWD', target);
      return 0;
    },
  },
  {
    name: 'ls',
    summary: 'list directory contents',
    usage: 'ls [-a] [-l] [path...]',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'al');
      if (error) {
        ctx.err(`ls: ${error}\n`);
        return 2;
      }
      const targets = operands.length ? operands : ['.'];
      let code = 0;
      const many = targets.length > 1;
      targets.forEach((t, idx) => {
        const path = abs(ctx, t);
        const s = ctx.fs.stat(path);
        if (!s.ok) {
          ctx.err(formatFsError('ls', s.error) + '\n');
          code = 1;
          return;
        }
        if (s.value.kind === 'file') {
          ctx.out(flags.has('l') ? longLine(s.value) + '\n' : s.value.name + '\n');
          return;
        }
        const dir = ctx.fs.readdir(path);
        if (!dir.ok) {
          ctx.err(formatFsError('ls', dir.error) + '\n');
          code = 1;
          return;
        }
        if (many) ctx.out(`${t}:\n`);
        const entries = dir.value.filter(n => flags.has('a') || !n.hidden);
        for (const n of entries)
          ctx.out(flags.has('l') ? longLine(n) + '\n' : n.name + (n.kind === 'dir' ? '/' : '') + '\n');
        if (many && idx < targets.length - 1) ctx.out('\n');
      });
      return code;
    },
  },
  {
    name: 'cat',
    summary: 'print file contents',
    usage: 'cat [file...]',
    run(ctx) {
      const operands = ctx.argv.slice(1);
      if (operands.length === 0) {
        ctx.out(ctx.stdin);
        return 0;
      }
      let code = 0;
      for (const t of operands) {
        const r = ctx.fs.readFile(abs(ctx, t));
        if (!r.ok) {
          ctx.err(formatFsError('cat', r.error) + '\n');
          code = 1;
          continue;
        }
        ctx.out(r.value);
        if (r.value && !r.value.endsWith('\n')) ctx.out('\n');
      }
      return code;
    },
  },
  {
    name: 'echo',
    summary: 'print arguments',
    usage: 'echo [-n] [text...]',
    run(ctx) {
      let args = ctx.argv.slice(1);
      let newline = true;
      if (args[0] === '-n') {
        newline = false;
        args = args.slice(1);
      }
      ctx.out(args.join(' ') + (newline ? '\n' : ''));
      return 0;
    },
  },
  {
    name: 'mkdir',
    summary: 'create directories',
    usage: 'mkdir [-p] dir...',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'p');
      if (error) {
        ctx.err(`mkdir: ${error}\n`);
        return 2;
      }
      if (!operands.length) {
        ctx.err('mkdir: missing operand\n');
        return 2;
      }
      let code = 0;
      for (const t of operands) {
        const r = ctx.fs.mkdir(abs(ctx, t), { parents: flags.has('p') });
        if (!r.ok) {
          ctx.err(formatFsError('mkdir', r.error) + '\n');
          code = 1;
        }
      }
      return code;
    },
  },
  {
    name: 'touch',
    summary: 'create empty files or set their modified time',
    usage: 'touch [-r reference] [-d "YYYY-MM-DD HH:MM"] file...',
    run(ctx) {
      // Options: -r REF (copy REF's modified time), -d "DATE" (a story-time wall clock, +0700).
      const args = ctx.argv.slice(1);
      const operands = [];
      let reference = null;
      let wall = null;
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-r') reference = args[++i] ?? '';
        else if (a === '-d') wall = args[++i] ?? '';
        else if (a.length > 1 && a[0] === '-') {
          ctx.err(`touch: invalid option -- '${a.slice(1)}'\n`);
          return 2;
        } else operands.push(a);
      }
      if (!operands.length) {
        ctx.err('touch: missing file operand\n');
        return 2;
      }
      let stamp = null;
      if (reference !== null) {
        const ref = ctx.fs.stat(abs(ctx, reference));
        if (!ref.ok) {
          ctx.err(`touch: failed to get attributes of '${reference}': No such file or directory\n`);
          return 1;
        }
        stamp = ref.value.mtime;
      } else if (wall !== null) {
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(wall.trim());
        if (!m) {
          ctx.err(`touch: invalid date format '${wall}'\n`);
          return 1;
        }
        const [, y, mo, d, hh = '0', mm = '0', ss = '0'] = m;
        stamp = Date.UTC(+y, +mo - 1, +d, +hh, +mm, +ss) - WALL_OFFSET_MS;
      }
      let code = 0;
      for (const t of operands) {
        const path = abs(ctx, t);
        const s = ctx.fs.stat(path);
        if (s.ok && s.value.kind === 'dir') {
          if (stamp !== null) ctx.fs.setTimes?.(path, stamp);
          continue;
        }
        // A new file is created empty; an existing one keeps its content.
        const read = s.ok ? ctx.fs.readFile(path) : null;
        const w = ctx.fs.writeFile(path, read && read.ok ? read.value : '');
        if (!w.ok) {
          ctx.err(formatFsError('touch', w.error) + '\n');
          code = 1;
          continue;
        }
        // Without a time to copy the file keeps the time of the write; with one it takes that time (timestomping).
        if (stamp !== null) {
          const set = ctx.fs.setTimes ? ctx.fs.setTimes(path, stamp) : { ok: false, error: { code: 'EINVAL', path, op: 'chmod' } };
          if (!set.ok) {
            ctx.err(formatFsError('touch', set.error) + '\n');
            code = 1;
          }
        }
      }
      return code;
    },
  },
  {
    name: 'rm',
    summary: 'remove files or directories',
    usage: 'rm [-r] [-f] file...',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'rf');
      if (error) {
        ctx.err(`rm: ${error}\n`);
        return 2;
      }
      if (!operands.length) {
        if (flags.has('f')) return 0;
        ctx.err('rm: missing operand\n');
        return 2;
      }
      let code = 0;
      for (const t of operands) {
        const path = abs(ctx, t);
        const r = ctx.fs.remove(path, { recursive: flags.has('r') });
        if (!r.ok) {
          if (flags.has('f') && r.error.code === 'ENOENT') continue;
          ctx.err(formatFsError('rm', r.error) + '\n');
          code = 1;
        }
      }
      return code;
    },
  },
  {
    name: 'mv',
    summary: 'move or rename a file',
    usage: 'mv source dest',
    run(ctx) {
      const operands = ctx.argv.slice(1);
      if (operands.length !== 2) {
        ctx.err('mv: usage: mv source dest\n');
        return 2;
      }
      const from = abs(ctx, operands[0]);
      let to = abs(ctx, operands[1]);
      // If the destination is an existing directory, move into it (keep the source's basename).
      const destStat = ctx.fs.stat(to);
      if (destStat.ok && destStat.value.kind === 'dir') to = resolvePath(to, basename(from), ctx.session.home);
      const r = ctx.fs.move(from, to);
      if (!r.ok) {
        ctx.err(formatFsError('mv', r.error) + '\n');
        return 1;
      }
      return 0;
    },
  },
  {
    name: 'grep',
    summary: 'search text for a pattern',
    usage: 'grep [-i] [-v] [-n] [-r] [-l] [-c] [-E] pattern [file...]',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'ivnrRlcEF');
      if (error) {
        ctx.err(`grep: ${error}\n`);
        return 2;
      }
      if (!operands.length) {
        ctx.err('grep: usage: grep [-i] [-v] [-n] [-r] [-l] [-c] [-E] pattern [file...]\n');
        return 2;
      }
      const recursive = flags.has('r') || flags.has('R');
      const pattern = operands[0];
      // -E is an extended expression; without it the pattern is a plain string (as before). Never throws on a bad one.
      let test;
      if (flags.has('E')) {
        let re;
        try {
          re = new RegExp(pattern, flags.has('i') ? 'i' : '');
        } catch {
          ctx.err(`grep: Invalid regular expression: ${pattern}\n`);
          return 2;
        }
        test = line => re.test(line);
      } else {
        const needle = flags.has('i') ? pattern.toLowerCase() : pattern;
        test = line => (flags.has('i') ? line.toLowerCase() : line).includes(needle);
      }
      const inputs = operands.slice(1);
      let matched = false;
      let code = 0;
      const withName = recursive || inputs.length > 1;
      /** Scan one text; print per the flags. `label` is the file name shown. */
      const scan = (text, label) => {
        const lines = text.replace(/\n$/, '').split('\n');
        let count = 0;
        lines.forEach((line, i) => {
          if (test(line) === flags.has('v')) return;
          count += 1;
          matched = true;
          if (flags.has('l') || flags.has('c')) return;
          ctx.out((withName ? `${label}:` : '') + (flags.has('n') ? `${i + 1}:` : '') + line + '\n');
        });
        if (flags.has('l') && count > 0) ctx.out(label + '\n');
        if (flags.has('c')) ctx.out((withName ? `${label}:` : '') + count + '\n');
      };
      const scanFile = (path, label) => {
        const r = ctx.fs.readFile(path);
        if (!r.ok) {
          // A binary file is skipped quietly, as grep reports "binary file matches" without its bytes.
          if (r.error.code === 'EBINARY') return;
          ctx.err(formatFsError('grep', r.error) + '\n');
          code = 2;
          return;
        }
        scan(r.value, label);
      };
      const walkTree = (dir, label) => {
        const list = ctx.fs.readdir(dir);
        if (!list.ok) return;
        for (const child of list.value) {
          const childPath = resolvePath(dir, child.name, '/');
          const childLabel = `${label.replace(/\/$/, '')}/${child.name}`;
          if (child.kind === 'dir') walkTree(childPath, childLabel);
          else scanFile(childPath, childLabel);
        }
      };
      if (inputs.length === 0) {
        if (recursive) walkTree(ctx.session.cwd, '.');
        else scan(ctx.stdin, '(standard input)');
      } else {
        for (const f of inputs) {
          const path = abs(ctx, f);
          const s = ctx.fs.stat(path);
          if (s.ok && s.value.kind === 'dir') {
            if (recursive) walkTree(path, f);
            else {
              ctx.err(`grep: ${f}: Is a directory\n`);
              code = 2;
            }
          } else scanFile(path, f);
        }
      }
      return code === 2 ? 2 : matched ? 0 : 1;
    },
  },
  {
    name: 'head',
    summary: 'print the first lines',
    usage: 'head [-n count] [file]',
    run(ctx) {
      let args = ctx.argv.slice(1);
      let count = 10;
      if (args[0] === '-n') {
        count = parseInt(args[1], 10);
        if (!Number.isFinite(count) || count < 0) {
          ctx.err('head: invalid number of lines\n');
          return 2;
        }
        args = args.slice(2);
      } else if (args[0]?.startsWith('-n')) {
        count = parseInt(args[0].slice(2), 10);
        args = args.slice(1);
      }
      let text;
      if (args.length) {
        const r = ctx.fs.readFile(abs(ctx, args[0]));
        if (!r.ok) {
          ctx.err(formatFsError('head', r.error) + '\n');
          return 1;
        }
        text = r.value;
      } else text = ctx.stdin;
      const lines = text.split('\n');
      const trailingNewline = lines.length && lines[lines.length - 1] === '';
      const body = (trailingNewline ? lines.slice(0, -1) : lines).slice(0, count);
      ctx.out(body.join('\n') + (body.length ? '\n' : ''));
      return 0;
    },
  },
  {
    name: 'clear',
    summary: 'clear the terminal screen',
    usage: 'clear',
    run(ctx) {
      ctx.clear();
      return 0;
    },
  },
  {
    name: 'history',
    summary: 'show the command history',
    usage: 'history',
    run(ctx) {
      ctx.session.history.forEach((line, i) => ctx.out(`${String(i + 1).padStart(5)}  ${line}\n`));
      return 0;
    },
  },
  {
    name: 'whoami',
    summary: 'print the current user',
    usage: 'whoami',
    run(ctx) {
      ctx.out(ctx.session.user + '\n');
      return 0;
    },
  },
  {
    name: 'hostname',
    summary: 'print the host name',
    usage: 'hostname',
    run(ctx) {
      ctx.out(ctx.session.hostname + '\n');
      return 0;
    },
  },
  {
    name: 'uname',
    summary: 'print system information',
    usage: 'uname [-a]',
    run(ctx) {
      ctx.out((ctx.argv.includes('-a') ? UNAME_ALL : BRAND.os) + '\n');
      return 0;
    },
  },
  {
    name: 'date',
    summary: 'print the current date and time',
    usage: 'date',
    run(ctx) {
      const now = ctx.now ? ctx.now() : Date.now();
      ctx.out(`${wallMinute(now)} +0700\n`);
      return 0;
    },
  },
  {
    name: 'chmod',
    summary: 'change the read-only flag',
    usage: 'chmod +w|-w file',
    run(ctx) {
      const mode = ctx.argv[1];
      const target = ctx.argv[2];
      if ((mode !== '+w' && mode !== '-w') || !target) {
        ctx.err('chmod: usage: chmod +w|-w file\n');
        return 2;
      }
      const r = ctx.fs.setReadOnly(abs(ctx, target), mode === '-w');
      if (!r.ok) {
        if (r.error.code === 'EINVAL' && r.error.detail === 'not supported') {
          ctx.err('chmod: not supported\n');
          return 1;
        }
        ctx.err(formatFsError('chmod', r.error) + '\n');
        return 1;
      }
      return 0;
    },
  },
  {
    name: 'open',
    summary: 'open a file or app on the desktop',
    usage: 'open file|app',
    async run(ctx) {
      const arg = ctx.argv[1];
      if (!arg) {
        ctx.err('open: missing operand\n');
        return 2;
      }
      if (!ctx.host) {
        ctx.err('open: desktop not available\n');
        return 1;
      }
      // A path (absolute, relative, or ~) that exists opens through the desktop; otherwise treat it as an app id.
      const looksLikePath = /[/.]/.test(arg) || arg.startsWith('~');
      if (looksLikePath) {
        const path = abs(ctx, arg);
        const s = ctx.fs.stat(path);
        if (s.ok) {
          const v = toVolume(path);
          if (v.ok && ctx.host.openPath) {
            await ctx.host.openPath(v.value);
            return 0;
          }
        }
        ctx.err(`open: ${path}: No such file or directory\n`);
        return 1;
      }
      if (ctx.host.open) {
        const win = await ctx.host.open(arg);
        if (win) return 0;
      }
      ctx.err(`open: ${arg}: no such application\n`);
      return 1;
    },
  },
  {
    name: 'exit',
    summary: 'close the terminal',
    usage: 'exit',
    run(ctx) {
      ctx.requestExit();
      return 0;
    },
  },
];

/** Register every core built-in into a registry. Returns an unregister-all function. */
export function registerCoreCommands(registry) {
  const offs = [...CORE_COMMANDS, ...FILE_COMMANDS].map(def => registry.register(def));
  return () => offs.forEach(off => off());
}
