/**
 * One Terminal window on the Win98 host. A black console with a `op@sera-ws01:~$` prompt, command history
 * (Up/Down), Tab completion for commands and paths, Ctrl+L clear and Ctrl+C cancel. Output is appended as
 * text nodes (never innerHTML) and capped so a long session cannot grow without bound.
 */

import { Scope } from '../core/lifecycle.js';
import { h } from '../core/dom.js';
import { createPosixFs } from '../core/volume-fs.js';
import { createShell, createSession } from '../core/shell.js';
import { displayPath, resolvePath, dirname, basename } from '../core/posix-path.js';
import { quote } from '../core/tokenize.js';
import { BRAND } from '../core/brand.js';

export const APP_ID = 'terminal';
export const PRODUCT_NAME = 'Terminal';

const MAX_LINES = 2000;
const MAX_HISTORY = 200;

/**
 * @param {{ sys: any, args?: { cwd?: string, command?: string, x?: number, y?: number }, onClosed?: () => void, registry?: any }} config
 */
export function createTerminalWindow({ sys, args = {}, onClosed, registry }) {
  const win = sys.wm.create({
    title: PRODUCT_NAME,
    icon: 'terminal',
    width: 680,
    height: 420,
    minWidth: 420,
    minHeight: 220,
    x: args.x,
    y: args.y,
  });
  const scope = new Scope();

  const fs = createPosixFs(sys.vfs);
  const startCwd = args.cwd && fs.exists(args.cwd) ? args.cwd : fs.exists(BRAND.home) ? BRAND.home : '/';
  const shell = createShell({ fs, host: narrowHost(sys), registry, now: () => sys.terminal?.now?.() ?? Date.now(), session: createSession({ cwd: startCwd }) });

  // --- DOM ---
  const terminal = h('div', { class: 'term-screen', tabIndex: -1, 'aria-label': PRODUCT_NAME });
  const output = h('div', { class: 'term-output', role: 'log', 'aria-live': 'polite' });
  const prompt = h('span', { class: 'term-prompt' });
  const input = h('input', {
    class: 'term-input',
    type: 'text',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: false,
    'aria-label': 'Command',
  });
  const row = h('form', { class: 'term-input-row' }, prompt, input);
  terminal.append(output, row);
  win.body.append(terminal);
  win.body.classList.add('term-body');

  let lineCount = 0;
  const write = (text, className = '') => {
    if (text === '') return;
    // Split so the line cap counts real lines, and trailing newline does not add a blank node.
    const parts = text.replace(/\n$/, '').split('\n');
    for (const part of parts) {
      output.append(h('div', { class: `term-line ${className}`.trim(), text: part }));
      lineCount++;
    }
    while (lineCount > MAX_LINES && output.firstChild) {
      output.firstChild.remove();
      lineCount--;
    }
    terminal.scrollTop = terminal.scrollHeight;
  };

  const promptText = () => `${BRAND.user}@${BRAND.hostname}:${displayPath(shell.session.cwd, shell.session.home)}$ `;
  const updatePrompt = () => {
    prompt.textContent = promptText();
  };

  // History navigation state.
  let historyIndex = shell.session.history.length;
  let draft = '';
  let running = false;

  async function runLine(line) {
    if (running) return;
    running = true;
    input.disabled = true;
    write(promptText() + line, 'term-echo');
    input.value = '';
    const trimmed = line.trim();
    if (trimmed) {
      const hist = shell.session.history;
      if (hist[hist.length - 1] !== trimmed) {
        hist.push(trimmed);
        if (hist.length > MAX_HISTORY) hist.shift();
      }
    }
    try {
      const result = await shell.run(line);
      if (result.clear) {
        output.replaceChildren();
        lineCount = 0;
      }
      if (result.stdout) write(result.stdout);
      if (result.stderr) write(result.stderr, 'term-error');
      if (result.exit) {
        win.close();
        return;
      }
      await fs.flush();
    } catch (e) {
      write(String(e?.message ?? e), 'term-error');
    } finally {
      running = false;
      input.disabled = false;
      historyIndex = shell.session.history.length;
      draft = '';
      updatePrompt();
      if (win.el.isConnected) input.focus();
    }
  }

  scope.on(row, 'submit', event => {
    event.preventDefault();
    runLine(input.value);
  });

  scope.on(input, 'keydown', event => {
    const hist = shell.session.history;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (historyIndex === hist.length) draft = input.value;
      historyIndex = Math.max(0, historyIndex - 1);
      input.value = hist[historyIndex] ?? '';
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      historyIndex = Math.min(hist.length, historyIndex + 1);
      input.value = historyIndex === hist.length ? draft : hist[historyIndex];
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      complete();
    } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      output.replaceChildren();
      lineCount = 0;
    } else if (event.ctrlKey && event.key.toLowerCase() === 'c' && input.selectionStart === input.selectionEnd) {
      event.preventDefault();
      write(promptText() + input.value + '^C', 'term-echo');
      input.value = '';
      historyIndex = hist.length;
    }
    // Keep upstream global shortcuts working: only stop keys the terminal consumed above.
    if (['ArrowUp', 'ArrowDown', 'Tab'].includes(event.key) || event.ctrlKey) event.stopPropagation();
  });

  /** Complete the command name (first word) or a path (later words). */
  function complete() {
    const before = input.value.slice(0, input.selectionStart ?? input.value.length);
    const match = before.match(/(\S*)$/);
    const partial = match ? match[1] : '';
    const isFirstWord = before.trimStart() === partial;
    let candidates = [];
    if (isFirstWord) {
      candidates = shell.registry.list().map(d => d.name).filter(n => n.startsWith(partial));
    } else {
      const slash = Math.max(partial.lastIndexOf('/'), partial.startsWith('~') ? 0 : -1);
      const dirPart = slash >= 0 ? partial.slice(0, slash + 1) : '';
      const namePart = slash >= 0 ? partial.slice(slash + 1) : partial;
      const dirAbs = resolvePath(shell.session.cwd, dirPart || '.', shell.session.home);
      const dir = fs.readdir(dirAbs);
      if (dir.ok) {
        candidates = dir.value
          .filter(n => n.name.toLowerCase().startsWith(namePart.toLowerCase()))
          .map(n => dirPart + n.name + (n.kind === 'dir' ? '/' : ''));
      }
    }
    if (candidates.length === 1) {
      const replacement = quote(candidates[0]).replace(/\\\//g, '/');
      const start = (before.length - partial.length);
      input.value = input.value.slice(0, start) + replacement + input.value.slice(input.selectionStart ?? input.value.length);
      const caret = start + replacement.length;
      input.setSelectionRange(caret, caret);
    } else if (candidates.length > 1) {
      write(promptText() + input.value, 'term-echo');
      write(candidates.map(c => c.replace(/\/$/, '')).join('    '));
    }
  }

  scope.on(terminal, 'click', event => {
    if (!window.getSelection()?.toString() && event.target !== input) input.focus();
  });

  win.addCleanup?.(() => scope.dispose());
  const prevOnClose = win.onBeforeClose;
  win.onBeforeClose = () => {
    scope.dispose();
    onClosed?.();
    return prevOnClose ? prevOnClose() : true;
  };

  // --- Banner ---
  const motd = fs.readFile('/etc/motd');
  write(motd.ok && motd.value ? motd.value : `${BRAND.os} (${BRAND.hostname})\nType help for a list of commands.`);
  updatePrompt();
  requestAnimationFrame(() => input.focus());
  if (args.command) runLine(String(args.command));

  return { win, shell };
}

/** The narrow host surface the shell's commands may use. */
function narrowHost(sys) {
  return {
    open: (id, appArgs) => sys.open(id, appArgs),
    openPath: path => sys.openPath(path),
  };
}

export { resolvePath, dirname, basename };
