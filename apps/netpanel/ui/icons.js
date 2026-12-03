import { customIcons } from '@win98/ui';
import { Px, cssUrl, iconMarkup, svg } from './pixel.js';

/**
 * Original pixel art for the Network & Firewall panel: 16x16 and 32x32, Sera Workserver 2002-era palette, hard edges,
 * no glows. Nothing here is copied from a Microsoft icon; the drawings are made from rectangles and character
 * maps in this file.
 */

// ------------------------------------------------------------------------------------------------ pieces

/** A 16x16 monitor on a small base, with a cable running to a wall plug (bottom right). */
const MONITOR_16 = [
  '................',
  '.KKKKKKKKKKKK...',
  '.KWWWWWWWWWGK...',
  '.KWGGGGGGGGGK...',
  '.KWGCCTTTTTGK...',
  '.KWGCTTTTTTGK...',
  '.KWGTTTTTTTGK...',
  '.KWGTTTTTTTGK...',
  '.KWSSSSSSSlGK...',
  '.KKKKKKKKKKKK...',
  '.....KSSK.......',
  '...KKKKKKKK.....',
  '...KWSSSSGK.....',
  '...KKKKKKKKKKK..',
  '.............K..',
  '............KKK.'
];

/** Red "disconnected" cross used on the tray icon and the cable indicator. */
const CROSS_7 = ['RR...RR', 'RRR.RRR', '.RRRRR.', '..RRR..', '.RRRRR.', 'RRR.RRR', 'RR...RR'];
const CROSS_5 = ['R...R', 'RR.RR', '.RRR.', 'RR.RR', 'R...R'];

/**
 * A brick wall (the "firewall"), outlined in black, bricks offset every course.
 * @param {Px} px @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {{ brickH: number, brickW: number }} size brick height without mortar, brick width without mortar
 */
function brickWall(px, x, y, w, h, { brickH, brickW }) {
  px.rect(x, y, w, h, 'L').frame(x, y, w, h, 'K');
  const period = brickW + 1;
  for (let j = y + 1, course = 0; j < y + h - 1; course++) {
    const offset = course % 2 ? Math.ceil(period / 2) : 0;
    for (let row = 0; row < brickH && j < y + h - 1; row++, j++) {
      for (let i = x + 1; i < x + w - 1; i++) {
        if ((i - x - 1 + offset) % period === brickW) continue;
        px.set(i, j, row === brickH - 1 && brickH > 1 ? 'r' : 'R');
      }
    }
    j++; // mortar course
  }
  return px;
}

/** A 32x32 monitor with a sunken teal screen, power light, neck and base. */
function monitor32(px) {
  px.rect(3, 3, 22, 17, 'S').frame(2, 2, 24, 19, 'K');
  px.rect(3, 3, 21, 1, 'W').rect(3, 3, 1, 16, 'W');
  px.rect(3, 19, 22, 1, 'G').rect(24, 3, 1, 17, 'G');
  px.rect(6, 6, 16, 10, 'T');
  px.rect(5, 5, 18, 1, 'G').rect(5, 5, 1, 12, 'G');
  px.rect(5, 16, 18, 1, 'W').rect(22, 5, 1, 12, 'W');
  px.map(7, 7, ['CCCC', 'CC..', 'C...']);
  px.rect(20, 18, 2, 1, 'l');
  px.rect(11, 21, 6, 2, 'S').rect(11, 21, 1, 2, 'K').rect(16, 21, 1, 2, 'K');
  px.rect(8, 24, 12, 1, 'S').frame(7, 23, 14, 3, 'K');
  px.set(8, 24, 'W').set(19, 24, 'G');
  return px;
}

