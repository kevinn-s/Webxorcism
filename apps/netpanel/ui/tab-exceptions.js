import { h, uid } from '../core/dom.js';
import { deleteRule, setFirewallField, setRuleEnabled } from '../core/draft.js';
import { button, checkbox, setText } from './controls.js';
import { BACKDOOR_RULES } from '../../story/index.js';
import { confirmDelete, showRuleProperties } from './dialogs.js';

const COLUMNS = [
  { key: 'enabled', label: 'Enabled' },
  { key: 'name', label: 'Name' },
  { key: 'port', label: 'Port' },
  { key: 'protocol', label: 'Protocol' },
  { key: 'direction', label: 'Direction' }
];

/**
 * Tab 3, "Exceptions": the rule list, Delete, Properties and the block-notification checkbox. Every edit here
 * is staged. Built-in rules can be unchecked but not deleted; custom rules can be unchecked or deleted.
 * Players never add rules, so there is no Add Program / Add Port.
 *
 * @param {import('../app/netpanel-window.js').SheetContext} ctx
 */
export function createExceptionsTab(ctx) {
  const { scope, sys } = ctx;
  /** @type {string | null} */
  let selectedId = null;
  /** @type {import('../core/net-model.js').FirewallRule[]} */
  let rules = [];
  let order = '';
  /** @type {Map<string, { tr: HTMLTableRowElement, input: HTMLInputElement, cells: HTMLElement[] }>} */
  const rows = new Map();

  const intro = h('p', { class: 'nf-intro', text: 'SeraOS Firewall blocks network connections except for the programs and services selected below. Checked items are allowed through the firewall.' });
  const notice = h('p', { class: 'nf-notice', dataset: { name: 'exceptions-notice' } });

  const table = h('table', { class: 'nf-table', role: 'grid', tabIndex: 0, 'aria-label': 'Programs and Services', dataset: { name: 'rules' } });
  const head = h('tr', {}, COLUMNS.map(c => h('th', { class: `nf-col-${c.key}`, scope: 'col', text: c.label })));
  const body = h('tbody');
  table.append(h('thead', {}, head), body);
  // The bevel sits on the outer box so rows scrolling inside never paint over it.
  const list = h(
    'div',
    { class: 'nf-list', dataset: { help: 'Each checked item is allowed through SeraOS Firewall on its port and direction. Clear a checkbox to block it. Select an item and use the buttons below for more.' } },
    h('div', { class: 'nf-list-scroll' }, table)
  );
  const empty = h('tr', { class: 'nf-empty' }, h('td', { colSpan: COLUMNS.length, text: 'There are no exceptions. All other connections are blocked while the firewall is on.' }));

  const del = button(scope, '&Delete', () => removeSelected(), { name: 'delete', help: 'Removes the selected custom exception after you confirm. Built-in exceptions cannot be deleted; clear their checkbox instead.' });
  const props = button(scope, 'P&roperties', () => openProperties(), { name: 'properties', help: 'Shows the details of the selected exception: port, protocol, direction, program and description.' });
  const notify = checkbox(scope, 'Display a &notification when SeraOS Firewall blocks a program', checked => ctx.stage(d => setFirewallField(d, 'notifyOnBlock', checked)), {
    name: 'notify',
    help: 'Shows a message when SeraOS Firewall stops a program from using the network.'
  });

  const panel = h(
    'div',
    { class: 'nf-page nf-page-exceptions' },
    intro,
    notice,
    h('div', { class: 'nf-list-label', text: 'Programs and Services:' }),
    list,
    h('div', { class: 'nf-actions' }, del, props),
    notify.el
  );

  const selectedRule = () => rules.find(r => r.id === selectedId) ?? null;

  function select(id, { scroll = true } = {}) {
    selectedId = id;
    for (const [rowId, row] of rows) {
      const on = rowId === id;
      row.tr.classList.toggle('is-selected', on);
      row.tr.setAttribute('aria-selected', String(on));
    }
    if (id && rows.has(id)) {
      table.setAttribute('aria-activedescendant', rows.get(id).tr.id);
      if (scroll) rows.get(id).tr.scrollIntoView({ block: 'nearest' });
    } else table.removeAttribute('aria-activedescendant');
    updateButtons();
  }

  function updateButtons() {
    const rule = selectedRule();
    del.disabled = !rule || rule.isBuiltIn;
    props.disabled = !rule;
  }

  function toggle(id, enabled) {
    ctx.stage(d => setRuleEnabled(d, id, enabled));
  }

  async function removeSelected() {
    const rule = selectedRule();
    if (!rule || rule.isBuiltIn) return;
    const yes = await confirmDelete(sys, rule);
    if (!yes || ctx.closed) return;
    const index = rules.findIndex(r => r.id === rule.id);
    const neighbour = rules[index + 1] ?? rules[index - 1] ?? null;
    ctx.stage(d => deleteRule(d, ctx.store.getState(), rule.id));
    select(neighbour && neighbour.id !== rule.id ? neighbour.id : null);
    table.focus({ preventScroll: true });
  }

  async function openProperties() {
    const rule = selectedRule();
    if (!rule) return;
    // Looking at what a rule allows is how the player finds the backdoor ports (a recorded discovery, stage2 task 10).
    const backdoor = BACKDOOR_RULES.find(r => r.id === rule.id);
    if (backdoor) sys.game?.dispatch?.({ t: 'discover', id: backdoor.discovery, via: 'netpanel:properties' });
    await showRuleProperties(sys, rule);
    if (!ctx.closed) table.focus({ preventScroll: true });
  }

  function buildRow(rule) {
    const input = h('input', { type: 'checkbox', tabIndex: -1, 'aria-label': `Allow ${rule.name}` });
    const tr = h('tr', { id: uid('nf-rule'), role: 'row', 'aria-selected': 'false', dataset: { id: rule.id } });
    const cells = [h('td', { class: 'nf-col-enabled' }, input), h('td', { class: 'nf-col-name' }), h('td', { class: 'nf-col-port' }), h('td', { class: 'nf-col-protocol' }), h('td', { class: 'nf-col-direction' })];
    tr.append(...cells);
    scope.on(tr, 'pointerdown', () => select(rule.id, { scroll: false }));
    scope.on(tr, 'dblclick', event => {
      if (event.target !== input) openProperties();
    });
    scope.on(input, 'change', () => toggle(rule.id, input.checked));
    return { tr, input, cells };
  }

  scope.on(table, 'keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = rules.findIndex(r => r.id === selectedId);
    let next = -1;
    if (event.key === 'ArrowDown') next = Math.min(rules.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index === -1 ? 0 : index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = rules.length - 1;
    else if (event.key === ' ' && index !== -1) {
      event.preventDefault();
      toggle(rules[index].id, !rules[index].enabled);
      return;
    } else if (event.key === 'Delete') {
      event.preventDefault();
      removeSelected();
      return;
    } else return;
    event.preventDefault();
    if (next >= 0 && rules[next]) select(rules[next].id);
  });
  scope.on(table, 'focus', () => {
    if (!selectedId && rules.length) select(rules[0].id);
  });

  /** @param {import('../core/net-model.js').NetState} _state @param {ReturnType<typeof import('../core/draft.js').draftView>} view */
  function render(_state, view) {
    rules = view.rules;
    const ids = rules.map(r => r.id).join('\n');
    if (ids !== order) {
      order = ids;
      for (const id of [...rows.keys()]) if (!rules.some(r => r.id === id)) rows.delete(id);
      for (const rule of rules) if (!rows.has(rule.id)) rows.set(rule.id, buildRow(rule));
      body.replaceChildren(...(rules.length ? rules.map(r => rows.get(r.id).tr) : [empty]));
      if (selectedId && !rows.has(selectedId)) selectedId = null;
    }
    for (const rule of rules) {
      const row = rows.get(rule.id);
      row.input.checked = rule.enabled;
      setText(row.cells[1], rule.name);
      setText(row.cells[2], String(rule.port));
      setText(row.cells[3], rule.protocol);
      setText(row.cells[4], rule.direction);
      row.tr.dataset.builtin = String(rule.isBuiltIn);
    }
    select(selectedId, { scroll: false });

    const fw = view.firewall;
    const message = !fw.on
      ? 'SeraOS Firewall is off. These exceptions take effect when it is turned on.'
      : fw.blockAllExceptions
        ? "Don't allow exceptions is selected on the Firewall tab, so no exception is in effect."
        : '';
    setText(notice, message);
    notice.classList.toggle('is-empty', !message);
    notify.input.checked = fw.notifyOnBlock;
  }

  return { id: 'exceptions', label: 'Exceptions', panel, render, focusTarget: table };
}
