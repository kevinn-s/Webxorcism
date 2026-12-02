/** `md5sum`, `sha1sum` and `unzip`: reading backups. A hash that matches the backup log is the recorded finding. */
import { md5, sha1 } from '../../../../apps/forensics/core/hash.js';
import { dirname, resolvePath } from '../../../../apps/terminal/core/posix-path.js';
import { parseArchive } from '../archive';
import { DISCOVERY } from '../discoveries';
import { PHASE_NAMES } from '../story';
import { isLockedPath } from './files';
import { fsMessage, lower, posixOf, rejectFlag, same, volumeOf, winOf, type CommandCtx, type CommandDef, type CommandEnv } from './types';

const bytesOf = (text: string) => new TextEncoder().encode(text);

/** Hex digests on the log lines that mention `fileName` (32 digits for MD5, 40 for SHA-1). */
export function logHashesFor(log: string, fileName: string): string[] {
  const out: string[] = [];
  for (const line of log.split(/\r?\n/)) {
    if (!lower(line).includes(lower(fileName))) continue;
    for (const m of line.matchAll(/\b(?:[0-9a-f]{40}|[0-9a-f]{32})\b/gi)) out.push(m[0].toLowerCase());
  }
  return out;
}

function hashCommand(env: CommandEnv, name: 'md5sum' | 'sha1sum', digest: (b: Uint8Array) => string): CommandDef {
  return {
    name,
    summary: name === 'md5sum' ? 'print the MD5 of a file' : 'print the SHA-1 of a file',
    usage: `${name} file...`,
    run(ctx) {
      const operands = ctx.argv.slice(1);
      if (!operands.length) {
        ctx.err(`${name}: missing operand\n`);
        return 1;
      }
      let code = 0;
      for (const operand of operands) {
        if (operand.startsWith('-') && operand.length > 1) return rejectFlag(ctx, name, operand);
        const posix = posixOf(ctx, operand);
        const file = ctx.fs.readFile(posix);
        if (!file.ok) {
          ctx.err(fsMessage(name, file.error) + '\n');
          code = 1;
          continue;
        }
        const hash = digest(bytesOf(file.value));
        ctx.out(`${hash}  ${operand}\n`);
        // The backup archive is checked against the log kept beside it.
        if (same(posix.split('/').pop()!, PHASE_NAMES.backupArchive)) {
          const log = ctx.fs.readFile(`${dirname(posix)}/${PHASE_NAMES.backupLog}`);
          if (log.ok && logHashesFor(log.value, PHASE_NAMES.backupArchive).includes(hash)) env.discover(DISCOVERY.backupHashVerified, `terminal:${name}`);
        }
      }
      return code;
    },
  };
}

export const md5sum = (env: CommandEnv) => hashCommand(env, 'md5sum', md5);
export const sha1sum = (env: CommandEnv) => hashCommand(env, 'sha1sum', sha1);

export function unzip(env: CommandEnv): CommandDef {
  return {
    name: 'unzip',
    summary: 'extract an archive',
    usage: 'unzip archive [-d dir] [-o] [-l]',
    run(ctx: CommandCtx) {
      let archive: string | undefined;
      let dest: string | undefined;
      let overwrite = false;
      let list = false;
      const args = ctx.argv.slice(1);
      for (let i = 0; i < args.length; i++) {
        const a = args[i]!;
        if (a === '-d') dest = args[++i];
        else if (a === '-o') overwrite = true;
        else if (a === '-l') list = true;
        else if (a.length > 1 && a.startsWith('-')) return rejectFlag(ctx, 'unzip', a);
        else if (archive === undefined) archive = a;
        else {
          ctx.err('unzip: only one archive can be extracted at a time.\n');
          return 1;
        }
      }
      if (!archive || (args.includes('-d') && !dest)) {
        ctx.err('Usage: unzip archive [-d dir] [-o] [-l]\n');
        return 1;
      }
      const file = ctx.fs.readFile(posixOf(ctx, archive));
      if (!file.ok) {
        ctx.err(`unzip: cannot find or open ${archive}\n`);
        return 9;
      }
      const parsed = parseArchive(file.value);
      if (!parsed.ok) {
        ctx.err(`unzip: ${parsed.reason}\n`);
        return 9;
      }
      if (list) {
        ctx.out(`Archive:  ${archive}\n  Length      Name\n---------  ----\n${parsed.entries.map((e) => `${String(e.content.length).padStart(9)}  ${e.path}`).join('\n')}\n---------  ----\n${String(parsed.entries.reduce((n, e) => n + e.content.length, 0)).padStart(9)}  ${parsed.entries.length} files\n`);
        return 0;
      }
      const root = dest ? posixOf(ctx, dest) : ctx.session.cwd;
      const rootVol = volumeOf(root);
      if (rootVol && isLockedPath(env, rootVol)) {
        ctx.err(`checkdir:  cannot create extraction directory: ${dest ?? winOf(root)}\n           Access is denied.\n`);
        return 3;
      }
      const made = ctx.fs.mkdir(root, { parents: true });
      if (!made.ok && made.error.code !== 'EEXIST') {
        ctx.err(fsMessage('unzip', made.error) + '\n');
        return 3;
      }
      ctx.out(`Archive:  ${archive}\n`);
      let skipped = 0;
      for (const entry of parsed.entries) {
        const target = resolvePath(root, entry.path, '/');
        if (ctx.fs.exists(target) && !overwrite) {
          ctx.out(`  skipped:  ${entry.path} (exists; use -o to overwrite)\n`);
          skipped += 1;
          continue;
        }
        const parent = dirname(target);
        if (!ctx.fs.exists(parent)) ctx.fs.mkdir(parent, { parents: true });
        const wrote = ctx.fs.writeFile(target, entry.content);
        if (!wrote.ok) {
          ctx.err(fsMessage('unzip', wrote.error) + '\n');
          return 1;
        }
        ctx.out(`  inflating: ${entry.path}\n`);
      }
      return skipped ? 1 : 0;
    },
  };
}
