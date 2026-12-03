/**
 * The desktop half of a stage jump (Core design "Checkpoints" rule 4, steps 5 and 6): write the checkpoint's
 * files through the PosixFs adapter, then open its windows. Runs after the desktop is ready.
 */
import type { ResolvedCheckpoint } from '../core/checkpoint';
// The Terminal's adapter is the single POSIX mapping onto the upstream volume (Core Req 11.1).
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';

export interface DesktopLike {
  vfs: unknown;
  open?: (appId: string, args?: Record<string, unknown>) => unknown;
}

interface FsResult {
  ok: boolean;
  error?: { code?: string };
}
interface PosixFsLike {
  exists(path: string): boolean;
  mkdir(path: string, opts?: { parents?: boolean }): FsResult;
  writeFile(path: string, content: string): FsResult;
  setTimes(path: string, modified: number): FsResult;
  flush(): Promise<void>;
}

const parentOf = (p: string) => {
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
};

/** Returns the problems found; an empty list means every file was written and every window opened. */
export async function applyCheckpointToDesktop(sys: DesktopLike, cp: ResolvedCheckpoint): Promise<string[]> {
  const problems: string[] = [];
  const fs = createPosixFs(sys.vfs) as PosixFsLike;
  for (const [path, content] of Object.entries(cp.files)) {
    const dir = parentOf(path);
    if (dir !== '/' && !fs.exists(dir)) {
      const made = fs.mkdir(dir, { parents: true });
      if (!made.ok) problems.push(`mkdir ${dir}: ${made.error?.code ?? 'error'}`);
    }
    const res = fs.writeFile(path, content);
    if (!res.ok) problems.push(`write ${path}: ${res.error?.code ?? 'error'}`);
  }
  // Times go on after every file is written, because a write stamps the current time.
  for (const [path, modified] of Object.entries(cp.times)) {
    const res = fs.setTimes(path, modified);
    if (!res.ok) problems.push(`time ${path}: ${res.error?.code ?? 'error'}`);
  }
  try {
    await fs.flush();
  } catch (e) {
    problems.push(`flush: ${String((e as Error)?.message ?? e)}`);
  }
  for (const w of cp.open) {
    try {
      await sys.open?.(w.appId, w.args ? { ...w.args } : undefined);
    } catch (e) {
      problems.push(`open ${w.appId}: ${String((e as Error)?.message ?? e)}`);
    }
  }
  return problems;
}
