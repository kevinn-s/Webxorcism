/**
 * File commands that touch what the story protects: `attrib`, `del`, `rmdir`, `takeown`, `icacls`, and guards
 * around the core `rm`, `mv` and `cp`.
 *
 * The intruder's binaries and the locked directories are sim facts. A removal that reaches one goes through
 * `simStep` (`binary/delete`), so the story rules apply (evidence first, protected attributes), and a refusal
 * is announced on the bus like any other. Everything else is the plain volume.
 */
import type { SimBinary } from '../../../core/sim/model';
import { DISCOVERY } from '../discoveries';
import { HOSTS_PATH, PHASE_NAMES, POISONED_HOSTS } from '../story';
import { stage1Text } from '../../stage1/text';
import { HELPER_IMAGE } from './sim-queries';
import {
  fsMessage,
  isFlagToken,
  isInside,
  lower,
  posixOf,
  rejectFlag,
  same,
  unknownFlag,
  volumeOf,
  winOf,
  type CommandCtx,
  type CommandDef,
  type CommandEnv,
  type CommandRegistry,
  type PosixFs,
} from './types';

// ---------------------------------------------------------------------------------------------------------
// Sim facts about paths

const nameOf = (volumePath: string) => volumePath.split('/').pop()!;

/** Dispatch `sample/keep` for every binary whose defanged copy now sits in the Triage folder. */
export function syncSamples(env: CommandEnv, fs: PosixFs): void {
  const dir = PHASE_NAMES.triageDir.replace(/^C:/i, '');
  for (const bin of env.sim().binaries) {
    if (bin.sampleKept) continue;
    const copy = fs.readFile(`${dir}/${nameOf(bin.path)}${PHASE_NAMES.sampleExtension}`);
    // An empty file proves nothing, so a copy counts only when it has content.
    if (copy.ok && copy.value.length > 0) env.step({ t: 'sample/keep', path: bin.path });
  }
}

const binaryAt = (env: CommandEnv, volumePath: string): SimBinary | undefined => env.sim().binaries.find((b) => b.present && same(b.path, volumePath));
const binariesUnder = (env: CommandEnv, volumePath: string): SimBinary[] => env.sim().binaries.filter((b) => b.present && isInside(b.path, volumePath));
const lockedDirsUnder = (env: CommandEnv, volumePath: string): string[] => env.sim().damage.lockedDirs.filter((d) => isInside(d, volumePath));
const lockedAround = (env: CommandEnv, volumePath: string): string | undefined => env.sim().damage.lockedDirs.find((d) => isInside(volumePath, d));

/** Whether a volume path is inside a directory the wiper locked. */
export const isLockedPath = (env: CommandEnv, volumePath: string): boolean => lockedAround(env, volumePath) !== undefined;

/**
 * Whether the player may remove `posix` (a file or a whole tree). On success the sim deletions are applied and
 * the caller removes the files from the volume. On refusal nothing changes and the message is returned.
 */
export type RemovalGuard = { ok: true } | { ok: false; message: string; held?: true };

/** Directories a running process holds: the web folder is held while the intruder's helper runs (plot step 20). */
const HELD_DIRS: readonly { dir: string; by: string }[] = [{ dir: PHASE_NAMES.webRoot, by: HELPER_IMAGE }];

/**
 * The held directory that removing `volumePath` would remove: the directory itself, or a folder above it. Files and
 * folders inside it stay removable (plot steps 10, 12 and 18 delete a plugin and two backdoors in the web root), and
 * the holder must be running.
 */
function heldDirFor(env: CommandEnv, volumePath: string): string | undefined {
  const running = env.sim().processes;
  return HELD_DIRS.find((h) => isInside(h.dir, volumePath) && running.some((p) => same(p.name, h.by)))?.dir;
}

export function removeGuarded(env: CommandEnv, fs: PosixFs, posix: string): RemovalGuard {
  syncSamples(env, fs);
  const vol = volumeOf(posix);
  if (!vol) return { ok: true };
  if (heldDirFor(env, vol)) {
    env.discover(DISCOVERY.folderHeld, 'terminal:remove');
    return { ok: false, message: stage1Text('held.windows'), held: true };
  }
  if (lockedAround(env, vol)) return { ok: false, message: 'Access is denied.' };
  const bins = binariesUnder(env, vol);
  for (const b of bins) {
    const action = { t: 'binary/delete', path: b.path } as const;
    if (!env.check(action).ok) {
      env.step(action); // refused: announces sim:denied so the narrator can speak, changes nothing
      return { ok: false, message: 'Access is denied.' };
    }
  }
  for (const b of bins) env.step({ t: 'binary/delete', path: b.path });
  return { ok: true };
}

