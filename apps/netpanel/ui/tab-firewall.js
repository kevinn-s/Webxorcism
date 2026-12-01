import { h } from '../core/dom.js';
import { setFirewallField } from '../core/draft.js';
import { checkbox, radio, setText } from './controls.js';
import { ICONS } from './icons.js';

/**
 * Tab 2, "Firewall": status area plus On / Off and "Don't allow exceptions". The radios and the checkbox are
 * staged (Apply / OK commit them). The status area shows the committed state, so it changes on Apply: it
 * reports what the firewall is doing now, not what the dialog would do.
 *
 * @param {import('../app/netpanel-window.js').SheetContext} ctx
 */
export function createFirewallTab(ctx) {
  const { scope } = ctx;
  const statusIcon = h('span', { class: 'nf-status-icon' });
  const statusText = h('p', { class: 'nf-status-text', dataset: { name: 'fw-status' } });
  const statusPanel = h('div', { class: 'nf-status', role: 'status', dataset: { help: 'Shows whether SeraOS Firewall is protecting this computer right now. Changes on this tab show here after you click Apply or OK.' } }, statusIcon, statusText);

  const on = radio(scope, 'nf-firewall', 'O&n (recommended)', () => ctx.stage(d => setFirewallField(d, 'on', true)), {
    name: 'fw-on',
    help: 'Blocks network connections to and from this computer, except for the items checked on the Exceptions tab.'
  });
  const onText = h('p', { class: 'nf-desc', text: 'This setting blocks all outside connections to and from this computer, except for those selected on the Exceptions tab.' });

  const noExceptions = checkbox(scope, "&Don't allow exceptions", checked => ctx.stage(d => setFirewallField(d, 'blockAllExceptions', checked)), {
    name: 'fw-block-all',
    help: 'Treats every exception as turned off, without changing the checkboxes on the Exceptions tab. Available only while the firewall is on.'
  });
  const noExceptionsText = h('p', { class: 'nf-desc', text: 'Select this when you connect to a network you do not trust. The Exceptions tab is ignored while this is selected.' });

  const off = radio(scope, 'nf-firewall', 'O&ff (not recommended)', () => ctx.stage(d => setFirewallField(d, 'on', false)), {
    name: 'fw-off',
    help: 'Turns SeraOS Firewall off. All network connections are allowed.'
  });
  const offText = h('p', { class: 'nf-desc', text: 'Avoid using this setting. Turning off SeraOS Firewall may make this computer more vulnerable to viruses and intruders.' });

  const optionBlock = h('div', { class: 'nf-indent' }, noExceptions.el, h('div', { class: 'nf-indent-text' }, noExceptionsText));
  const panel = h(
    'div',
    { class: 'nf-page nf-page-firewall' },
    statusPanel,
    h('div', { class: 'nf-option' }, on.el, h('div', { class: 'nf-option-body' }, onText, optionBlock)),
    h('div', { class: 'nf-option' }, off.el, h('div', { class: 'nf-option-body' }, offText))
  );

  /** @param {import('../core/net-model.js').NetState} state @param {ReturnType<typeof import('../core/draft.js').draftView>} view */
  function render(state, view) {
    const committedOn = state.firewall.on;
    if (statusPanel.dataset.on !== String(committedOn)) {
      statusPanel.dataset.on = String(committedOn);
      statusPanel.classList.toggle('is-off', !committedOn);
      statusIcon.innerHTML = committedOn ? ICONS.shieldOn() : ICONS.firewallOff();
    }
    setText(statusText, committedOn ? 'SeraOS Firewall is helping protect your computer.' : 'SeraOS Firewall is turned off. Your computer is at risk.');

    on.input.checked = view.firewall.on;
    off.input.checked = !view.firewall.on;
    noExceptions.input.checked = view.firewall.blockAllExceptions;
    noExceptions.input.disabled = !view.firewall.on;
    noExceptions.el.classList.toggle('is-disabled', !view.firewall.on);
    noExceptionsText.classList.toggle('is-disabled', !view.firewall.on);
  }

  return { id: 'firewall', label: 'Firewall', panel, render };
}
