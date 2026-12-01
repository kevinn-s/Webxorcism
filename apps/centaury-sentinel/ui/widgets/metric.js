import { h, srOnly } from '../../core/dom.js';
import { NO_VALUE } from '../../core/format.js';

/**
 * Single-number panel. `setValue(null)` shows the no-value mark, which is not the same as zero.
 * @param {{ label: string }} config
 */
export function createMetric({ label }) {
  const value = h('span', { class: 'sentinel-metric-value' });
  const caption = h('span', { class: 'sentinel-metric-caption' });
  const el = h('div', { class: 'sentinel-metric sunken', role: 'group', 'aria-label': label }, h('span', { class: 'sentinel-metric-label', text: label }), value, caption);
  setValue(null, '');

  /** @param {string | number | null} next @param {string} [note] */
  function setValue(next, note = '') {
    value.replaceChildren();
    if (next === null || next === undefined) value.append(NO_VALUE, srOnly(' (not available)'));
    else value.append(String(next));
    caption.textContent = note;
  }

  return { el, setValue };
}