/** Remove a file from the volume, clearing its read-only flag first when the caller is allowed to. */
function removeFile(fs: PosixFs, posix: string, force: boolean): string | null {
  const node = fs.stat(posix);
  if (node.ok && node.value.readOnly) {
    if (!force) return `${winOf(posix)}: Access is denied.`;
    fs.setReadOnly(posix, false);
  }
  const r = fs.remove(posix);
  return r.ok ? null : fsMessage('del', r.error);
}

// ---------------------------------------------------------------------------------------------------------
// attrib

export function attrib(env: CommandEnv): CommandDef {
  return {
    name: 'attrib',
    summary: 'show or change file attributes',
    usage: 'attrib [+r|-r] [+s|-s] [+h|-h] [+a|-a] file',
    run(ctx) {
      const changes: { flag: string; on: boolean }[] = [];
      const operands: string[] = [];
      for (const tok of ctx.argv.slice(1)) {
        if (/^[+-][a-z]$/i.test(tok)) {
          const flag = tok[1]!.toLowerCase();
          if (!'rshaRSHA'.includes(flag)) return rejectFlag(ctx, 'attrib', tok);
          changes.push({ flag, on: tok[0] === '+' });
        } else if (isFlagToken(tok)) return rejectFlag(ctx, 'attrib', tok);
        else operands.push(tok);
      }
      if (!operands.length) {
        ctx.err('attrib: a file name is required.\n');
        return 1;
      }
      let code = 0;
      for (const operand of operands) {
        const posix = posixOf(ctx, operand);
        const node = ctx.fs.stat(posix);
        if (!node.ok) {
          ctx.err(`File not found - ${winOf(posix)}\n`);
          code = 1;
          continue;
        }
        const vol = volumeOf(posix);
        const bin = vol ? binaryAt(env, vol) : undefined;
        if (changes.length) {
          const pick = (f: string) => {
            const c = [...changes].reverse().find((x) => x.flag === f);
            return c ? c.on : undefined;
          };
          if (bin) {
            const r = pick('r');
            const s = pick('s');
            const h = pick('h');
            const res = env.step({ t: 'binary/attrib', path: bin.path, ...(r !== undefined ? { readonly: r } : {}), ...(s !== undefined ? { system: s } : {}), ...(h !== undefined ? { hidden: h } : {}) });
            if (!res.ok) {
              ctx.err(`${res.reason}\n`);
              code = 1;
              continue;
            }
          }
          const ro = pick('r');
          if (ro !== undefined && node.value.kind === 'file') ctx.fs.setReadOnly(posix, ro);
          continue;
        }
        const live = bin ? env.sim().binaries.find((b) => b.id === bin.id)!.attrs : { readonly: node.value.readOnly, system: false, hidden: node.value.hidden };
        const letters = `${live.readonly ? 'R' : ' '}${live.system ? 'S' : ' '}${live.hidden ? 'H' : ' '}`;
        ctx.out(`${node.value.kind === 'file' ? 'A' : ' '}  ${letters}     ${winOf(posix)}\n`);
      }
      return code;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// del, rmdir

export function del(env: CommandEnv): CommandDef {
  return {
    name: 'del',
    summary: 'delete files',
    usage: 'del [/f] [/q] file...',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('del', args);
      if (bad) return rejectFlag(ctx, 'del', bad);
      const force = args.some((a) => lower(a) === '/f');
      const operands = args.filter((a) => !isFlagToken(a));
      if (!operands.length) {
        ctx.err('The syntax of the command is incorrect.\n');
        return 1;
      }
      let code = 0;
      for (const operand of operands) {
        const posix = posixOf(ctx, operand);
        const node = ctx.fs.stat(posix);
        if (!node.ok) {
          ctx.err(`Could not find ${winOf(posix)}\n`);
          code = 1;
          continue;
        }
        if (node.value.kind === 'dir') {
          ctx.err(`${winOf(posix)} is a directory. Use rmdir /s /q to remove a directory.\n`);
          code = 1;
          continue;
        }
        const guard = removeGuarded(env, ctx.fs, posix);
        if (!guard.ok) {
          ctx.err(`${winOf(posix)}: ${guard.message}\n`);
          code = 1;
          continue;
        }
        const failure = removeFile(ctx.fs, posix, force || binaryWasGuarded(env, posix));
        if (failure) {
          ctx.err(failure + '\n');
          code = 1;
        }
      }
      return code;
    },
  };
}

/** A sim binary that the sim has just deleted may carry a read-only flag on the volume copy; the sim already allowed it. */
function binaryWasGuarded(env: CommandEnv, posix: string): boolean {
  const vol = volumeOf(posix);
  return !!vol && env.sim().binaries.some((b) => !b.present && same(b.path, vol));
}

export function rmdir(env: CommandEnv): CommandDef {
  return {
    name: 'rmdir',
    summary: 'remove a directory',
    usage: 'rmdir [/s] [/q] dir',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('rmdir', args);
      if (bad) return rejectFlag(ctx, 'rmdir', bad);
      const tree = args.some((a) => lower(a) === '/s');
      const quiet = args.some((a) => lower(a) === '/q');
      const operands = args.filter((a) => !isFlagToken(a));
      if (operands.length !== 1) {
        ctx.err('The syntax of the command is incorrect.\n');
        return 1;
      }
      if (tree && !quiet) {
        ctx.err('rmdir: /s asks for confirmation. Add /q to remove the tree without a prompt.\n');
        return 1;
      }
      const posix = posixOf(ctx, operands[0]!);
      const node = ctx.fs.stat(posix);
      if (!node.ok) {
        ctx.err('The system cannot find the file specified.\n');
        return 1;
      }
      if (node.value.kind !== 'dir') {
        ctx.err('The directory name is invalid.\n');
        return 1;
      }
      if (posix === '/') {
        ctx.err('Access is denied.\n');
        return 1;
      }
      if (!tree && node.value.size > 0) {
        ctx.err('The directory is not empty.\n');
        return 1;
      }
      const guard = removeGuarded(env, ctx.fs, posix);
      if (!guard.ok) {
        ctx.err(`${winOf(posix)}: ${guard.message}\n`);
        return 1;
      }
      const r = ctx.fs.remove(posix, { recursive: tree });
      if (!r.ok) {
        ctx.err(fsMessage('rmdir', r.error) + '\n');
        return 1;
      }
      return 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// takeown, icacls

/** The locked directories a path argument covers: the path itself, or with `recursive` the locked ones below it. */
function lockedTargets(env: CommandEnv, volumePath: string, recursive: boolean): string[] {
  const exact = env.sim().damage.lockedDirs.filter((d) => same(d, volumePath));
  return recursive ? [...new Set([...exact, ...lockedDirsUnder(env, volumePath)])] : exact;
}

export function takeown(env: CommandEnv): CommandDef {
  return {
    name: 'takeown',
    summary: 'take ownership of a file or directory',
    usage: 'takeown /f path [/r] [/d y|n]',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('takeown', args);
      if (bad) return rejectFlag(ctx, 'takeown', bad);
      const at = args.findIndex((a) => lower(a) === '/f');
      const target = at >= 0 ? args[at + 1] : undefined;
      if (!target) {
        ctx.err('ERROR: Invalid syntax. /f is required.\n');
        return 1;
      }
      const posix = posixOf(ctx, target);
      if (!ctx.fs.exists(posix)) {
        ctx.err('ERROR: The system cannot find the file specified.\n');
        return 1;
      }
      const vol = volumeOf(posix)!;
      for (const dir of lockedTargets(env, vol, args.some((a) => lower(a) === '/r'))) {
        const res = env.step({ t: 'repair/take-ownership', path: dir });
        if (!res.ok) {
          ctx.err(`ERROR: ${res.reason}\n`);
          return 1;
        }
      }
      ctx.out(`SUCCESS: The file (or folder): "${winOf(posix)}" now owned by user "SERVER\\op".\n`);
      return 0;
    },
  };
}

export function icacls(env: CommandEnv): CommandDef {
  return {
    name: 'icacls',
    summary: 'show or reset access rights',
    usage: 'icacls path [/reset [/t]]',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('icacls', args);
      if (bad) return rejectFlag(ctx, 'icacls', bad);
      const operands = args.filter((a) => !isFlagToken(a));
      if (operands.length !== 1) {
        ctx.err('ERROR: Invalid syntax. One path is required.\n');
        return 1;
      }
      const posix = posixOf(ctx, operands[0]!);
      if (!ctx.fs.exists(posix)) {
        ctx.err(`${winOf(posix)}: The system cannot find the file specified.\nSuccessfully processed 0 files; Failed processing 1 files\n`);
        return 1;
      }
      const vol = volumeOf(posix)!;
      const locked = !!lockedAround(env, vol);
      if (!args.some((a) => lower(a) === '/reset')) {
        ctx.out(`${winOf(posix)} ${locked ? 'NT AUTHORITY\\SYSTEM:(F)' : 'BUILTIN\\Administrators:(OI)(CI)(F)'}\n\nSuccessfully processed 1 files; Failed processing 0 files\n`);
        return 0;
      }
      let failed = 0;
      let done = 0;
      for (const dir of lockedTargets(env, vol, args.some((a) => lower(a) === '/t'))) {
        const res = env.step({ t: 'repair/unlock-dir', path: dir });
        if (res.ok) done += 1;
        else failed += 1;
      }
      if (failed) {
        ctx.err(`${winOf(posix)}: Access is denied.\nSuccessfully processed ${done} files; Failed processing ${failed} files\n`);
        return 1;
      }
      ctx.out(`processed file: ${winOf(posix)}\nSuccessfully processed ${Math.max(done, 1)} files; Failed processing 0 files\n`);
      return 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Guards around the core commands

/** Operands of a core command: the argv entries that are not flags (stops at `--`). */
const operandsOf = (argv: readonly string[]) => {
  const out: { at: number; value: string }[] = [];
  let noMore = false;
  argv.forEach((a, i) => {
    if (i === 0) return;
    if (!noMore && a === '--') noMore = true;
    else if (noMore || !(a.length > 1 && a[0] === '-')) out.push({ at: i, value: a });
  });
  return out;
};

/** Wrap the core `rm`: an operand the story protects is refused, the rest run as before. */
export function guardRm(env: CommandEnv, registry: CommandRegistry): CommandDef | null {
  const prev = registry.get('rm');
  if (!prev) return null;
  return {
    ...prev,
    run(ctx: CommandCtx) {
      const drop = new Set<number>();
      let code = 0;
      for (const { at, value } of operandsOf(ctx.argv)) {
        const posix = posixOf(ctx, value);
        if (!ctx.fs.exists(posix)) continue;
        const guard = removeGuarded(env, ctx.fs, posix);
        if (!guard.ok) {
          ctx.err(guard.held ? stage1Text('rm.held', { path: value }) + '\n' : `rm: cannot remove '${value}': ${guard.message.replace('Access is denied.', 'Permission denied')}\n`);
          drop.add(at);
          code = 1;
        }
      }
      if (!drop.size) return prev.run(ctx);
      if (operandsOf(ctx.argv).every((o) => drop.has(o.at))) return code; // nothing left for rm to do
      const rest = { ...ctx, argv: ctx.argv.filter((_, i) => !drop.has(i)) };
      return Promise.resolve(prev.run(rest)).then((c) => (c === 0 ? code : c));
    },
  };
}

/** Wrap the core `mv`: moving a protected source is a removal, so the same guard applies; a move into Triage may keep a sample. */
export function guardMv(env: CommandEnv, registry: CommandRegistry): CommandDef | null {
  const prev = registry.get('mv');
  if (!prev) return null;
  return {
    ...prev,
    async run(ctx) {
      const src = ctx.argv[1];
      if (src && ctx.argv.length === 3 && ctx.fs.exists(posixOf(ctx, src))) {
        const guard = removeGuarded(env, ctx.fs, posixOf(ctx, src));
        if (!guard.ok) {
          ctx.err(`mv: cannot move '${src}': ${guard.message.replace('Access is denied.', 'Permission denied')}\n`);
          return 1;
        }
      }
      const code = await prev.run(ctx);
      syncSamples(env, ctx.fs);
      return code;
    },
  };
}

/** Wrap the core `cp`: after a copy, a defanged sample in Triage is recorded. */
/**
 * `cat` of the hosts file while it still holds the poisoned lines is how the player finds them (stage2 item pe-6).
 * Reading it in Notepad is not seen by the Terminal; the Terminal is the way the hints name.
 */
export function guardCat(env: CommandEnv, registry: CommandRegistry): CommandDef | null {
  const prev = registry.get('cat');
  if (!prev) return null;
  const poisoned = new Set(POISONED_HOSTS.entries.map((e: { host: string }) => lower(e.host)));
  return {
    ...prev,
    async run(ctx: CommandCtx) {
      const code = await prev.run(ctx);
      if (code !== 0) return code;
      const readsHosts = ctx.argv.slice(1).some((a) => !isFlagToken(a) && lower(volumeOf(posixOf(ctx, a)) ?? '') === lower(HOSTS_PATH));
      if (readsHosts && env.sim().hosts.some((h) => poisoned.has(lower(h.host)))) env.discover(POISONED_HOSTS.discovery, 'terminal:cat');
      return code;
    },
  };
}
export function guardCp(env: CommandEnv, registry: CommandRegistry): CommandDef | null {
  const prev = registry.get('cp');
  if (!prev) return null;
  return {
    ...prev,
    async run(ctx) {
      const code = await prev.run(ctx);
      syncSamples(env, ctx.fs);
      return code;
    },
  };
}

