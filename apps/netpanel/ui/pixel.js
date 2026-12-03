/**
 * A tiny pixel canvas for the package's original icon art. Every icon is drawn on an integer grid with a
 * fixed Sera Workserver 2002-era palette (no alpha, no anti-aliasing) and exported as an SVG of one-pixel runs, so it
 * stays crisp at 1x and scales by whole numbers.
 */

/** The palette. Single letters keep the character maps in icons.js readable. */
export const P = Object.freeze({
  K: '#000000', // black / dark shadow
  W: '#ffffff', // highlight
  L: '#dfdfdf', // light
  S: '#c0c0c0', // button face
  G: '#808080', // shadow
  N: '#000080', // navy
  B: '#0000ff',
  T: '#008080', // teal
  C: '#00ffff',
  g: '#008000',
  l: '#00ff00',
  d: '#004000',
  r: '#800000',
  R: '#ff0000',
  Y: '#ffff00'
});

/**
 * Colour tokens starting with "@" are drawn with a CSS class instead of a fixed meaning, so a stylesheet can
 * change them (the Activity icon's screens light up when packets move). The value is the resting colour.
 */
export const CLASS_FILLS = Object.freeze({
  '@sent': P.T,
  '@recv': P.T
});

export class Px {
  /** @param {number} w @param {number} h */
  constructor(w, h) {
    this.w = w;
    this.h = h;
    /** @type {(string | null)[]} */
    this.cells = new Array(w * h).fill(null);
  }
  /** @param {number} x @param {number} y @param {string | null} c palette letter, hex colour or "@token" */
  set(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    this.cells[y * this.w + x] = c === null ? null : P[c] ?? c;
    return this;
  }
  get(x, y) {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.cells[y * this.w + x];
  }
  rect(x, y, w, h, c) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
    return this;
  }
  /** 1px outline of a rectangle. */
  frame(x, y, w, h, c) {
    this.rect(x, y, w, 1, c).rect(x, y + h - 1, w, 1, c);
    return this.rect(x, y, 1, h, c).rect(x + w - 1, y, 1, h, c);
  }
  /**
   * Stamp a character map. "." is transparent; other characters are palette letters.
   * @param {number} x @param {number} y @param {readonly string[]} rows
   */
  map(x, y, rows) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== '.') this.set(x + i, y + j, row[i]);
    });
    return this;
  }
  /** Fill every pixel whose centre passes `test(x + .5, y + .5)`. */
  fill(test, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (test(x + 0.5, y + 0.5)) this.set(x, y, c);
    return this;
  }
  /** Copy with colours swapped, e.g. to grey an icon out. Unmapped colours are kept. */
  recolor(mapping) {
    const out = new Px(this.w, this.h);
    const hex = Object.fromEntries(Object.entries(mapping).map(([from, to]) => [P[from] ?? from, P[to] ?? to]));
    out.cells = this.cells.map(c => (c === null ? null : hex[c] ?? c));
    return out;
  }
  clone() {
    return this.recolor({});
  }
  /** SVG paths, one per colour, made of horizontal one-pixel runs. */
  paths() {
    /** @type {Map<string, string[]>} */
    const runs = new Map();
    for (let y = 0; y < this.h; y++) {
      let x = 0;
      while (x < this.w) {
        const c = this.cells[y * this.w + x];
        let end = x + 1;
        while (end < this.w && this.cells[y * this.w + end] === c) end++;
        if (c !== null) {
          if (!runs.has(c)) runs.set(c, []);
          runs.get(c).push(`M${x} ${y}h${end - x}v1h${x - end}z`);
        }
        x = end;
      }
    }
    let out = '';
    for (const [c, d] of runs) {
      out += c.startsWith('@')
        ? `<path class="nf-px-${c.slice(1)}" fill="${CLASS_FILLS[c] ?? P.K}" d="${d.join('')}"/>`
        : `<path fill="${c}" d="${d.join('')}"/>`;
    }
    return out;
  }
}

/**
 * A standalone inline SVG element string.
 * @param {Px} px
 * @param {{ size?: number, className?: string, label?: string }} [options] size in CSS px (defaults to 1:1)
 */
export function svg(px, { size, className = '', label } = {}) {
  const w = size ?? px.w;
  const h = size ? Math.round((size * px.h) / px.w) : px.h;
  const a11y = label ? `role="img" aria-label="${label.replace(/[&<>"]/g, '')}"` : 'aria-hidden="true"';
  return `<svg class="system-icon nf-px ${className}" width="${w}" height="${h}" viewBox="0 0 ${px.w} ${px.h}" shape-rendering="crispEdges" ${a11y}>${px.paths()}</svg>`;
}

/**
 * Inner markup for the desktop's `customIcons` table, whose outer SVG always has `viewBox="0 0 32 32"`.
 * A 16px drawing is nested at 2x so it lands on whole pixels when the desktop renders it at 16.
 * @param {Px} px
 */
export function iconMarkup(px) {
  if (px.w === 32 && px.h === 32) return px.paths();
  return `<svg width="32" height="32" viewBox="0 0 ${px.w} ${px.h}" shape-rendering="crispEdges">${px.paths()}</svg>`;
}

/** A CSS `url()` holding the drawing, for checkbox and radio glyphs. */
export function cssUrl(px) {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${px.w}" height="${px.h}" viewBox="0 0 ${px.w} ${px.h}" shape-rendering="crispEdges">${px.paths()}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(doc)}")`;
}
