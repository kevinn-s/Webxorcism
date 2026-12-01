import { h, uid } from '../core/dom.js';
import { parseLocalInputValue, toLocalInputValue } from '../core/format.js';
import { DEFAULT_OPTIONS, PAGE_SIZES } from '../core/options.js';
import { PRESETS, validateCustomRange } from '../core/time-range.js';
import { SERVICE_LABELS, SERVICE_NAMES } from '../services/contracts.js';

export const PRODUCT_NAME = 'CENTAURY SENTINEL';
export const PRODUCT_VERSION = '0.1.0';

export const SHORTCUTS = Object.freeze([
  { keys: 'Ctrl+Enter', action: 'Run the search (in the search box)' },
  { keys: 'Arrow Up / Down', action: 'Move between views, tabs and table rows' },
  { keys: 'Home / End', action: 'First / last tab or table row' },
  { keys: 'Enter', action: 'Open the selected table row' },
  { keys: 'Escape', action: 'Close a menu or dialog' },
  { keys: 'F5', action: 'Refresh the current view' }
]);

/**
 * Modal dialogs, all built on the Win98 window manager (`sys.wm.create` with `modal: true`),
 * so they stack, focus-trap and close like every other dialog on the desktop.
 *
 * @param {{
 *   sys: any,
 *   scope: import('../core/lifecycle.js').Scope,
 *   options: { get(): any, set(patch: any): any, reset(): any },
 *   services: import('../services/contracts.js').Services
 * }} config
 */