/** Circle helper: centre (cx, cy), radius r. */
const inCircle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/** Pixels of `px` with colour `inside` that touch a pixel outside the shape get colour `edge`. */
function outline(px, test, edge) {
  for (let y = 0; y < px.h; y++)
    for (let x = 0; x < px.w; x++) {
      if (!test(x + 0.5, y + 0.5)) continue;
      const out = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !test(x + dx + 0.5, y + dy + 0.5));
      if (out) px.set(x, y, edge);
    }
  return px;
}

// ------------------------------------------------------------------------------------------------ icons

/** Tray icon, connected. */
export const trayConnected = () => new Px(16, 16).map(0, 0, MONITOR_16);
/** Tray icon, cable unplugged: the same computer with a red cross. */
export const trayUnplugged = () => trayConnected().rect(11, 13, 5, 3, null).map(9, 9, CROSS_7);
/** Tray icon, adapter disabled: greyed out. */
export const trayDisabled = () => trayConnected().recolor({ K: 'G', T: 'L', C: 'W', l: 'G' });

/** Application icon, 32x32: a computer behind a brick wall. */
export function appIcon32() {
  const px = monitor32(new Px(32, 32));
  return brickWall(px, 16, 17, 15, 13, { brickH: 2, brickW: 5 });
}

/** Application icon, 16x16 (title bar, taskbar, Start menu). */
export function appIcon16() {
  return brickWall(trayConnected(), 8, 9, 8, 7, { brickH: 1, brickW: 3 });
}

/** Firewall on: a split green shield with a white check. */
export function shieldOn() {
  const px = new Px(32, 32);
  const half = y => (y < 6 ? 11 - (6 - y) * 0.6 : y <= 17 ? 11 : 11 - (y - 17) * (11 / 12));
  const shape = (x, y) => y >= 2.5 && y <= 29.5 && Math.abs(x - 16) <= half(y);
  const shadow = (x, y) => shape(x - 1, y - 1) && !shape(x, y);
  px.fill(shadow, 'G');
  px.fill((x, y) => shape(x, y) && x < 16, 'g');
  px.fill((x, y) => shape(x, y) && x >= 16, 'd');
  // Light catches the inner top-left rim (the outermost pixel becomes the black outline below).
  px.fill((x, y) => shape(x, y) && x < 16 && (!shape(x - 2, y) || !shape(x, y - 2)), 'l');
  outline(px, shape, 'K');
  px.map(9, 10, [
    '..........WW',
    '.........WWW',
    '........WWW.',
    'WW.....WWW..',
    'WWW...WWW...',
    '.WWW.WWW....',
    '..WWWWW.....',
    '...WWW......',
    '....W.......'
  ]);
  return px;
}

/** Firewall off: a red disc with a white cross (an alert, not a banner). */
export function firewallOff() {
  const px = new Px(32, 32);
  const disc = inCircle(15.5, 15.5, 13.6);
  px.fill((x, y) => inCircle(17.5, 17.5, 13.6)(x, y) && !disc(x, y), 'G');
  px.fill(disc, 'R');
  outline(px, disc, 'r');
  px.fill((x, y) => disc(x, y) && x >= 9 && x <= 23 && y >= 9 && y <= 23 && (Math.abs(x - y) <= 1.6 || Math.abs(x + y - 31) <= 1.6), 'W');
  return px;
}

/** 16x16 information mark for the loopback note. */
export function infoIcon() {
  const px = new Px(16, 16);
  const disc = inCircle(7.5, 7.5, 7.2);
  px.fill((x, y) => inCircle(8.5, 8.5, 7.2)(x, y) && !disc(x, y), 'G');
  px.fill(disc, 'W');
  outline(px, disc, 'N');
  px.rect(7, 3, 2, 2, 'N').rect(7, 6, 2, 6, 'N').set(6, 6, 'N').rect(6, 11, 4, 1, 'N');
  return px;
}

