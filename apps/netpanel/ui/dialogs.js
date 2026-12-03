import { h } from '../core/dom.js';
import { Scope } from '../core/lifecycle.js';
import { button, field, trackDefaultButton } from './controls.js';
import { ICON_16, ICONS } from './icons.js';

/**
 * Small modal dialogs owned by the property sheet: the delete confirmation and the read-only rule properties.
 * They are built on the desktop's window manager (modal, no taskbar button, only the Close title button) with
 * this package's own controls, so they share the sheet's Sera Workserver 2002 styling and icons.
 */

/**
 * @param {any} sys
 * @param {{ title: string, width: number, className: string }} options
 */
function modal(sys, { title, width, className }) {
  const win = sys.wm.create({ title, icon: ICON_16, width, height: 140, resizable: false, modal: true, taskbar: false });
  win.el.classList.add('nf-window', 'nf-dialog-window');
  const scope = new Scope();
  win.addCleanup(() => scope.dispose());
  const root = h('div', { class: `nf nf-dialog ${className}` });
  win.body.append(root);
  /** Fit the window height to its content once it is laid out. */
  const fit = () =>
    requestAnimationFrame(() => {
      if (win.closed) return;
      const chrome = win.el.offsetHeight - win.body.offsetHeight;
      win.rect.height = Math.min(sys.wm.bounds().height, root.scrollHeight + chrome);
      win.rect.y = Math.max(0, Math.min(win.rect.y, sys.wm.bounds().height - win.rect.height));
      sys.wm.applyRect(win);
    });
  return { win, scope, root, fit };
}

/**
 * "Are you sure?" before a custom rule is deleted. Yes is the default button; Escape, No and the Close button
 * all answer no.
 * @param {any} sys
 * @param {import('../core/net-model.js').FirewallRule} rule
 * @returns {Promise<boolean>}
 */
export function confirmDelete(sys, rule) {
  return new Promise(resolve => {
    const { win, scope, root, fit } = modal(sys, { title: 'Confirm Exception Delete', width: 360, className: 'nf-confirm' });
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      resolve(value);
      sys.wm.close(win, { force: true });
    };
    const yes = button(scope, '&Yes', () => finish(true), { className: 'nf-default', name: 'yes' });
    const no = button(scope, '&No', () => finish(false), { name: 'no' });
    root.append(
      h(
        'div',
        { class: 'nf-message' },
        h('span', { class: 'nf-message-icon', innerHTML: ICONS.question() }),
        h('p', {}, `Are you sure you want to delete the exception "${rule.name}" (${rule.port}/${rule.protocol})?`, h('br'), h('br'), 'It will no longer be allowed through SeraOS Firewall.')
      ),
      h('div', { class: 'nf-message-buttons' }, yes, no)
    );
    win.onBeforeClose = () => {
      finish(false);
      return true;
    };
    trackDefaultButton(scope, root, yes);
    keyboard(scope, win, root, () => finish(false));
    fit();
    queueMicrotask(() => yes.focus());
  });
}

/**
 * Read-only details of a rule. Replaces the Edit... button of the original dialog: players inspect rules,
 * they do not edit them.
 * @param {any} sys
 * @param {import('../core/net-model.js').FirewallRule} rule
 * @returns {Promise<void>}
 */
export function showRuleProperties(sys, rule) {
  return new Promise(resolve => {
    const { win, scope, root, fit } = modal(sys, { title: `${rule.name} Properties`, width: 330, className: 'nf-props' });
    const done = () => {
      resolve();
      sys.wm.close(win, { force: true });
    };
    const rows = [
      ['Name:', rule.name, 'name'],
      ['Type:', rule.isBuiltIn ? 'Built-in (cannot be deleted)' : 'Custom', 'type'],
      ['Port:', String(rule.port), 'port'],
      ['Protocol:', rule.protocol, 'protocol'],
      ['Direction:', rule.direction, 'direction']
    ].map(([label, value, name]) => {
      const f = field(label, { name });
      f.value.textContent = value;
      return f.row;
    });
    const readOnly = (label, value, name, tall = false) => {
      const box = h('div', { class: `nf-readonly${tall ? ' is-tall' : ''}`, tabIndex: 0, role: 'textbox', 'aria-readonly': 'true', 'aria-label': label.replace(':', ''), dataset: { name } });
      box.textContent = value || '(none)';
      return h('div', { class: 'nf-props-block' }, h('div', { class: 'nf-field-label', text: label }), box);
    };
    const ok = button(scope, 'OK', done, { className: 'nf-default', name: 'ok' });
    root.append(
      h('div', { class: 'nf-props-head' }, h('span', { innerHTML: ICONS.app32() }), h('strong', { text: rule.name })),
      h('hr', { class: 'nf-etched' }),
      ...rows,
      readOnly('Program:', rule.path, 'path'),
      readOnly('Description:', rule.description, 'description', true),
      h('div', { class: 'nf-message-buttons nf-props-buttons' }, ok)
    );
    win.onBeforeClose = () => {
      resolve();
      return true;
    };
    trackDefaultButton(scope, root, ok);
    keyboard(scope, win, root, done);
    fit();
    queueMicrotask(() => ok.focus());
  });
}

/** Escape cancels; Alt+letter presses the matching button; Enter on a non-button presses the default. */
function keyboard(scope, win, root, cancel) {
  scope.on(win.el, 'keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : '';
    if (event.altKey && key) {
      const target = root.querySelector(`button[data-key="${CSS.escape(key)}"]:not(:disabled)`);
      if (target) {
        event.preventDefault();
        target.click();
      }
      return;
    }
    if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      root.querySelector('.nf-default')?.click();
    }
  });
}
