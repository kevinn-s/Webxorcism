import { h, setChildren } from '../../core/dom.js';

/**
 * Empty / loading / error block. Every data surface in the app uses this, so each one has all three states.
 * @param {{ scope?: import('../../core/lifecycle.js').Scope, compact?: boolean }} [config]
 */
export function createStateBlock({ scope, compact = false } = {}) {
  const el = h('div', { class: `sentinel-state${compact ? ' is-compact' : ''}`, hidden: true });
  /** @type {null | (() => void)} */
  let onAction = null;

  scope?.on(el, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.closest('button[data-state-action]')) onAction?.();
  });

  return {
    el,
    /**
     * @param {'empty' | 'loading' | 'error'} kind
     * @param {{ title?: string, message?: string, action?: { label: string, onClick: () => void } }} [info]
     */
    show(kind, info = {}) {
      el.hidden = false;
      el.dataset.kind = kind;
      el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
      el.setAttribute('aria-busy', kind === 'loading' ? 'true' : 'false');
      onAction = info.action?.onClick ?? null;
      const title = info.title ?? (kind === 'loading' ? 'Loading' : kind === 'error' ? 'Something went wrong' : 'Nothing to show');
      setChildren(
        el,
        kind === 'loading' ? h('span', { class: 'sentinel-state-spinner', 'aria-hidden': 'true' }) : null,
        h('strong', { class: 'sentinel-state-title', text: title }),
        info.message ? h('span', { class: 'sentinel-state-message', text: info.message }) : null,
        info.action ? h('button', { type: 'button', class: 'win-button', 'data-state-action': '', text: info.action.label }) : null
      );
    },
    hide() {
      el.hidden = true;
      onAction = null;
      el.replaceChildren();
    },
    get visible() {
      return !el.hidden;
    }
  };
}
