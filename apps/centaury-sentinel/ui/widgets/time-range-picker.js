import { h, uid } from '../../core/dom.js';
import { DEFAULT_RANGE, PRESETS, describeRange, normalizeRange } from '../../core/time-range.js';

/**
 * Time-range selector: presets plus a custom range dialog. Reads and writes a shared value store,
 * so every picker in the window shows the same range.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   store: { get(): any, set(v: any): void, subscribe(fn: (v: any) => void): () => void },
 *   options: { get(): any },
 *   dialogs: { customRange(initial: any): Promise<any> },
 *   label?: string
 * }} config
 */
export function createTimeRangePicker({ scope, store, options, dialogs, label = 'Time range' }) {
  const id = uid('range');
  const select = h('select', { id, class: 'sentinel-select' });
  const el = h('div', { class: 'sentinel-range' }, h('label', { for: id, text: label }), select);

  function paint() {
    const spec = normalizeRange(store.get());
    select.replaceChildren(
      ...PRESETS.map(p => h('option', { value: p.id, text: p.label })),
      ...(spec.preset === 'custom' ? [h('option', { value: 'current', text: describeRange(spec, options.get().timezone) })] : []),
      h('option', { value: 'custom', text: 'Custom range...' })
    );
    select.value = spec.preset === 'custom' ? 'current' : spec.preset;
  }

  scope.on(select, 'change', async () => {
    const value = select.value;
    if (value === 'current') return;
    if (value === 'custom') {
      const spec = normalizeRange(store.get());
      const now = Date.now();
      const result = await dialogs.customRange(spec.preset === 'custom' ? spec : { preset: 'custom', earliest: now - 24 * 3600_000, latest: now });
      if (scope.disposed) return;
      if (result) store.set(result);
      else paint();
      return;
    }
    store.set(PRESETS.some(p => p.id === value) ? { preset: value } : { ...DEFAULT_RANGE });
  });

  scope.add(store.subscribe(paint));
  scope.add(options.subscribe?.(paint) ?? (() => {}));
  paint();

  return { el, select, refresh: paint };
}