export function createDialogs({ sys, scope, options, services }) {
  /** @type {Set<{ close: (value?: any) => void }>} */
  const open = new Set();
  scope.add(() => {
    for (const dialog of [...open]) dialog.close(undefined);
  });

  /**
   * @param {{ title: string, width?: number, height?: number, build: (api: { body: HTMLElement, scope: import('../core/lifecycle.js').Scope, close: (value?: any) => void }) => void }} config
   * @returns {Promise<any>}
   */
  function openModal({ title, width = 360, height = 220, build }) {
    return new Promise(resolve => {
      if (scope.disposed) return resolve(undefined);
      const win = sys.wm.create({ title, icon: 'sentinel', width, height, resizable: false, modal: true, taskbar: false });
      const dialogScope = scope.child();
      let settled = false;
      const api = {
        body: win.body,
        scope: dialogScope,
        close(value) {
          if (settled) return;
          settled = true;
          open.delete(api);
          resolve(value);
          sys.wm.close(win, { force: true });
        }
      };
      win.addCleanup(() => {
        dialogScope.dispose();
        open.delete(api);
        if (!settled) {
          settled = true;
          resolve(undefined);
        }
      });
      win.body.classList.add('dialog-body', 'sentinel-dialog');
      dialogScope.on(win.el, 'keydown', event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          api.close(undefined);
        }
      });
      open.add(api);
      build(api);
      win.body.querySelector('input:not([type=hidden]), select, textarea, button')?.focus();
    });
  }

  const buttons = (...items) => h('div', { class: 'dialog-buttons' }, ...items);
  const button = (text, props = {}) => h('button', { type: 'button', class: 'win-button', text, ...props });
  const field = (label, control, hint) => {
    const id = control.id || (control.id = uid('dlg'));
    return h('div', { class: 'sentinel-form-row' }, h('label', { for: id, text: label }), control, hint ? h('span', { class: 'sentinel-hint', text: hint }) : null);
  };

  return {
    /** Product information and the live state of each service. */
    about() {
      return openModal({
        title: `About ${PRODUCT_NAME}`,
        width: 400,
        height: 300,
        build({ body, scope: s, close }) {
          const ok = button('OK');
          s.on(ok, 'click', () => close());
          body.append(
            h(
              'div',
              { class: 'sentinel-about' },
              h('span', { class: 'sentinel-about-icon', innerHTML: sys.icon('sentinel', 32) }),
              h(
                'div',
                { class: 'sentinel-about-text' },
                h('strong', { text: PRODUCT_NAME }),
                h('span', { text: `Version ${PRODUCT_VERSION} (interface build)` }),
                h('span', { text: 'Security event search, alerts and incident timelines.' })
              )
            ),
            h(
              'table',
              { class: 'sentinel-kv' },
              h('caption', { class: 'sentinel-sr', text: 'Service status' }),
              h('tbody', {}, ...SERVICE_NAMES.map(name => h('tr', {}, h('th', { scope: 'row', text: SERVICE_LABELS[name] }), h('td', { text: services[name].status().message }))))
            ),
            buttons(ok)
          );
        }
      });
    },

    shortcuts() {
      return openModal({
        title: 'Keyboard Shortcuts',
        width: 400,
        height: 280,
        build({ body, scope: s, close }) {
          const ok = button('OK');
          s.on(ok, 'click', () => close());
          body.append(
            h(
              'table',
              { class: 'sentinel-kv' },
              h('caption', { class: 'sentinel-sr', text: 'Keyboard shortcuts' }),
              h('tbody', {}, ...SHORTCUTS.map(s => h('tr', {}, h('th', { scope: 'row', text: s.keys }), h('td', { text: s.action }))))
            ),
            buttons(ok)
          );
        }
      });
    },

    /** Preferences form. Changes apply on OK only. Resolves to true when applied. */
    preferences() {
      return openModal({
        title: 'Options',
        width: 380,
        height: 330,
        build({ body, scope: s, close }) {
          const current = options.get();
          const density = h('select', { class: 'sentinel-select' }, h('option', { value: 'normal', text: 'Normal' }), h('option', { value: 'compact', text: 'Compact' }));
          const zone = h('select', { class: 'sentinel-select' }, h('option', { value: 'local', text: 'Local time' }), h('option', { value: 'utc', text: 'UTC' }));
          const size = h('select', { class: 'sentinel-select' }, ...PAGE_SIZES.map(n => h('option', { value: String(n), text: String(n) })));
          const range = h('select', { class: 'sentinel-select' }, ...PRESETS.map(p => h('option', { value: p.id, text: p.label })));
          const wrap = h('input', { type: 'checkbox', id: uid('dlg') });
          const fill = values => {
            density.value = values.density;
            zone.value = values.timezone;
            size.value = String(values.pageSize);
            range.value = values.defaultRange.preset === 'custom' ? DEFAULT_OPTIONS.defaultRange.preset : values.defaultRange.preset;
            wrap.checked = values.wrapRaw;
          };
          fill(current);
          const ok = button('OK');
          const cancel = button('Cancel');
          const reset = button('Defaults');
          s.on(ok, 'click', () => {
            options.set({ density: density.value, timezone: zone.value, pageSize: Number(size.value), defaultRange: { preset: range.value }, wrapRaw: wrap.checked });
            close(true);
          });
          s.on(cancel, 'click', () => close(false));
          s.on(reset, 'click', () => fill(DEFAULT_OPTIONS));
          body.append(
            h(
              'div',
              { class: 'sentinel-form' },
              field('Table density', density),
              field('Time zone', zone),
              field('Rows per page', size),
              field('Default time range', range, 'Used by new windows.'),
              h('div', { class: 'sentinel-form-row is-inline' }, wrap, h('label', { for: wrap.id, text: 'Wrap long events in tables' }))
            ),
            buttons(ok, cancel, reset)
          );
        }
      });
    },

    /**
     * Ask for an absolute time range. Resolves to a range spec, or undefined when cancelled.
     * @param {{ earliest?: number, latest?: number }} initial
     */
    customRange(initial) {
      return openModal({
        title: 'Custom Time Range',
        width: 360,
        height: 230,
        build({ body, scope: s, close }) {
          const now = Date.now();
          const earliest = h('input', { type: 'datetime-local', class: 'sentinel-input', value: toLocalInputValue(initial?.earliest ?? now - 24 * 3600_000) });
          const latest = h('input', { type: 'datetime-local', class: 'sentinel-input', value: toLocalInputValue(initial?.latest ?? now) });
          const error = h('p', { class: 'sentinel-field-error', role: 'alert', hidden: true });
          const ok = button('OK');
          const cancel = button('Cancel');
          const submit = () => {
            const result = validateCustomRange(parseLocalInputValue(earliest.value), parseLocalInputValue(latest.value));
            if (!result.ok) {
              error.hidden = false;
              error.textContent = result.message;
              (result.field === 'earliest' ? earliest : latest).focus();
              return;
            }
            close(result.spec);
          };
          s.on(ok, 'click', submit);
          s.on(cancel, 'click', () => close(undefined));
          for (const input of [earliest, latest]) {
            s.on(input, 'keydown', event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            });
          }
          body.append(h('div', { class: 'sentinel-form' }, field('Earliest', earliest), field('Latest', latest), error), buttons(ok, cancel));
        }
      });
    },

    /**
     * Form for a new data source. The available types come from the service. With none, it says so.
     * Resolves to true when the service accepted the new data source.
     */
    addDataSource() {
      return openModal({
        title: 'Add Data Source',
        width: 400,
        height: 310,
        build({ body, scope: s, close }) {
          const service = services.dataSources;
          const types = service.types();
          if (!types.length) {
            const ok = button('Close');
            s.on(ok, 'click', () => close(false));
            body.append(
              h('div', { class: 'sentinel-state is-compact', role: 'status' }, h('strong', { class: 'sentinel-state-title', text: 'No data source types available' }), h('span', { class: 'sentinel-state-message', text: service.status().message + ' Connector types appear here once the service provides them.' })),
              buttons(ok)
            );
            return;
          }
          const name = h('input', { type: 'text', class: 'sentinel-input', maxLength: 60, required: true, autocomplete: 'off' });
          const type = h('select', { class: 'sentinel-select' }, ...types.map(t => h('option', { value: t.id, text: t.label })));
          const description = h('textarea', { class: 'sentinel-input', rows: 3, maxLength: 200 });
          const hint = h('span', { class: 'sentinel-hint' });
          const error = h('p', { class: 'sentinel-field-error', role: 'alert', hidden: true });
          const ok = button('Add');
          const cancel = button('Cancel');
          const paintHint = () => {
            hint.textContent = types.find(t => t.id === type.value)?.description ?? '';
          };
          paintHint();
          s.on(type, 'change', paintHint);
          s.on(cancel, 'click', () => close(false));
          const submit = async () => {
            const value = name.value.trim();
            if (!value) {
              error.hidden = false;
              error.textContent = 'Enter a name for the data source.';
              name.focus();
              return;
            }
            error.hidden = true;
            ok.disabled = true;
            const outcome = await service.add({ name: value, type: type.value, description: description.value.trim() });
            if (s.disposed) return;
            ok.disabled = false;
            if (outcome.ok) close(true);
            else {
              error.hidden = false;
              error.textContent = outcome.message;
            }
          };
          s.on(ok, 'click', submit);
          s.on(name, 'keydown', event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          });
          body.append(h('div', { class: 'sentinel-form' }, field('Name', name), field('Type', type), hint, field('Description', description), error), buttons(ok, cancel));
        }
      });
    },

    /** Yes/no question using the standard Win98 message box. Resolves to true when confirmed. */
    async confirm({ title, message, confirmLabel = 'OK' }) {
      if (scope.disposed) return false;
      const answer = await sys.dialog({ title, message, icon: 'warning', buttons: [{ label: confirmLabel, value: 'yes' }, { label: 'Cancel', value: 'no' }] });
      return answer === 'yes';
    },

    /** Plain message box. */
    async message({ title = PRODUCT_NAME, message, icon = 'info' }) {
      if (scope.disposed) return;
      await sys.dialog({ title, message, icon });
    }
  };
}
