import { h } from '../core/dom.js';
import { ICONS } from './icons.js';

/**
 * The title bar's "?" button: Sera Workserver 2002 "What's This?" help. Pressing it arms help mode (help cursor); the
 * next click on a control opens a small yellow popup explaining it, without operating the control. A click
 * anywhere, Escape, or pressing "?" again ends it.
 *
 * @param {{ win: any, scope: import('../core/lifecycle.js').Scope, root: HTMLElement }} options
 */
export function installHelp({ win, scope, root }) {
  const close = win.el.querySelector('.title-button.close');
  const helpButton = h('button', { class: 'title-button nf-title-help', type: 'button', 'aria-label': 'Help', title: '', innerHTML: ICONS.help() });
  close.before(helpButton);

  let armed = false;
  /** @type {HTMLElement | null} */
  let popup = null;

  const setArmed = value => {
    armed = value;
    helpButton.classList.toggle('is-pressed', armed);
    helpButton.setAttribute('aria-pressed', String(armed));
    win.el.classList.toggle('nf-help-mode', armed);
  };
  const hidePopup = () => {
    popup?.remove();
    popup = null;
  };

  /** @param {string} text @param {number} clientX @param {number} clientY */
  function showPopup(text, clientX, clientY) {
    hidePopup();
    popup = h('div', { class: 'nf-help-popup', role: 'tooltip', text });
    win.el.append(popup);
    const box = win.el.getBoundingClientRect();
    const scale = box.width / win.el.offsetWidth || 1;
    const x = (clientX - box.left) / scale;
    const y = (clientY - box.top) / scale;
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    popup.style.left = `${Math.max(4, Math.min(x, win.el.clientWidth - width - 4))}px`;
    popup.style.top = `${Math.max(22, Math.min(y + 6, win.el.clientHeight - height - 4))}px`;
  }

  scope.on(helpButton, 'click', () => {
    hidePopup();
    setArmed(!armed);
  });

  // Capture phase: while armed, the click explains a control instead of operating it.
  let swallowClick = false;
  scope.on(
    win.el,
    'pointerdown',
    event => {
      if (event.target instanceof Node && helpButton.contains(event.target)) return;
      if (popup && !(event.target instanceof Node && popup.contains(event.target))) hidePopup();
      if (!armed) return;
      event.preventDefault();
      event.stopPropagation();
      swallowClick = true;
      setArmed(false);
      const target = event.target instanceof Element ? event.target.closest('[data-help]') : null;
      if (target && root.contains(target)) showPopup(target.dataset.help, event.clientX, event.clientY);
    },
    { capture: true }
  );
  scope.on(
    win.el,
    'click',
    event => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true }
  );
  scope.on(
    win.el,
    'keydown',
    event => {
      if (event.key !== 'Escape' || (!armed && !popup)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      hidePopup();
      setArmed(false);
    },
    { capture: true }
  );

  /** F1 on a focused control shows its help, as on Sera Workserver 2002. */
  scope.on(win.el, 'keydown', event => {
    if (event.key !== 'F1') return;
    event.preventDefault();
    const focused = document.activeElement instanceof Element ? document.activeElement.closest('[data-help]') : null;
    if (!focused || !root.contains(focused)) return;
    const r = focused.getBoundingClientRect();
    showPopup(focused.dataset.help, r.left + 8, r.bottom);
  });

  return { button: helpButton, get armed() { return armed; }, hidePopup };
}
