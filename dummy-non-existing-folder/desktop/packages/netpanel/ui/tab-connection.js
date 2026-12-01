import { h } from '../core/dom.js';
import { connectionSummary, formatCount, LOOPBACK } from '../core/net-model.js';
import { button, field, groupBox, setLabel, setText } from './controls.js';
import { ICONS } from './icons.js';

/**
 * Tab 1, "Connection": the adapter's status, the loopback note, packet activity, the physical cable and the
 * Disable / Enable button. Everything here reads the store directly; nothing on this tab is staged, and
 * Disable / Enable acts at once.
 *
 * @param {import('../app/netpanel-window.js').SheetContext} ctx
 */
export function createConnectionTab(ctx) {
  const { scope, store } = ctx;
  const status = field('Status:', { help: 'Shows whether the computer is connected to the network.', name: 'status' });
  const duration = field('Duration:', { help: 'How long the connection has been up (hours:minutes:seconds).', name: 'duration' });
  const speed = field('Speed:', { help: 'The speed the network adapter negotiated with the network.', name: 'speed' });
  const ip = field('IP Address:', { help: 'The address other computers use to reach this one. Not available while the adapter is disabled or the cable is unplugged.', name: 'ip' });

  const loopback = h(
    'div',
    { class: 'nf-note', dataset: { help: 'The loopback address is internal to this computer. Programs on this computer, such as the local web server, can still reach each other through it.', name: 'loopback' } },
    h('span', { class: 'nf-note-icon', innerHTML: ICONS.info() }),
    h('span', { text: `Loopback (${LOOPBACK.ip} / localhost) remains active when external network access is disabled.` })
  );

  const sent = h('span', { class: 'nf-count', dataset: { name: 'sent' } });
  const received = h('span', { class: 'nf-count', dataset: { name: 'received' } });
  const activityIcon = h('span', { class: 'nf-activity-icon', innerHTML: ICONS.activity() });
  const activity = groupBox(
    'Activity',
    h(
      'div',
      { class: 'nf-activity', dataset: { help: 'Packets this computer has sent to and received from the network through the adapter. Loopback traffic is not counted.' } },
      h('span', { class: 'nf-activity-head nf-sent-head' }, h('span', { text: 'Sent' }), h('span', { class: 'nf-activity-line' })),
      activityIcon,
      h('span', { class: 'nf-activity-head nf-recv-head' }, h('span', { class: 'nf-activity-line' }), h('span', { text: 'Received' })),
      h('span', { class: 'nf-field-label nf-packets-label', text: 'Packets:' }),
      sent,
      h('span', { class: 'nf-activity-sep' }),
      received
    )
  );

  const cableIcon = h('span', { class: 'nf-cable-icon' });
  const cableText = h('span', { class: 'nf-cable-text', dataset: { name: 'cable' } });
  const link = groupBox(
    'Physical link',
    h('div', { class: 'nf-cable', dataset: { help: 'Reported by the network adapter hardware. To change it, plug the cable in or pull it out at the computer. This panel cannot change it.' } }, cableIcon, cableText)
  );

  const toggle = button(scope, '&Disable', () => store.setAdapterEnabled(!store.getState().adapter.enabled), {
    name: 'toggle-adapter',
    help: 'Disable turns off the external network adapter immediately, isolating this computer from the network. Programs on this computer keep running, and loopback (localhost) still works. Enable turns it back on.'
  });

  const panel = h(
    'div',
    { class: 'nf-page nf-page-connection' },
    groupBox('Connection', status.row, duration.row, speed.row, ip.row),
    loopback,
    activity,
    link,
    h('div', { class: 'nf-actions' }, toggle)
  );

  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let last = { sent: -1, received: -1 };
  /** @type {Record<string, ReturnType<typeof setTimeout>>} */
  const timers = {};
  scope.add(() => Object.values(timers).forEach(clearTimeout));
  /** Light a screen of the activity icon for a moment when its counter moves (a real event, not a loop). */
  function blink(className) {
    if (reduceMotion?.matches) return;
    activityIcon.classList.add(className);
    clearTimeout(timers[className]);
    timers[className] = setTimeout(() => activityIcon.classList.remove(className), 300);
  }

  /** @param {import('../core/net-model.js').NetState} state @param {unknown} _view @param {number} now */
  function render(state, _view, now) {
    const summary = connectionSummary(state, now);
    setText(status.value, summary.statusText);
    setText(duration.value, summary.duration);
    setText(speed.value, summary.speed);
    setText(ip.value, summary.ip);
    panel.dataset.status = summary.status;

    const { packetsSent, packetsReceived } = state.adapter;
    if (last.sent >= 0 && packetsSent > last.sent) blink('is-sending');
    if (last.received >= 0 && packetsReceived > last.received) blink('is-receiving');
    last = { sent: packetsSent, received: packetsReceived };
    setText(sent, formatCount(packetsSent));
    setText(received, formatCount(packetsReceived));

    const plugged = state.link.plugged;
    if (cableIcon.dataset.plugged !== String(plugged)) {
      cableIcon.innerHTML = ICONS.cable(plugged);
      cableIcon.dataset.plugged = String(plugged);
    }
    setText(cableText, plugged ? 'Network cable connected' : 'Network cable unplugged');

    const label = state.adapter.enabled ? '&Disable' : '&Enable';
    if (toggle.dataset.label !== label) {
      setLabel(toggle, label);
      toggle.dataset.label = label;
    }
  }

  return { id: 'connection', label: 'Connection', panel, render, ticks: true };
}
