/**
 * Recursive-descent parser for the token stream.
 *
 *   script   := andor (';' andor)* ';'?
 *   andor    := pipeline (('&&' | '||') pipeline)*
 *   pipeline := command ('|' command)*
 *   command  := (WORD | redirect)+   with at least one WORD
 *   redirect := ('>' | '>>') WORD
 *
 * Empty input yields `{ items: [] }`. Never throws; returns a ShellSyntaxError with a column.
 */

import { ok, err } from './result.js';

class Cursor {
  constructor(tokens) {
    this.tokens = tokens;
    this.i = 0;
  }
  done() {
    return this.i >= this.tokens.length;
  }
  peek() {
    return this.tokens[this.i];
  }
  peekOp(value) {
    const t = this.tokens[this.i];
    return t && t.t === 'op' && t.value === value;
  }
  next() {
    return this.tokens[this.i++];
  }
  unexpected() {
    const t = this.tokens[this.i];
    const what = t ? (t.t === 'op' ? `'${t.value}'` : `'${t.value}'`) : 'end of input';
    return err({ message: `syntax error near unexpected token ${what}`, col: t ? t.col : -1 });
  }
}

function parseCommand(p) {
  /** @type {string[]} */
  const argv = [];
  const redirects = [];
  for (;;) {
    const t = p.peek();
    if (!t) break;
    if (t.t === 'word') {
      argv.push(t.value);
      p.next();
    } else if (t.value === '>' || t.value === '>>') {
      const op = t.value;
      p.next();
      const target = p.peek();
      if (!target || target.t !== 'word')
        return err({ message: `syntax error near unexpected token ${target ? `'${target.value}'` : 'newline'}`, col: target ? target.col : t.col });
      p.next();
      redirects.push({ op, target: target.value });
    } else break;
  }
  if (argv.length === 0) return p.unexpected();
  return ok({ argv, redirects });
}

function parsePipeline(p) {
  const commands = [];
  const first = parseCommand(p);
  if (!first.ok) return first;
  commands.push(first.value);
  while (p.peekOp('|')) {
    p.next();
    const cmd = parseCommand(p);
    if (!cmd.ok) return cmd;
    commands.push(cmd.value);
  }
  return ok({ commands });
}

function parseAndOr(p) {
  const first = parsePipeline(p);
  if (!first.ok) return first;
  const rest = [];
  while (p.peekOp('&&') || p.peekOp('||')) {
    const op = p.next().value;
    const pipeline = parsePipeline(p);
    if (!pipeline.ok) return pipeline;
    rest.push({ op, pipeline: pipeline.value });
  }
  return ok({ first: first.value, rest });
}

/**
 * @param {import('./types.js').Token[]} tokens
 * @returns {{ ok: true, value: import('./types.js').Script } | { ok: false, error: import('./types.js').ShellSyntaxError }}
 */
export function parse(tokens) {
  const p = new Cursor(tokens);
  const items = [];
  while (!p.done()) {
    const a = parseAndOr(p);
    if (!a.ok) return a;
    items.push(a.value);
    if (p.peekOp(';')) p.next();
    else if (!p.done()) return p.unexpected();
  }
  return ok({ items });
}
