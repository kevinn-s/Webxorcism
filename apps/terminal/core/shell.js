/**
 * The shell engine as one object: a mutable session plus `run(line)` that tokenizes, parses and executes one
 * command line, updating the session and `$?`. The window UI and the tests both drive the shell through this.
 */

import { tokenize } from './tokenize.js';
import { parse } from './parse.js';
import { execute } from './execute.js';
import { createRegistry } from './registry.js';
import { registerCoreCommands } from './commands.js';
import { BRAND } from './brand.js';

/**
 * Build a fresh session.
 * @param {{ cwd?: string }} [opts]
 * @returns {import('./types.js').ShellSession}
 */
export function createSession({ cwd } = {}) {
  const home = BRAND.home;
  const start = cwd || home;
  return {
    user: BRAND.user,
    hostname: BRAND.hostname,
    cwd: start,
    home,
    env: {
      USER: BRAND.user,
      HOME: home,
      PWD: start,
      HOSTNAME: BRAND.hostname,
      SHELL: BRAND.shell,
      '?': '0',
    },
    history: [],
  };
}

/**
 * @param {{ fs: import('./types.js').PosixFs, host?: any, registry?: any, now?: () => number, session?: import('./types.js').ShellSession }} deps
 */
export function createShell(deps) {
  const registry = deps.registry ?? createRegistry();
  if (!deps.registry) registerCoreCommands(registry);
  let session = deps.session ?? createSession();

  return {
    registry,
    get session() {
      return session;
    },
    set session(next) {
      session = next;
    },
    /**
     * Run one line. Returns the combined output and metadata. On a tokenize/parse error, returns exit code 2
     * and a bash-style message on stderr; the session (except `$?`) is unchanged.
     * @param {string} line
     */
    async run(line) {
      const toks = tokenize(line, session.env);
      if (!toks.ok) {
        session = { ...session, env: { ...session.env, '?': '2' } };
        return { stdout: '', stderr: `bash: ${toks.error.message}\n`, exitCode: 2, clear: false, exit: false };
      }
      const tree = parse(toks.value);
      if (!tree.ok) {
        session = { ...session, env: { ...session.env, '?': '2' } };
        return { stdout: '', stderr: `bash: ${tree.error.message}\n`, exitCode: 2, clear: false, exit: false };
      }
      const result = await execute(tree.value, session, { commands: registry, fs: deps.fs, host: deps.host, now: deps.now });
      session = result.session;
      return {
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        clear: result.clear,
        exit: result.exit,
      };
    },
  };
}
