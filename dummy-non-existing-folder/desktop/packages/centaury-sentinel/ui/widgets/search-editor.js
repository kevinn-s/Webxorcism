import { h, uid } from '../../core/dom.js';

/**
 * Search editor: a multi-line text area, Run and Stop buttons, and an inline validation message.
 * Ctrl+Enter runs the search. It only edits text; the search service decides what the text means.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   onRun: () => void,
 *   onStop: () => void,
 *   onChange?: (value: string) => void
 * }} config
 */
export function createSearchEditor({ scope, onRun, onStop, onChange }) {
  const id = uid('search-input');
  const errorId = `${id}-error`;
  const textarea = h('textarea', {
    id,
    class: 'sentinel-editor-input',
    rows: 2,
    spellcheck: false,
    autocomplete: 'off',
    autocapitalize: 'off',
    placeholder: 'Enter a search',
    'aria-describedby': `${errorId} ${id}-count`
  });
  const error = h('p', { class: 'sentinel-field-error', id: errorId, role: 'alert', hidden: true });
  const count = h('span', { class: 'sentinel-editor-count', id: `${id}-count` });
  const run = h('button', { type: 'button', class: 'win-button sentinel-run', title: 'Run Search (Ctrl+Enter)', text: 'Run Search' });
  const stop = h('button', { type: 'button', class: 'win-button', hidden: true, text: 'Stop' });
  const clear = h('button', { type: 'button', class: 'win-button', text: 'Clear' });
  const el = h(
    'div',
    { class: 'sentinel-editor' },
    h('label', { class: 'sentinel-editor-label', for: id, text: 'Search' }),
    textarea,
    error,
    h('div', { class: 'sentinel-editor-bar' }, count, h('span', { class: 'sentinel-editor-buttons' }, clear, stop, run))
  );

  function paintCount() {
    const value = textarea.value;
    const lines = value ? value.split('\n').length : 0;
    count.textContent = `${value.length} ${value.length === 1 ? 'character' : 'characters'}, ${lines} ${lines === 1 ? 'line' : 'lines'}`;
  }

  function setError(message) {
    error.hidden = !message;
    error.textContent = message || '';
    textarea.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  scope.on(textarea, 'input', () => {
    paintCount();
    if (!error.hidden) setError(null);
    onChange?.(textarea.value);
  });
  scope.on(textarea, 'keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!run.disabled) onRun();
    }
  });
  scope.on(run, 'click', () => onRun());
  scope.on(stop, 'click', () => onStop());
  scope.on(clear, 'click', () => {
    textarea.value = '';
    paintCount();
    setError(null);
    onChange?.('');
    textarea.focus();
  });

  paintCount();

  return {
    el,
    textarea,
    getValue: () => textarea.value,
    setValue(value) {
      textarea.value = value;
      paintCount();
      setError(null);
      onChange?.(value);
    },
    /** Append text to the search (used when a field value is added as a filter). */
    insert(text) {
      const value = textarea.value;
      textarea.value = value && !/\s$/.test(value) ? `${value} ${text}` : `${value}${text}`;
      paintCount();
      setError(null);
      onChange?.(textarea.value);
    },
    focus: () => textarea.focus(),
    setError,
    setBusy(busy) {
      run.disabled = busy;
      stop.hidden = !busy;
      el.setAttribute('aria-busy', String(busy));
      textarea.readOnly = busy;
    },
    clear() {
      clear.click();
    }
  };
}