/** 32x32 question mark for the delete confirmation. */
export function questionIcon() {
  const px = new Px(32, 32);
  const disc = inCircle(15.5, 15.5, 13.6);
  px.fill((x, y) => inCircle(17.5, 17.5, 13.6)(x, y) && !disc(x, y), 'G');
  px.fill(disc, 'W');
  outline(px, disc, 'K');
  px.map(11, 8, [
    '..NNNNNN..',
    '.NNNNNNNN.',
    'NNN....NNN',
    'NNN....NNN',
    '......NNN.',
    '.....NNN..',
    '....NNN...',
    '....NNN...',
    '..........',
    '....NNN...',
    '....NNN...'
  ]);
  return px;
}

/** Two computers joined by a cable. The screens are class tokens so CSS can light them on activity. */
export function activityIcon() {
  const px = new Px(32, 32);
  const pc = (x0, screen) => {
    const y0 = 4;
    px.rect(x0 + 1, y0 + 1, 11, 9, 'S').frame(x0, y0, 13, 11, 'K');
    px.rect(x0 + 1, y0 + 1, 10, 1, 'W').rect(x0 + 1, y0 + 1, 1, 8, 'W');
    px.rect(x0 + 1, y0 + 9, 11, 1, 'G').rect(x0 + 11, y0 + 1, 1, 9, 'G');
    px.rect(x0 + 2, y0 + 2, 9, 1, 'G').rect(x0 + 2, y0 + 2, 1, 7, 'G');
    px.rect(x0 + 3, y0 + 3, 8, 6, screen);
    px.set(x0 + 5, y0 + 11, 'K').set(x0 + 6, y0 + 11, 'S').set(x0 + 7, y0 + 11, 'K');
    px.rect(x0 + 2, y0 + 12, 9, 3, 'S').frame(x0 + 1, y0 + 12, 11, 3, 'K');
    px.set(x0 + 2, y0 + 13, 'W').set(x0 + 10, y0 + 13, 'G');
  };
  pc(1, '@sent');
  pc(18, '@recv');
  px.rect(7, 19, 1, 6, 'K').rect(24, 19, 1, 6, 'K').rect(7, 24, 18, 1, 'K');
  px.rect(14, 23, 4, 3, 'S').frame(14, 23, 4, 3, 'K').set(15, 24, 'l');
  return px;
}

/** Physical link: cable plugged into the wall jack. */
export function cablePlugged() {
  const px = new Px(16, 16);
  px.rect(9, 2, 7, 12, 'S').frame(9, 2, 7, 12, 'K');
  px.rect(10, 3, 4, 1, 'W').rect(10, 3, 1, 9, 'W').rect(10, 12, 5, 1, 'G').rect(14, 3, 1, 10, 'G');
  px.rect(11, 6, 3, 4, 'K');
  px.rect(0, 7, 5, 2, 'N');
  px.rect(5, 6, 6, 4, 'L').frame(5, 6, 6, 4, 'K');
  return px;
}

/** Physical link: cable pulled out of the jack. */
export function cableUnplugged() {
  const px = new Px(16, 16);
  px.rect(9, 2, 7, 12, 'S').frame(9, 2, 7, 12, 'K');
  px.rect(10, 3, 4, 1, 'W').rect(10, 3, 1, 9, 'W').rect(10, 12, 5, 1, 'G').rect(14, 3, 1, 10, 'G');
  px.rect(11, 6, 3, 4, 'K');
  px.rect(0, 7, 2, 2, 'N');
  px.rect(2, 6, 4, 4, 'L').frame(2, 6, 4, 4, 'K');
  return px.map(2, 11, CROSS_5);
}

/** The `?` glyph of the title-bar help button. */
export const helpGlyph = () => new Px(7, 9).map(0, 0, ['.KKKK..', 'KK..KK.', '....KK.', '...KK..', '..KK...', '..KK...', '.......', '..KK...', '..KK...']);

// ------------------------------------------------------------------------------------------------ controls

const CHECK = ['......K', '.....KK', 'K...KKK', 'KK.KKK.', 'KKKKK..', '.KKK...', '..K....'];

