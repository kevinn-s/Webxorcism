/**
 * Bash-like tokenizer. Handles single quotes (literal), double quotes (with `\" \\ \$` escapes and variable
 * expansion), backslash escapes, and `$VAR` / `${VAR}` / `$?` expansion outside single quotes. The operators
 * are `&&`, `||`, `>>`, `|`, `;`, `>` (matched longest-first). Globs, subshells, here-docs and `<`/`&` are
 * out of scope and are literal word characters. Never throws; returns a syntax error with a column instead.
 */

import { err, ok } from './result.js';

const isBlank = c => c === ' ' || c === '\t';

/** Longest operator starting at `i`, or null. */
function matchOperator(line, i) {
  const two = line.slice(i, i + 2);
  if (two === '&&' || two === '||' || two === '>>') return two;
  const one = line[i];
  if (one === '|' || one === ';' || one === '>') return one;
  return null;
}

/**
 * Expand a `$...` reference starting at `line[i]` (which is `$`). Returns `[text, nextIndex]`.
 * Unknown variables expand to ''. `$?`, `$VAR`, `${VAR}` are supported; a lone `$` is literal.
 */
function expandVar(line, i, env) {
  let j = i + 1;
  if (line[j] === '?') return [String(env['?'] ?? ''), j + 1];
  if (line[j] === '{') {
    const end = line.indexOf('}', j + 1);
    if (end < 0) return ['$', i + 1]; // no closing brace: treat '$' as literal
    const name = line.slice(j + 1, end);
    return [String(env[name] ?? ''), end + 1];
  }
  let name = '';
  while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) name += line[j++];
  if (name === '') return ['$', i + 1];
  return [String(env[name] ?? ''), j];
}

/**
 * @param {string} line a single line (no newline)
 * @param {Readonly<Record<string,string>>} env
 * @returns {{ ok: true, value: import('./types.js').Token[] } | { ok: false, error: import('./types.js').ShellSyntaxError }}
 */
export function tokenize(line, env = {}) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (isBlank(ch)) {
      i++;
      continue;
    }
    const op = matchOperator(line, i);
    if (op) {
      tokens.push({ t: 'op', value: op, col: i });
      i += op.length;
      continue;
    }
    const start = i;
    let word = '';
    // An unquoted word that starts like `C:\` is a Windows path: its backslashes are kept (bash would eat them).
    const drivePath = /^[A-Za-z]:\\/.test(line.slice(i, i + 3));
    while (i < line.length && !isBlank(line[i]) && !matchOperator(line, i)) {
      const c = line[i];
      if (c === '\\' && drivePath) {
        word += c;
        i++;
      } else if (c === '\\') {
        if (i + 1 >= line.length) return err({ message: 'unexpected end of line after \\', col: i });
        word += line[i + 1];
        i += 2;
      } else if (c === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) return err({ message: 'unterminated single quote', col: i });
        word += line.slice(i + 1, end);
        i = end + 1;
      } else if (c === '"') {
        i++;
        while (i < line.length && line[i] !== '"') {
          if (line[i] === '\\' && i + 1 < line.length && '"\\$'.includes(line[i + 1])) {
            word += line[i + 1];
            i += 2;
          } else if (line[i] === '$') {
            const [v, n] = expandVar(line, i, env);
            word += v;
            i = n;
          } else {
            word += line[i];
            i++;
          }
        }
        if (i >= line.length) return err({ message: 'unterminated double quote', col: start });
        i++;
      } else if (c === '$') {
        const [v, n] = expandVar(line, i, env);
        word += v;
        i = n;
      } else {
        word += c;
        i++;
      }
    }
    tokens.push({ t: 'word', value: word, col: start });
  }
  return ok(tokens);
}

/**
 * Quote `arg` so that tokenizing the result yields exactly `[arg]`. Used by Tab completion and history.
 * @param {string} arg
 */
export function quote(arg) {
  if (arg === '') return "''";
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(arg)) return arg;
  return "'" + arg.replaceAll("'", "'\\''") + "'";
}
