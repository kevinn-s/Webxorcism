/**
 * Tiny DOM helpers. All text goes through textContent / text nodes, never innerHTML,
 * so event data coming from a future log pipeline cannot inject markup.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Create an element.
 * Props: `class`, `text`, `dataset`, `style`; other keys become properties when the element
 * has them (`disabled`, `hidden`, `type`, `value`, `title`) and attributes otherwise (`aria-*`, `for`).
 * Event listeners are deliberately not supported here: register them through a Scope so they are removed on close.
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...(Node|string|number|null|false|undefined|Array<any>)} children
 * @returns {HTMLElement}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = String(value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') el.style.cssText = value;
    else if (key !== 'list' && key !== 'for' && key !== 'role' && key in el && typeof value !== 'object') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

/** @param {string} tag @param {Record<string, any>} [attrs] @param {...Node} children */
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== null && value !== undefined) el.setAttribute(key, String(value));
  el.append(...children);
  return el;
}

/** @param {HTMLElement} el @param {Array<any>} children */
export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Replace all children of `el`. */
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

let sequence = 0;
/** Unique, document-wide id with a readable prefix. */
export function uid(prefix = 'sentinel') {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

/** Visually hidden text that screen readers still announce. */
export function srOnly(text) {
  return h('span', { class: 'sentinel-sr', text });
}