/** The 12x12 round radio button: shadow on the top-left half of the ring, light on the bottom-right. */
function radio(fill, dot) {
  const ring = ['....OOOO....', '..OOIIIIOO..', '.OIIFFFFIIO.', '.OIFFFFFFIO.', 'OIFFFFFFFFIO', 'OIFFFFFFFFIO', 'OIFFFFFFFFIO', 'OIFFFFFFFFIO', '.OIFFFFFFIO.', '.OIIFFFFIIO.', '..OOIIIIOO..', '....OOOO....'];
  const px = new Px(12, 12);
  ring.forEach((row, y) => {
    for (let x = 0; x < 12; x++) {
      const c = row[x];
      const lit = x + y >= 11;
      if (c === 'O') px.set(x, y, lit ? 'W' : 'G');
      else if (c === 'I') px.set(x, y, lit ? 'L' : 'K');
      else if (c === 'F') px.set(x, y, fill);
    }
  });
  if (dot) px.map(4, 4, ['.' + dot + dot + '.', dot.repeat(4), dot.repeat(4), '.' + dot + dot + '.']);
  return px;
}

/**
 * CSS for the Sera Workserver 2002 checkbox check and radio button images, built from the pixel maps above.
 * Injected once by the package; selectors are scoped to `.nf`.
 */
export function controlGlyphCss() {
  const check = cssUrl(new Px(7, 7).map(0, 0, CHECK));
  const checkGrey = cssUrl(new Px(7, 7).map(0, 0, CHECK).recolor({ K: 'G' }));
  const r = (fill, dot) => cssUrl(radio(fill, dot));
  return [
    `.nf input[type=checkbox]:checked{background-image:${check}}`,
    `.nf input[type=checkbox]:checked:disabled{background-image:${checkGrey}}`,
    `.nf input[type=radio]{background-image:${r('W', '')}}`,
    `.nf input[type=radio]:active:not(:disabled),.nf input[type=radio]:disabled{background-image:${r('S', '')}}`,
    `.nf input[type=radio]:checked{background-image:${r('W', 'K')}}`,
    `.nf input[type=radio]:checked:active:not(:disabled){background-image:${r('S', 'K')}}`,
    `.nf input[type=radio]:checked:disabled{background-image:${r('S', 'G')}}`
  ].join('\n');
}

// ------------------------------------------------------------------------------------------------ registry

export const ICON_32 = 'netpanel';
export const ICON_16 = 'netpanel-16';

/** Register the launcher icons with the desktop (`sys.icon('netpanel')`, `sys.icon('netpanel-16')`). */
export function registerIcons() {
  customIcons[ICON_32] = iconMarkup(appIcon32());
  customIcons[ICON_16] = iconMarkup(appIcon16());
}

/** Inline SVG strings, built once. */
const cache = new Map();
/** @param {string} key @param {() => Px} draw @param {Parameters<typeof svg>[1]} [options] */
function cached(key, draw, options) {
  if (!cache.has(key)) cache.set(key, svg(draw(), options));
  return cache.get(key);
}
export const ICONS = {
  tray: status => cached(`tray-${status}`, status === 'disabled' ? trayDisabled : status === 'unplugged' ? trayUnplugged : trayConnected, { className: `nf-tray-icon is-${status}` }),
  shieldOn: () => cached('shield-on', shieldOn, { className: 'nf-fw-icon' }),
  firewallOff: () => cached('fw-off', firewallOff, { className: 'nf-fw-icon' }),
  info: () => cached('info', infoIcon),
  question: () => cached('question', questionIcon),
  activity: () => cached('activity', activityIcon, { className: 'nf-act-icon' }),
  cable: plugged => cached(`cable-${plugged}`, plugged ? cablePlugged : cableUnplugged),
  help: () => cached('help', helpGlyph),
  app32: () => cached('app32', appIcon32)
};
