import { h, uid } from '../../core/dom.js';

/**
 * Tab list following the ARIA tabs pattern: one tab stop, arrow keys move and activate, Home/End jump.
 * The caller owns the panels and shows the one whose id matches `selected`; use `panelId(id)` for aria-controls.
 * @param {{
 *   scope: import('../../core/lifecycle.js').Scope,
 *   label: string,
 *   tabs: Array<{ id: string, label: string }>,
 *   selected: string,
 *   orientation?: 'horizontal' | 'vertical',
 *   idPrefix?: string,
 *   className?: string,
 *   onSelect: (id: string, meta: { fromUser: boolean }) => void
 * }} config
 */
export function createTabs({ scope, label, tabs, selected, orientation = 'horizontal', idPrefix = uid('tabs'), className = '', onSelect }) {
  const tabId = id => `${idPrefix}-tab-${id}`;
  const panelId = id => `${idPrefix}-panel-${id}`;
  let current = selected;

  const buttons = new Map();
  const badges = new Map();
  const el = h('div', {
    class: `sentinel-tabs is-${orientation} ${className}`.trim(),
    role: 'tablist',
    'aria-label': label,
    'aria-orientation': orientation
  });
  for (const tab of tabs) {
    const badge = h('span', { class: 'sentinel-tab-badge', hidden: true });
    const button = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        id: tabId(tab.id),
        class: 'sentinel-tab',
        'aria-controls': panelId(tab.id),
        'aria-selected': 'false',
        tabIndex: -1,
        'data-tab': tab.id
      },
      h('span', { class: 'sentinel-tab-label', text: tab.label }),
      badge
    );
    buttons.set(tab.id, button);
    badges.set(tab.id, badge);
    el.append(button);
  }

  function paint(focus) {
    for (const [id, button] of buttons) {
      const on = id === current;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      button.classList.toggle('is-selected', on);
    }
    if (focus) buttons.get(current)?.focus();
  }

  function select(id, { focus = false, fromUser = false } = {}) {
    if (!buttons.has(id)) return;
    const changed = id !== current;
    current = id;
    paint(focus);
    if (changed) onSelect(id, { fromUser });
  }

  scope.on(el, 'click', event => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button[data-tab]');
    if (button) select(button.dataset.tab, { fromUser: true });
  });

  scope.on(el, 'keydown', event => {
    const forward = orientation === 'vertical' ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight'];
    const backward = orientation === 'vertical' ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft'];
    const ids = tabs.map(t => t.id);
    const origin = /** @type {HTMLElement} */ (event.target).closest?.('button[data-tab]')?.dataset.tab ?? current;
    const index = ids.indexOf(origin);
    let target = null;
    if (forward.includes(event.key)) target = ids[(index + 1) % ids.length];
    else if (backward.includes(event.key)) target = ids[(index - 1 + ids.length) % ids.length];
    else if (event.key === 'Home') target = ids[0];
    else if (event.key === 'End') target = ids[ids.length - 1];
    if (target === null) return;
    event.preventDefault();
    select(target, { focus: true, fromUser: true });
  });

  paint(false);

  return {
    el,
    tabId,
    panelId,
    selected: () => current,
    select,
    /** Show a small count next to a tab label. Empty text hides it. */
    setBadge(id, text) {
      const badge = badges.get(id);
      if (!badge) return;
      badge.textContent = text || '';
      badge.hidden = !text;
    }
  };
}
