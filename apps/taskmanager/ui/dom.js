/**
 * Tiny DOM helper for the Task Manager. All text goes through textContent or text nodes, never innerHTML, so a
 * process name or a window title cannot inject markup.
 */

/**
 * Create an element. Props: `class`, `text`, `style`, `dataset`; other keys become properties when the element
 * has them and attributes otherwise. Listeners are added by the caller with `addEventListener`.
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
    else if (key !== 'role' && key !== 'for' && key in el && typeof value !== 'object') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}
