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

/** Column formatting for `ls -l`. */
function longLine(node) {
  const type = node.kind === 'dir' ? 'd' : '-';
  const perm = node.readOnly ? 'r--r--r--' : 'rw-rw-rw-';
  const size = String(node.size).padStart(8);
  const date = node.mtime
    ? new Date(node.mtime).toISOString().slice(0, 16).replace('T', ' ')
    : '                ';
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
    summary: 'create empty files or update timestamps',
    usage: 'touch file...',
    run(ctx) {
      const operands = ctx.argv.slice(1);
      if (!operands.length) {
        ctx.err('touch: missing file operand\n');
        return 2;
      }
      let code = 0;
      for (const t of operands) {
        const path = abs(ctx, t);
        const s = ctx.fs.stat(path);
        if (s.ok) {
          // Touch an existing file: rewrite its content to refresh the modified time.
          if (s.value.kind === 'dir') continue;
          const read = ctx.fs.readFile(path);
          const content = read.ok ? read.value : '';
          const w = ctx.fs.writeFile(path, content);
          if (!w.ok) {
            ctx.err(formatFsError('touch', w.error) + '\n');
            code = 1;
          }
        } else {
          const w = ctx.fs.writeFile(path, '');
          if (!w.ok) {
            ctx.err(formatFsError('touch', w.error) + '\n');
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
    summary: 'search text for a fixed string',
    usage: 'grep [-i] [-v] pattern [file...]',
    run(ctx) {
      const { flags, operands, error } = splitArgs(ctx.argv, 'iv');
      if (error) {
        ctx.err(`grep: ${error}\n`);
        return 2;
      }
      if (!operands.length) {
        ctx.err('grep: usage: grep [-i] [-v] pattern [file...]\n');
        return 2;
      }
      const pattern = operands[0];
      const needle = flags.has('i') ? pattern.toLowerCase() : pattern;
      const files = operands.slice(1);
      const prefix = files.length > 1;
      let matched = false;
      let code = 0;
      const scan = (text, label) => {
        for (const line of text.split('\n')) {
          const hay = flags.has('i') ? line.toLowerCase() : line;
          const hit = hay.includes(needle);
          if (hit !== flags.has('v')) {
            matched = true;
            ctx.out((prefix ? `${label}:` : '') + line + '\n');
          }
        }
      };
      if (files.length === 0) {
        scan(ctx.stdin.replace(/\n$/, ''), '(stdin)');
      } else {
        for (const f of files) {
          const r = ctx.fs.readFile(abs(ctx, f));
          if (!r.ok) {
            ctx.err(formatFsError('grep', r.error) + '\n');
            code = 2;
            continue;
          }
          scan(r.value.replace(/\n$/, ''), f);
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
      ctx.out(new Date().toString() + '\n');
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
