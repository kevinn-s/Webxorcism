# Terminal

A Bash-like shell for the SeraOS desktop. It runs inside the vendored Win98 desktop like the other build apps
(`apps/log-viewer`, `apps/event-viewer`, ...): a plain-JS package, mounted at `packages/terminal` by
`tools/win98-static.ts`, registered through the P-02a `modules` list by `registerTerminal(sys)`.

This is the M2 shell engine and its core built-ins. The walkthrough's volume commands (`find`, `grep -r`,
`touch -r`, `rm -rf`, ...) and system commands (`sudo`, `systemctl`, `mysql`, `schtasks`, `sc`, `reg`, ...) are
registered on top of the same `CommandRegistry` later, once the simulated system model (M6) exists.

## Layout

- `core/posix-path.js` — pure POSIX path logic and the mapping to the upstream drive-letter volume
  (`/a/b` ↔ `C:/a/b`, other drives under `/mnt/<letter>`). Has the formal path properties.
- `core/volume-fs.js` — `PosixFs` adapter over `sys.vfs`: converts paths, turns upstream exceptions and `null`
  into `FsError` codes, never throws. The only permission is upstream's read-only flag.
- `core/tokenize.js` — Bash-like tokenizer: single/double quotes, backslash escapes, `$VAR`/`${VAR}`/`$?`,
  the operators `| && || ; > >>`. Plus `quote()`.
- `core/parse.js` — recursive-descent parser to the `Script` AST; syntax errors carry a column.
- `core/execute.js` — string-buffered pipelines, `&&`/`||` short-circuit, redirects, `$?`.
- `core/registry.js` — `CommandRegistry` (register shadows and unsubscribe restores).
- `core/commands.js` — the M2 core built-ins (`help`, `ls`, `cd`, `pwd`, `cat`, `echo`, `mkdir`, `touch`,
  `rm`, `mv`, `grep`, `head`, `clear`, `history`, `whoami`, `hostname`, `uname`, `date`, `chmod`, `open`,
  `exit`).
- `core/shell.js` — ties tokenize → parse → execute into one object with a mutable session and `run(line)`.
- `core/brand.js` — SeraOS identity strings (deferred project-wide brand seam).
- `app/terminal-window.js` — the window: prompt, history, Tab completion, Ctrl+L / Ctrl+C, 2000-line cap.
- `ui/icon.js` — the launcher icon (`sys.icon('terminal')`).

## Checks

- Unit and property tests: `tests/terminal/` (`npm test`). `tests/terminal/fake-volume.js` is a small in-memory
  stand-in for the upstream volume, matching the subset of its API the adapter uses, so the adapter and the
  built-ins run under vitest without a browser.
- End-to-end inside the real desktop: `npm run build && npm run e2e:terminal`.

## Notes

- The shell operates on drive `C:` as `/`. Home is `/home/op`. `registerTerminal` seeds the SeraOS home and
  `/etc` (motd, hostname, release) only where they are missing.
- Grammar scope: globs, subshells, here-docs and job control are out of scope; `* ? ( ) < &` are literal word
  characters unless part of `&&` or `||`.
