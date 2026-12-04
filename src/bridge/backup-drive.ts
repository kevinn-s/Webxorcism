/**
 * The external backup drive (stage2 Phase 3). The Forensic Viewer's "Connect Backup Drive" creates `E:\`; this puts
 * the dated backup set on it the first time the drive appears, and tells the sim the drive is mounted. Only
 * src/bridge/ touches the desktop's disk object.
 */
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';
import type { SimKernel } from '../core/sim/kernel';

interface Vfs extends EventTarget {
  stat(path: string): { type?: string } | null | undefined;
}
interface PosixFsLike {
  exists(path: string): boolean;
  mkdir(path: string, opts?: { parents?: boolean }): { ok: boolean };
  writeFile(path: string, content: string): { ok: boolean };
  flush(): Promise<void>;
}

export interface BackupDriveWatch {
  refresh(): boolean;
  dispose(): void;
}

export function startBackupDrive(deps: { vfs: Vfs; kernel: SimKernel; files: () => Readonly<Record<string, string>> }): BackupDriveWatch {
  const fs = createPosixFs(deps.vfs) as PosixFsLike;
  let writing = false;
  // The set is put on the drive once. A file the player later deletes or replaces stays that way.
  let seeded = false;
  const driveThere = () => {
    try {
      return deps.vfs.stat('E:/')?.type === 'directory';
    } catch {
      return false;
    }
  };
  /** Put the set on the drive when the drive is there and the set is not. Returns whether it wrote. */
  function refresh(): boolean {
    if (writing || seeded || !driveThere()) return false;
    seeded = true;
    const files = deps.files();
    const missing = Object.entries(files).filter(([path]) => !fs.exists(path));
    deps.kernel.step({ t: 'drive/mount', letter: 'E' });
    if (!missing.length) return false;
    writing = true;
    try {
      for (const [path, content] of missing) {
        const dir = path.slice(0, path.lastIndexOf('/'));
        if (!fs.exists(dir)) fs.mkdir(dir, { parents: true });
        fs.writeFile(path, content);
      }
      void fs.flush().catch(() => undefined);
    } finally {
      writing = false;
    }
    return true;
  }
  const onChange = () => void refresh();
  deps.vfs.addEventListener('change', onChange);
  refresh();
  return { refresh, dispose: () => deps.vfs.removeEventListener('change', onChange) };
}
