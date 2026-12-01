import { h, uid } from '../core/dom.js';
import { draftView, emptyDraft, isDirty, prune, toCommit } from '../core/draft.js';
import { Scope } from '../core/lifecycle.js';
import { button, trackDefaultButton } from '../ui/controls.js';
import { installHelp } from '../ui/help.js';
import { ICON_16 } from '../ui/icons.js';
import { createConnectionTab } from '../ui/tab-connection.js';
import { createExceptionsTab } from '../ui/tab-exceptions.js';
import { createFirewallTab } from '../ui/tab-firewall.js';

export const APP_ID = 'netpanel';
export const PRODUCT_NAME = 'Network & Firewall';
export const TAB_IDS = Object.freeze(['connection', 'firewall', 'exceptions']);

/**
 * What every tab gets from the sheet.
 * @typedef {object} SheetContext
 * @property {any} sys
 * @property {Scope} scope
 * @property {ReturnType<typeof import('../core/net-store.js').createNetStore>} store
 * @property {(mutate: (draft: import('../core/draft.js').Draft) => import('../core/draft.js').Draft) => void} stage
 * @property {boolean} closed
 */

/**
 * The "Network & Firewall" property sheet: three tabs over one shared store, with staged edits.
 *
 * Commit rules: Apply commits the draft and stays open; OK commits and closes; Cancel and the Close button
 * discard the draft. Apply is disabled while the draft changes nothing. Disable / Enable on the Connection tab
 * is not staged.
 *
 * @param {{ sys: any, store: SheetContext['store'], args?: { tab?: string, x?: number, y?: number }, onClosed?: () => void, now?: () => number }} options
 */
export function createNetPanelWindow({ sys, store, args = {}, onClosed, now = Date.now }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: ICON_16, width: 392, height: 414, resizable: false, x: args.x, y: args.y });
  win.el.classList.add('nf-window');
  // A property sheet has only Help and Close in its title bar.
  win.el.querySelector('.title-button.minimize').hidden = true;
  win.el.querySelector('.title-button.maximize').hidden = true;

  const scope = new Scope();
  let draft = emptyDraft();

  /** @type {SheetContext} */
  const ctx = {
    sys,
    scope,
    store,
    closed: false,
    stage(mutate) {
      draft = prune(mutate(draft), store.getState());
      render();
    }
  };

  const tabs = [createConnectionTab(ctx), createFirewallTab(ctx), createExceptionsTab(ctx)];
  const strip = h('div', { class: 'nf-tabs', role: 'tablist', 'aria-label': PRODUCT_NAME });
  const pages = h('div', { class: 'nf-tabpanel' });
  tabs.forEach(tab => {
    const tabId = uid('nf-tab');
    const panelId = uid('nf-panel');
    tab.button = h('button', { class: 'nf-tab', type: 'button', role: 'tab', id: tabId, 'aria-controls': panelId, text: tab.label, dataset: { tab: tab.id } });
    tab.panel.id = panelId;
    tab.panel.setAttribute('role', 'tabpanel');
    tab.panel.setAttribute('aria-labelledby', tabId);
    strip.append(tab.button);
    pages.append(tab.panel);
    scope.on(tab.button, 'click', () => selectTab(tab.id));
    scope.on(tab.button, 'keydown', event => {
      const index = tabs.indexOf(tab);
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      const target = step ? tabs[(index + step + tabs.length) % tabs.length] : event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : null;
      if (!target) return;
      event.preventDefault();
      selectTab(target.id, { focus: true });
    });
  });

  const ok = button(scope, 'OK', () => finish(true), { name: 'ok', help: 'Saves your changes and closes this dialog.' });
  const cancel = button(scope, 'Cancel', () => win.close(), { name: 'cancel', help: 'Closes this dialog without saving your changes.' });
  const apply = button(scope, '&Apply', () => commit(), { name: 'apply', help: 'Saves your changes without closing this dialog.' });
  const footer = h('div', { class: 'nf-footer' }, ok, cancel, apply);
  const root = h('div', { class: 'nf nf-sheet' }, strip, pages, footer);
  win.body.append(root);

  const help = installHelp({ win, scope, root });
  trackDefaultButton(scope, root, ok);

  /** @type {typeof tabs[number]} */
  let active = tabs[0];
  function selectTab(id, { focus = false } = {}) {
    const next = tabs.find(t => t.id === id) ?? tabs[0];
    active = next;
    for (const tab of tabs) {
      const on = tab === next;
      tab.button.classList.toggle('is-selected', on);
      tab.button.setAttribute('aria-selected', String(on));
      tab.button.tabIndex = on ? 0 : -1;
      tab.panel.hidden = !on;
    }
    if (focus) next.button.focus();
  }

  function render() {
    const state = store.getState();
    const view = draftView(state, draft);
    const t = now();
    for (const tab of tabs) tab.render(state, view, t);
    apply.disabled = !isDirty(draft, state);
  }

  function commit() {
    const state = store.getState();
    if (!isDirty(draft, state)) return;
    const changes = toCommit(draft, state);
    draft = emptyDraft();
    store.commit(changes);
    render();
  }

  function finish(save) {
    if (save) commit();
    win.close();
  }

  /** Mnemonics: Alt+letter presses the control with that access key on the visible page or the footer. */
  function pressKey(key) {
    const scopeEls = [active.panel, footer];
    for (const container of scopeEls) {
      const target = container.querySelector(`[data-key="${CSS.escape(key)}"]:not(:disabled)`);
      if (!target) continue;
      if (target instanceof HTMLInputElement) {
        target.focus();
        if (target.type === 'checkbox' || !target.checked) target.click();
      } else if (target instanceof HTMLButtonElement) {
        target.focus();
        target.click();
      }
      return true;
    }
    return false;
  }

  scope.on(win.el, 'keydown', event => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      win.close();
    } else if (event.key === 'Tab' && event.ctrlKey) {
      event.preventDefault();
      const index = tabs.indexOf(active);
      selectTab(tabs[(index + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id, { focus: true });
    } else if (event.altKey && event.key.length === 1) {
      if (pressKey(event.key.toLowerCase())) event.preventDefault();
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      root.querySelector('.nf-btn.nf-default:not(:disabled)')?.click();
    }
  });

  scope.add(store.subscribe(state => {
    draft = prune(draft, state);
    render();
  }));
  const timer = setInterval(() => {
    const state = store.getState();
    const view = draftView(state, draft);
    for (const tab of tabs) if (tab.ticks) tab.render(state, view, now());
  }, 1000);
  scope.add(() => clearInterval(timer));

  win.addCleanup(() => {
    ctx.closed = true;
    scope.dispose();
    onClosed?.();
  });

  selectTab(TAB_IDS.includes(args.tab) ? args.tab : 'connection');
  render();
  queueMicrotask(() => active.button.focus());

  return {
    win,
    api: {
      /** Switch to a tab by id ("connection", "firewall", "exceptions"). */
      selectTab: id => selectTab(id),
      get activeTab() {
        return active.id;
      },
      /** Whether the sheet holds uncommitted changes. */
      get dirty() {
        return isDirty(draft, store.getState());
      },
      help
    }
  };
}
