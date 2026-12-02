/**
 * The HUD in the outer page (stage2 Req 6, 9, 16): subtitle, banner and tracker, placed by `computeHudLayout`.
 *
 * - All text goes in with `textContent` (Req 16). Backtick spans in a line become `<code>` elements, built as
 *   nodes, never as HTML.
 * - The container ignores pointer events; only the tracker takes them, and it sits outside the screen rect in
 *   monitor mode, so clicks on the desktop are never blocked (Req 6.3).
 * - Item rows are kept by id and updated in place, so keyboard focus on a hint button survives a re-render.
 * - No number of done or total items is shown anywhere (decision 13). The banner shows the title only, in the
 *   `banner-skin` slot (decision 12).
 */
import { computeHudLayout, type HudLayout, type HudMode, type HudRect } from '../core/hud-layout';
import type { HudModel, HudView, TrackerItemView } from './hud-model';
import './hud.css';

export interface HudLabels {
  trackerLabel: string;
  subtitleLabel: string;
  hintAction: string;
  hintListLabel: string;
  itemDone: string;
  itemOpen: string;
  itemLocked: string;
}

export interface HudHandle {
  readonly root: HTMLElement;
  /** Render the model now (also runs on a timer). */
  render(): HudView;
  /** The last layout applied. */
  layout(): HudLayout;
  dispose(): void;
}

const TICK_MS = 200;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Put `text` into `host`, turning `code` spans into <code> elements. Text only, never HTML. */
export function setRichText(host: HTMLElement, text: string): void {
  host.replaceChildren();
  text.split('`').forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) {
      const code = el('code');
      code.textContent = part;
      host.append(code);
    } else host.append(document.createTextNode(part));
  });
}

function place(node: HTMLElement, r: HudRect, fill: 'exact' | 'max'): void {
  node.style.left = `${r.x}px`;
  node.style.top = `${r.y}px`;
  node.style.width = `${r.width}px`;
  if (fill === 'exact') node.style.height = `${r.height}px`;
  else node.style.maxHeight = `${r.height}px`;
}

export function mountHud(deps: { model: HudModel; labels: HudLabels; mode: () => HudMode; parent?: HTMLElement }): HudHandle {
  const { model, labels } = deps;
  const root = el('div', { id: 'hud' });

  const subtitle = el('div', { id: 'hud-subtitle', 'aria-live': 'polite', 'aria-label': labels.subtitleLabel, role: 'status' });
  const subtitleLine = el('p', { class: 'hud-line hud-panel' });
  subtitle.append(subtitleLine);

  const banner = el('div', { id: 'hud-banner' });
  const skin = el('div', { class: 'skin hud-panel', 'data-slot': 'banner-skin' });
  const bannerTitle = el('p', { class: 'title' });
  skin.append(bannerTitle);
  banner.append(skin);

  const tracker = el('section', { id: 'hud-tracker', class: 'hud-panel', 'aria-label': labels.trackerLabel });
  const trackerTitle = el('h2');
  const list = el('ul');
  tracker.append(trackerTitle, list);

  root.append(subtitle, banner, tracker);
  (deps.parent ?? document.body).append(root);

  const rows = new Map<string, { li: HTMLLIElement; goal: HTMLSpanElement; state: HTMLSpanElement; button: HTMLButtonElement; hints: HTMLOListElement; hintText: string }>();

  function row(item: TrackerItemView) {
    let r = rows.get(item.id);
    if (!r) {
      const li = el('li', { 'data-item': item.id });
      const box = el('span', { class: 'box', 'aria-hidden': 'true' });
      const goal = el('span', { class: 'goal' });
      const state = el('span', { class: 'state' });
      const button = el('button', { type: 'button', class: 'hint' });
      button.textContent = labels.hintAction;
      button.addEventListener('click', () => {
        model.requestHint(item.id);
        render();
      });
      const hints = el('ol', { class: 'hints', 'aria-label': labels.hintListLabel });
      li.append(box, goal, state, button, hints);
      r = { li, goal, state, button, hints, hintText: '' };
      rows.set(item.id, r);
    }
    return r;
  }

  function renderTracker(view: HudView['tracker']): void {
    tracker.hidden = !view;
    if (!view) return;
    if (trackerTitle.textContent !== view.title) trackerTitle.textContent = view.title;
    const wanted = new Set(view.items.map((i) => i.id));
    for (const [id, r] of rows) if (!wanted.has(id)) {
      r.li.remove();
      rows.delete(id);
    }
    view.items.forEach((item, index) => {
      const r = row(item);
      if (list.children[index] !== r.li) list.insertBefore(r.li, list.children[index] ?? null);
      r.li.dataset.status = item.status;
      if (r.goal.textContent !== item.goal) r.goal.textContent = item.goal;
      const stateText = item.status === 'done' ? labels.itemDone : item.status === 'locked' ? labels.itemLocked : labels.itemOpen;
      if (r.state.textContent !== stateText) r.state.textContent = stateText;
      r.button.hidden = !item.canHint;
      r.button.classList.toggle('is-idle', item.idle);
      const joined = item.hints.join('\u0000');
      if (r.hintText !== joined) {
        r.hintText = joined;
        r.hints.replaceChildren(
          ...item.hints.map((h) => {
            const li = el('li');
            setRichText(li, h);
            return li;
          }),
        );
      }
      r.hints.hidden = item.hints.length === 0;
    });
  }

  let lastLayout = computeHudLayout({ width: window.innerWidth, height: window.innerHeight }, deps.mode());
  function applyLayout(): void {
    lastLayout = computeHudLayout({ width: window.innerWidth, height: window.innerHeight }, deps.mode());
    root.style.setProperty('--hud-font', `${lastLayout.fontPx}px`);
    root.dataset.form = lastLayout.form;
    place(subtitle, lastLayout.subtitle, 'exact');
    place(banner, lastLayout.banner, 'max');
    place(tracker, lastLayout.tracker, 'max');
  }

  let lastSubtitle = '';
  function render(): HudView {
    const view = model.tick();
    subtitle.hidden = !view.subtitle;
    const sub = view.subtitle ? `${view.subtitle.kind}\u0000${view.subtitle.text}` : '';
    if (sub !== lastSubtitle) {
      lastSubtitle = sub;
      if (view.subtitle) {
        subtitle.dataset.kind = view.subtitle.kind;
        setRichText(subtitleLine, view.subtitle.text);
      } else subtitleLine.replaceChildren();
    }
    banner.hidden = !view.banner;
    if (view.banner && bannerTitle.textContent !== view.banner.title) bannerTitle.textContent = view.banner.title;
    renderTracker(view.tracker);
    return view;
  }

  // Resize: one layout per animation frame at most (Core Req 2.1).
  let frame = 0;
  const onResize = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      applyLayout();
    });
  };
  window.addEventListener('resize', onResize);
  applyLayout();
  render();
  const timer = window.setInterval(render, TICK_MS);

  return {
    root,
    render,
    layout: () => lastLayout,
    dispose() {
      window.clearInterval(timer);
      window.removeEventListener('resize', onResize);
      if (frame) window.cancelAnimationFrame(frame);
      model.dispose();
      root.remove();
    },
  };
}
