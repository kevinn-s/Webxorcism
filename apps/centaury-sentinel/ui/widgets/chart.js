import { h, srOnly } from '../../core/dom.js';
import { formatCount } from '../../core/format.js';
import { createStateBlock } from './state-block.js';

/**
 * Chart panel drawn with plain HTML and CSS, so it scales with the window and needs no observer.
 * `column` draws one bar per point (time series); `bar` draws a labelled horizontal bar per point (rankings).
 * Without points it shows an empty state, never a placeholder shape.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   kind: 'column' | 'bar',
 *   label: string,
 *   emptyTitle: string,
 *   emptyMessage?: string
 * }} config
 */
export function createChart({ scope, kind, label, emptyTitle, emptyMessage = '' }) {
  const state = createStateBlock({ scope, compact: true });
  const plot = h('div', { class: `sentinel-chart-plot is-${kind}`, hidden: true });
  const el = h('figure', { class: 'sentinel-chart', 'aria-label': label }, plot, state.el);
  let currentKind = kind;

  /** @param {Array<{ label: string, value: number }>} points */
  function summary(points) {
    const total = points.reduce((sum, p) => sum + p.value, 0);
    return `${label}: ${points.length} ${points.length === 1 ? 'value' : 'values'}, total ${formatCount(total)}.`;
  }

  return {
    el,
    /**
     * @param {Array<{ label: string, value: number }>} points
     * @param {{ emptyTitle?: string, emptyMessage?: string, kind?: 'column' | 'bar' }} [options]
     */
    setData(points, options = {}) {
      const valid = (points || []).filter(p => p && Number.isFinite(p.value) && p.value >= 0);
      currentKind = options.kind ?? currentKind;
      if (!valid.length) {
        plot.hidden = true;
        plot.replaceChildren();
        state.show('empty', { title: options.emptyTitle ?? emptyTitle, message: options.emptyMessage ?? emptyMessage });
        return;
      }
      state.hide();
      plot.hidden = false;
      plot.className = `sentinel-chart-plot is-${currentKind}`;
      plot.setAttribute('role', 'img');
      plot.setAttribute('aria-label', summary(valid));
      const max = Math.max(...valid.map(p => p.value), 1);
      plot.replaceChildren();
      if (currentKind === 'column') {
        plot.append(
          h('span', { class: 'sentinel-chart-max', 'aria-hidden': 'true', text: formatCount(max) }),
          h(
            'div',
            { class: 'sentinel-columns', 'aria-hidden': 'true' },
            ...valid.map(p => h('span', { class: 'sentinel-column', style: `height:${Math.max(2, (p.value / max) * 100)}%`, title: `${p.label}: ${formatCount(p.value)}` }))
          ),
          h('div', { class: 'sentinel-chart-x', 'aria-hidden': 'true' }, h('span', { text: valid[0].label }), h('span', { text: valid[valid.length - 1].label })),
          srOnly(valid.map(p => `${p.label}: ${formatCount(p.value)}`).join('; '))
        );
      } else {
        plot.append(
          h(
            'ul',
            { class: 'sentinel-bars', 'aria-hidden': 'true' },
            ...valid.map(p =>
              h(
                'li',
                { class: 'sentinel-bar-row' },
                h('span', { class: 'sentinel-bar-label', text: p.label, title: p.label }),
                h('span', { class: 'sentinel-bar-track sunken' }, h('span', { class: 'sentinel-bar-fill', style: `width:${Math.max(1, (p.value / max) * 100)}%` })),
                h('span', { class: 'sentinel-bar-value', text: formatCount(p.value) })
              )
            )
          ),
          srOnly(valid.map(p => `${p.label}: ${formatCount(p.value)}`).join('; '))
        );
      }
    },
    /** @param {'loading' | 'error'} kind @param {{ title?: string, message?: string }} [info] */
    setState(kind, info = {}) {
      plot.hidden = true;
      plot.replaceChildren();
      state.show(kind, info);
    }
  };
}
