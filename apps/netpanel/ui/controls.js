import { h } from '../core/dom.js';

/**
 * Sera Workserver 2002 controls for the property sheet: push buttons, checkboxes, radio buttons and group boxes, with
 * mnemonic letters ("&Disable" shows an underlined D and answers to Alt+D). Styling lives in styles.css under
 * `.nf`; these helpers only build the markup. Listeners go through the caller's Scope.
 */

/**
 * Split "&Disable" into label nodes with an underlined access key.
 * @param {string} label
 * @returns {{ nodes: (Node | string)[], key: string, text: string }}
 */
export function mnemonic(label) {
  const index = label.indexOf('&');
  if (index === -1 || index === label.length - 1) return { nodes: [label], key: '', text: label };
  const key = label[index + 1];
  return {
    nodes: [label.slice(0, index), h('u', { class: 'nf-key', text: key }), label.slice(index + 2)].filter(n => n !== ''),
    key: key.toLowerCase(),
    text: label.slice(0, index) + label.slice(index + 1)
  };
}

/** Put a mnemonic label into an element and record its access key. */
export function setLabel(el, label) {
  const m = mnemonic(label);
  el.replaceChildren(...m.nodes);
  if (m.key) el.dataset.key = m.key;
  else delete el.dataset.key;
  return m;
}

/**
 * A push button.
 * @param {import('../core/lifecycle.js').Scope} scope
 * @param {string} label "&OK"-style label
 * @param {() => void} onClick
 * @param {{ className?: string, help?: string, name?: string }} [options]
 */
export function button(scope, label, onClick, { className = '', help, name } = {}) {
  const el = h('button', { class: `nf-btn ${className}`.trim(), type: 'button' });
  setLabel(el, label);
  if (help) el.dataset.help = help;
  if (name) el.dataset.name = name;
  scope.on(el, 'click', () => {
    if (!el.disabled) onClick();
  });
  return el;
}

/**
 * A checkbox with its label. The dotted focus rectangle is drawn around the label text, as on Sera Workserver 2002.
 * @param {import('../core/lifecycle.js').Scope} scope
 * @param {string} label
 * @param {(checked: boolean) => void} onChange
 * @param {{ help?: string, name?: string }} [options]
 */
export function checkbox(scope, label, onChange, { help, name } = {}) {
  const input = h('input', { type: 'checkbox' });
  const text = h('span', { class: 'nf-label' });
  const m = setLabel(text, label);
  const el = h('label', { class: 'nf-check' }, input, text);
  if (m.key) input.dataset.key = m.key;
  if (help) el.dataset.help = help;
  if (name) input.dataset.name = name;
  scope.on(input, 'change', () => onChange(input.checked));
  return { el, input };
}

/**
 * A radio button with its label.
 * @param {import('../core/lifecycle.js').Scope} scope
 * @param {string} group radio group name
 * @param {string} label
 * @param {() => void} onSelect
 * @param {{ help?: string, name?: string }} [options]
 */
export function radio(scope, group, label, onSelect, { help, name } = {}) {
  const input = h('input', { type: 'radio', name: group });
  const text = h('span', { class: 'nf-label' });
  const m = setLabel(text, label);
  const el = h('label', { class: 'nf-check nf-radio' }, input, text);
  if (m.key) input.dataset.key = m.key;
  if (help) el.dataset.help = help;
  if (name) input.dataset.name = name;
  scope.on(input, 'change', () => {
    if (input.checked) onSelect();
  });
  return { el, input };
}

/** An etched group box with its caption breaking the top line. */
export function groupBox(title, ...children) {
  return h('fieldset', { class: 'nf-group' }, h('legend', { text: title }), ...children);
}

/** A "Label:   value" row; returns the value element so the caller can update it. */
export function field(label, { help, name } = {}) {
  const value = h('span', { class: 'nf-value' });
  if (name) value.dataset.name = name;
  const row = h('div', { class: 'nf-field', ...(help ? { dataset: { help } } : {}) }, h('span', { class: 'nf-field-label', text: label }), value);
  return { row, value };
}

/**
 * Sera Workserver 2002 default-button behaviour: the focused push button is the default (black outline, answers Enter);
 * when focus is anywhere else, `fallback` (OK, Yes) is.
 * @param {import('../core/lifecycle.js').Scope} scope
 * @param {HTMLElement} root
 * @param {HTMLButtonElement} fallback
 */
export function trackDefaultButton(scope, root, fallback) {
  const update = () => {
    const active = root.ownerDocument.activeElement;
    const current = active instanceof HTMLButtonElement && active.classList.contains('nf-btn') && root.contains(active) ? active : fallback;
    for (const b of root.querySelectorAll('.nf-btn.nf-default')) if (b !== current) b.classList.remove('nf-default');
    current.classList.add('nf-default');
  };
  scope.on(root, 'focusin', update);
  scope.on(root, 'focusout', () => queueMicrotask(update));
  update();
  return update;
}

/** Set text only when it changed (keeps text selection and avoids layout work on the 1 s tick). */
export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
