import { connectionStatus, trayTooltip } from '../core/net-model.js';
import { ICONS } from './icons.js';

const SHOW_DELAY_MS = 500;

/**
 * Takes over the desktop's tray network button (`#tray-network`): a 16x16 icon for the three connection
 * states, a yellow Sera Workserver 2002 tooltip on hover or keyboard focus, and a click that opens the panel on the
 * Connection tab. The upstream button is reused in place, so the tray layout does not change.
 *
 * @param {{ store: ReturnType<typeof import('../core/net-store.js').createNetStore>, onOpen: () => void }} options
 */
export function installTray({ store, onOpen }) {
  const button = document.querySelector('#tray-network');
  if (!(button instanceof HTMLElement)) return { dispose() {}, element: null };

  // The native title tooltip would show next to ours in the browser's own style.
  button.removeAttribute('title');
  const tip = document.createElement('div');
  tip.id = 'nf-tray-tooltip';
  tip.className = 'nf-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  button.setAttribute('aria-describedby', tip.id);
  button.dataset.netpanel = 'tray';

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const place = () => {
    const r = button.getBoundingClientRect();
    const width = tip.offsetWidth;
    tip.style.left = `${Math.max(2, Math.min(r.left + r.width / 2 - width / 2, innerWidth - width - 2))}px`;
    tip.style.top = `${Math.max(2, r.top - tip.offsetHeight - 4)}px`;
  };
  const show = () => {
    tip.hidden = false;
    place();
  };
  const hide = () => {
    clearTimeout(timer);
    tip.hidden = true;
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(show, SHOW_DELAY_MS);
  };

  const render = state => {
    const status = connectionStatus(state);
    if (button.dataset.status !== status) {
      button.innerHTML = ICONS.tray(status);
      button.dataset.status = status;
    }
    const text = trayTooltip(state);
    button.setAttribute('aria-label', text);
    if (tip.textContent !== text) {
      tip.textContent = text;
      if (!tip.hidden) place();
    }
  };

  const handlers = [
    ['pointerenter', later],
    ['pointerleave', hide],
    ['pointerdown', hide],
    ['focus', show],
    ['blur', hide]
  ];
  for (const [type, fn] of handlers) button.addEventListener(type, fn);
  const previousClick = button.onclick;
  button.onclick = () => {
    hide();
    onOpen();
  };
  const unsubscribe = store.subscribe(render);
  render(store.getState());

  return {
    element: button,
    dispose() {
      unsubscribe();
      hide();
      for (const [type, fn] of handlers) button.removeEventListener(type, fn);
      button.onclick = previousClick;
      tip.remove();
    }
  };
}
