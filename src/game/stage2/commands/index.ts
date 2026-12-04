/**
 * The Stage 2 Terminal commands (Core Req 16, stage2 Req 14). `installStage2Commands` registers them in the
 * shared Terminal registry and wraps the core `rm`, `mv` and `cp` so the story's protections hold.
 * Each wrapper keeps the previous command, so disposing restores the core behaviour.
 */
import { md5sum, sha1sum, unzip } from './data';
import { attrib, del, guardCat, guardCp, guardMv, guardRm, icacls, rmdir, takeown } from './files';
import { mysql } from './mysql';
import { processCommands } from './processes';
import { repairCommands } from './repair';
import { net, reg, sc, schtasks } from './services';
import type { CommandDef, CommandEnv, CommandRegistry } from './types';

export { createCommandEnv } from './env';
export type { CommandEnv, CommandRegistry } from './types';

export function installStage2Commands(deps: { registry: CommandRegistry; env: CommandEnv }): () => void {
  const { registry, env } = deps;
  const offs: (() => void)[] = [];
  const add = (def: CommandDef | null) => {
    if (def) offs.push(registry.register(def));
  };

  // Wrap first, while `registry.get` still returns the core command.
  add(guardRm(env, registry));
  add(guardMv(env, registry));
  add(guardCp(env, registry));
  add(guardCat(env, registry));

  for (const def of processCommands(env)) add(def);
  for (const def of repairCommands(env)) add(def);
  add(schtasks(env));
  add(sc(env));
  add(reg(env));
  add(net(env));
  add(attrib(env));
  add(del(env));
  add(rmdir(env));
  add(takeown(env));
  add(icacls(env));
  add(md5sum(env));
  add(sha1sum(env));
  add(unzip(env));
  add(mysql(env));
  return () => offs.reverse().forEach((off) => off());
}

/** The names `installStage2Commands` adds, for the manifest test. */
export const INSTALLED_NAMES: readonly string[] = [
  'tasklist', 'netstat', 'sfc', 'chkdsk', 'bootrec', 'schtasks', 'sc', 'reg', 'net', 'attrib', 'del', 'rmdir', 'takeown', 'icacls',
  'md5sum', 'sha1sum', 'unzip', 'mysql',
];
