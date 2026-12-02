/**
 * Shared types and helpers for the Stage 2 Terminal commands. The Terminal core is plain JS, so the shapes it
 * hands a command (`ctx`) are written down here, narrowed to what these commands use.
 *
 * A command never changes the sim directly. It asks `env.step(action)`, which goes through `simStep` with the
 * story rules, and it reports the outcome in the words a SeraOS tool would use.
 */
import { resolveUserPath, toVolume } from '../../../../apps/terminal/core/posix-path.js';
import { formatFsError } from '../../../../apps/terminal/core/result.js';
import type { SimAction } from '../../../core/sim/actions';
import type { SimState } from '../../../core/sim/model';
import type { SimResult } from '../../../core/sim/step';
import { stage2Command } from '../terminal-commands';

export interface FsResultOk<T> {
  ok: true;
  value: T;
}
export interface FsResultErr {
  ok: false;
  error: { code: string; path: string; op: string; detail?: string };
}
export type FsResult<T> = FsResultOk<T> | FsResultErr;

export interface NodeInfo {
  path: string;
  name: string;
  kind: 'file' | 'dir';
  size: number;
  mtime: number;
  readOnly: boolean;
  hidden: boolean;
  binary: boolean;
}

export interface PosixFs {
  stat(path: string): FsResult<NodeInfo>;
  exists(path: string): boolean;
  readdir(path: string): FsResult<NodeInfo[]>;
  readFile(path: string): FsResult<string>;
  writeFile(path: string, content: string, opts?: { append?: boolean }): FsResult<undefined>;
  mkdir(path: string, opts?: { parents?: boolean }): FsResult<undefined>;
  remove(path: string, opts?: { recursive?: boolean }): FsResult<undefined>;
  move(from: string, to: string): FsResult<undefined>;
  setReadOnly(path: string, readOnly: boolean): FsResult<undefined>;
}

export interface CommandCtx {
  argv: string[];
  stdin: string;
  out(text: string): void;
  err(text: string): void;
  session: { cwd: string; home: string };
  fs: PosixFs;
}

export interface CommandDef {
  name: string;
  summary: string;
  usage: string;
  hidden?: boolean;
  run(ctx: CommandCtx): number | Promise<number>;
}

export interface CommandRegistry {
  register(def: CommandDef): () => void;
  get(name: string): CommandDef | undefined;
}

/** What the commands may do to the game. */
export interface CommandEnv {
  sim(): SimState;
  /** Apply a sim action through `simStep` and the story rules, log it, and announce it. */
  step(action: SimAction): SimResult;
  /** The outcome `step` would give, without applying it. */
  check(action: SimAction): SimResult;
  /** Record a discovery (a fact the player surfaced). The first record wins. */
  discover(id: string, via: string): void;
  /** Whether a discovery is already recorded. */
  discovered(id: string): boolean;
}

/** `tool: path: reason` for a failed volume call. */
export const fsMessage = (tool: string, error: FsResultErr['error']): string => formatFsError(tool, error as Parameters<typeof formatFsError>[1]);

export const lower = (s: string) => s.toLowerCase();
export const same = (a: string, b: string) => lower(a) === lower(b);

/** An absolute POSIX path from what the player typed: POSIX or `C:\...` form. */
export const posixOf = (ctx: CommandCtx, input: string): string => resolveUserPath(ctx.session.cwd, input, ctx.session.home);

/** The upstream volume form (`C:/a/b`) of an absolute POSIX path, or null for a reserved path. */
export function volumeOf(posix: string): string | null {
  const v = toVolume(posix) as { ok: boolean; value: string };
  return v.ok ? v.value : null;
}

/** The SeraOS form shown to the player: `C:\WINDOWS\Temp`. */
export function winOf(posix: string): string {
  const v = volumeOf(posix);
  return (v ?? posix).replaceAll('/', '\\').replace(/^([A-Za-z]):$/, '$1:\\');
}

/** Whether `path` is `dir` or inside it (case-insensitive, volume form or POSIX form on both sides). */
export function isInside(path: string, dir: string): boolean {
  const p = lower(path.replaceAll('\\', '/')).replace(/\/+$/, '');
  const d = lower(dir.replaceAll('\\', '/')).replace(/\/+$/, '');
  return p === d || p.startsWith(d + '/');
}

/** A flag-shaped token: `-x`, `--xyz`, or a single-segment `/x`. A longer `/path/...` is an operand. */
export const isFlagToken = (tok: string) => /^-{1,2}[A-Za-z]/.test(tok) || /^\/[A-Za-z][A-Za-z0-9]*$/.test(tok);

/**
 * The first flag-shaped token that the manifest (`terminal-commands.ts`) does not list for `name`, or null.
 * The manifest is the single list of what a command accepts, so a command and its hints cannot disagree.
 */
export function unknownFlag(name: string, tokens: readonly string[], allow: (tok: string) => boolean = () => false): string | null {
  const known = (stage2Command(name)?.flags ?? []).map(lower);
  for (const tok of tokens) if (isFlagToken(tok) && !known.includes(lower(tok)) && !allow(tok)) return tok;
  return null;
}

/** Report an unknown flag in one place so every command words it the same way. */
export function rejectFlag(ctx: CommandCtx, name: string, tok: string): number {
  ctx.err(`${name}: invalid switch: ${tok}\n`);
  return 1;
}

/** Fixed-width table: header row, rule row, then rows. */
export function table(headers: readonly string[], rows: readonly (readonly string[])[], gap = 2): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (cells: readonly string[]) => cells.map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i]! + gap))).join('');
  return [line(headers), widths.map((w) => '='.repeat(w)).join(' '.repeat(gap)), ...rows.map(line)].join('\n') + '\n';
}
