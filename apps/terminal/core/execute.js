/**
 * Script executor. String-buffered pipelines; POSIX short-circuit for `&&`/`||`; `$?` carries the last exit
 * code. Commands change the session only through `setCwd`/`setEnv`. stdout redirects (`>`/`>>`) are applied
 * after each command through the PosixFs. Exit codes: 0 ok, 1 error, 2 usage/syntax, 126 permission denied,
 * 127 command not found.
 */

import { resolveUserPath } from './posix-path.js';
import { formatFsError } from './result.js';

/**
 * @param {import('./types.js').SimpleCommand} cmd
 * @param {string} stdin
 * @param {{out:string,err:string}} buf
 * @param {import('./types.js').ShellSession} session
 * @param {import('./types.js').ShellDeps} deps
 * @param {(s:any)=>void} setSession
 * @param {()=>void} requestClear
 * @param {()=>void} requestExit
 */
function makeContext(cmd, stdin, buf, session, deps, setSession, requestClear, requestExit) {
  // `cur` tracks the latest session so setCwd and setEnv compose instead of clobbering each other.
  let cur = session;
  const commit = next => {
    cur = next;
    setSession(next);
  };
  return {
    argv: cmd.argv,
    stdin,
    out: text => {
      buf.out += text;
    },
    err: text => {
      buf.err += text;
    },
    session,
    setCwd: path => commit({ ...cur, cwd: path }),
    setEnv: (key, value) => {
      const env = { ...cur.env };
      if (value === null || value === undefined) delete env[key];
      else env[key] = String(value);
      commit({ ...cur, env });
    },
    fs: deps.fs,
    host: deps.host,
    /** The clock the commands read (`date`, `find -mtime`, `touch`). The game sets it to story time. */
    now: deps.now ?? (() => Date.now()),
    commands: deps.commands,
    clear: requestClear,
    requestExit,
  };
}

/** Write a command's stdout to its redirect targets. Returns ok or an FsError. */
function applyRedirects(redirects, out, session, deps) {
  for (const r of redirects) {
    const abs = resolveUserPath(session.cwd, r.target, session.home);
    const res = deps.fs.writeFile(abs, out, { append: r.op === '>>' });
    if (!res.ok) return res;
  }
  return { ok: true, value: undefined };
}

async function runPipeline(pl, session, deps) {
  let s = session;
  let stdin = '';
  let stderr = '';
  let status = 0;
  let clear = false;
  let exit = false;
  for (const cmd of pl.commands) {
    const def = deps.commands.get(cmd.argv[0]);
    if (!def) {
      stderr += `bash: ${cmd.argv[0]}: command not found\n`;
      status = 127;
      stdin = '';
      continue;
    }
    const buf = { out: '', err: '' };
    const ctx = makeContext(
      cmd,
      stdin,
      buf,
      s,
      deps,
      next => {
        s = next;
      },
      () => {
        clear = true;
      },
      () => {
        exit = true;
      },
    );
    try {
      status = await def.run(ctx);
      if (typeof status !== 'number') status = 0;
    } catch (e) {
      console.error(e);
      buf.err += `${cmd.argv[0]}: internal error\n`;
      status = 1;
    }
    const redir = applyRedirects(cmd.redirects, buf.out, s, deps);
    if (!redir.ok) {
      buf.err += formatFsError(cmd.argv[0], redir.error) + '\n';
      status = 1;
    }
    stdin = redir.ok && cmd.redirects.length > 0 ? '' : buf.out;
    stderr += buf.err;
  }
  return { s, status, stdout: stdin, stderr, clear, exit };
}

/**
 * @param {import('./types.js').Script} script
 * @param {import('./types.js').ShellSession} session
 * @param {import('./types.js').ShellDeps} deps
 * @returns {Promise<import('./types.js').ExecResult>}
 */
export async function execute(script, session, deps) {
  let s = session;
  let out = '';
  let errOut = '';
  let status = Number(session.env['?'] ?? 0);
  let clear = false;
  let exit = false;
  for (const item of script.items) {
    if (exit) break;
    let r = await runPipeline(item.first, s, deps);
    s = r.s;
    status = r.status;
    out += r.stdout;
    errOut += r.stderr;
    clear = clear || r.clear;
    exit = exit || r.exit;
    for (const { op, pipeline } of item.rest) {
      if (exit) break;
      if ((op === '&&' && status !== 0) || (op === '||' && status === 0)) continue;
      r = await runPipeline(pipeline, s, deps);
      s = r.s;
      status = r.status;
      out += r.stdout;
      errOut += r.stderr;
      clear = clear || r.clear;
      exit = exit || r.exit;
    }
  }
  s = { ...s, env: { ...s.env, '?': String(status) } };
  return { exitCode: status, stdout: out, stderr: errOut, session: s, clear, exit };
}
