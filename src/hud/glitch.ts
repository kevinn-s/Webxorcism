/**
 * The glitch layer on the page (stage1 Req 5). Two parts, both outside the desktop document:
 *  - an SVG filter on the desktop's iframe element (`#os`): row-wise displacement and a red/blue channel split,
 *    which distort the real picture. This changes the iframe element's own style only, never its contents.
 *  - an overlay inside `#screen`: scan lines, flicker flashes and torn bands.
 * `glitchFrame` (pure) says what each frame looks like; this file paints it, about 12 times a second, and stops
 * entirely at intensity 0. The overlay ignores the pointer.
 */
import { GLITCH_FPS, NO_GLITCH, glitchFrame, type GlitchFrame } from './glitch-model';
import './glitch.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface GlitchLayer {
  /** 0 turns the layer off; up to 1 is the strongest. */
  setIntensity(intensity: number): void;
  intensity(): number;
  dispose(): void;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

const channel = (r: number, g: number, b: number) => `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;

export function mountGlitchLayer(deps: { screen: HTMLElement; target: HTMLElement; seed?: number; reducedMotion?: boolean; now?: () => number; raf?: (fn: () => void) => number; cancelRaf?: (h: number) => void }): GlitchLayer {
  const { screen, target } = deps;
  const seed = deps.seed ?? 1;
  const reduced = deps.reducedMotion === true;
  const raf = deps.raf ?? ((fn) => window.requestAnimationFrame(fn));
  const cancelRaf = deps.cancelRaf ?? ((h) => window.cancelAnimationFrame(h));
  const now = deps.now ?? (() => performance.now());

  // The filter. The red and blue copies of the picture are shifted apart, then added back to the green one.
  const wrap = document.createElement('div');
  wrap.id = 'fx-filter';
  wrap.setAttribute('aria-hidden', 'true');
  const root = svg('svg', { width: '0', height: '0' });
  const filter = svg('filter', { id: 'fx-glitch-filter', x: '0', y: '0', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
  const noise = svg('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.001 0.12', numOctaves: '1', seed: '1', result: 'noise' });
  const displace = svg('feDisplacementMap', { in: 'SourceGraphic', in2: 'noise', scale: '0', xChannelSelector: 'R', yChannelSelector: 'G', result: 'moved' });
  const red = svg('feColorMatrix', { in: 'moved', type: 'matrix', values: channel(1, 0, 0), result: 'r' });
  const green = svg('feColorMatrix', { in: 'moved', type: 'matrix', values: channel(0, 1, 0), result: 'g' });
  const blue = svg('feColorMatrix', { in: 'moved', type: 'matrix', values: channel(0, 0, 1), result: 'b' });
  const redShift = svg('feOffset', { in: 'r', dx: '0', dy: '0', result: 'ro' });
  const blueShift = svg('feOffset', { in: 'b', dx: '0', dy: '0', result: 'bo' });
  const rg = svg('feBlend', { in: 'ro', in2: 'g', mode: 'screen', result: 'rg' });
  const rgb = svg('feBlend', { in: 'rg', in2: 'bo', mode: 'screen' });
  filter.append(noise, displace, red, green, blue, redShift, blueShift, rg, rgb);
  root.append(filter);
  wrap.append(root);
  document.body.append(wrap);

  // The overlay.
  const overlay = document.createElement('div');
  overlay.id = 'fx-glitch';
  overlay.setAttribute('aria-hidden', 'true');
  const scan = document.createElement('div');
  scan.className = 'fx-scan';
  const flash = document.createElement('div');
  flash.className = 'fx-flash';
  overlay.append(scan, flash);
  screen.append(overlay);

  let level = 0;
  let handle: number | null = null;
  let lastPaint = -Infinity;
  let frameNo = 0;
  const bandNodes: HTMLElement[] = [];

  function paint(f: GlitchFrame): void {
    noise.setAttribute('baseFrequency', `${f.noiseX.toFixed(4)} ${f.noiseY.toFixed(3)}`);
    noise.setAttribute('seed', String(f.noiseSeed));
    displace.setAttribute('scale', String(f.displace));
    redShift.setAttribute('dx', String(f.rgbSplit));
    blueShift.setAttribute('dx', String(-f.rgbSplit));
    scan.style.opacity = String(f.scan);
    flash.style.opacity = String(f.flicker);
    while (bandNodes.length < f.bands.length) {
      const node = document.createElement('div');
      node.className = 'fx-band';
      overlay.append(node);
      bandNodes.push(node);
    }
    bandNodes.forEach((node, i) => {
      const band = f.bands[i];
      node.hidden = !band;
      if (!band) return;
      node.className = `fx-band ${band.hue}`;
      node.style.top = `${band.y * 100}%`;
      node.style.height = `${band.h * 100}%`;
      node.style.transform = `translateX(${band.dx}px)`;
    });
  }

  function loop(): void {
    handle = null;
    if (level <= 0) return;
    const t = now();
    if (t - lastPaint >= 1000 / (reduced ? 4 : GLITCH_FPS)) {
      lastPaint = t;
      frameNo += 1;
      paint(glitchFrame(frameNo, level, seed, { reducedMotion: reduced }));
    }
    handle = raf(loop);
  }

  function setIntensity(next: number): void {
    level = Math.max(0, Math.min(1, next));
    if (level > 0) {
      overlay.classList.add('on');
      target.style.filter = 'url(#fx-glitch-filter)';
      if (handle === null) handle = raf(loop);
    } else {
      overlay.classList.remove('on');
      target.style.filter = '';
      paint(NO_GLITCH);
    }
  }

  return {
    setIntensity,
    intensity: () => level,
    dispose() {
      if (handle !== null) cancelRaf(handle);
      handle = null;
      level = 0;
      target.style.filter = '';
      overlay.remove();
      wrap.remove();
    },
  };
}
