import { h, uid } from '../../core/dom.js';

/**
 * Collapsible panel with a real disclosure button (aria-expanded) as its heading.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   title: string,
 *   id?: string,
 *   collapsed?: boolean,
 *   collapsible?: boolean,
 *   onToggle?: (collapsed: boolean) => void,
 *   actions?: HTMLElement[]
 * }} config
 */
export function createPanel({ scope, title, id = uid('panel'), collapsed = false, collapsible = true, onToggle, actions = [] }) {
  const bodyId = `${id}-body`;
  const body = h('div', { class: 'sentinel-panel-body', id: bodyId });
  const toggle = collapsible
    ? h(
        'button',
        { type: 'button', class: 'sentinel-panel-toggle', 'aria-expanded': String(!collapsed), 'aria-controls': bodyId },
        h('span', { class: 'sentinel-twisty', 'aria-hidden': 'true' }),
        h('span', { text: title })
      )
    : h('span', { class: 'sentinel-panel-title', text: title });
  const head = h('h3', { class: 'sentinel-panel-head' }, toggle, actions.length ? h('span', { class: 'sentinel-panel-actions' }, ...actions) : null);
  const el = h('section', { class: 'sentinel-panel', 'data-panel': id, 'data-collapsed': String(collapsed) }, head, body);
  body.hidden = collapsed;

  function setCollapsed(next, { notify = true } = {}) {
    if (!collapsible) return;
    el.dataset.collapsed = String(next);
    body.hidden = next;
    toggle.setAttribute('aria-expanded', String(!next));
    if (notify) onToggle?.(next);
  }

  if (collapsible) scope.on(toggle, 'click', () => setCollapsed(el.dataset.collapsed !== 'true'));

  return {
    el,
    body,
    head,
    id,
    setCollapsed,
    isCollapsed: () => el.dataset.collapsed === 'true'
  };
}
