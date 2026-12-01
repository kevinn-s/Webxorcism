/**
 * Tiny DOM helpers, self-contained for the Network & Firewall package (same helpers as the Event Viewer).
 * All text goes through textContent / text nodes, never innerHTML, so rule names, paths and descriptions
 * seeded by a stage cannot inject markup. SVG icons set with innerHTML come only from this package's own sources.
 */

/**
 * Create an element.
 * Props: `class`, `text`, `dataset`, `style`, `innerHTML`; other keys become properties when the element has
 * them (`disabled`, `hidden`, `type`, `value`, `title`, `tabIndex`) and attributes otherwise (`aria-*`, `role`).
 * Event listeners are not supported here: register them through a Scope so they are removed on close.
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
    else if (key === 'innerHTML') el.innerHTML = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') el.style.cssText = value;
    else if (key !== 'list' && key !== 'for' && key !== 'role' && key in el && typeof value !== 'object') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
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
export function uid(prefix = 'nf') {
  sequence += 1;
  return `${prefix}-${sequence}`;
}
