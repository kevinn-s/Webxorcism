import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  HUD_FONT_MIN_PX,
  HUD_MIN_VIEWPORT,
  HUD_MIN_WIDTH_PX,
  HUD_SIDE_MIN_PX,
  computeHudLayout,
  screenRectInViewport,
  subtitleMinHeight,
  trackerMinHeight,
  bannerMinHeight,
  type HudRect,
} from '../../src/core/hud-layout';
import { fcOpts } from '../support/fc';

const EPS = 1e-6;
const inside = (r: HudRect, vp: { width: number; height: number }) => r.x >= -EPS && r.y >= -EPS && r.x + r.width <= vp.width + EPS && r.y + r.height <= vp.height + EPS;
/** Open-interval overlap: rectangles that only touch at an edge do not intersect. */
const intersects = (a: HudRect, b: HudRect) => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;

/** Every rule of S2-P8 for one viewport, as a list of violations naming the rectangle and the rule. */
function violations(vp: { width: number; height: number }): string[] {
  const L = computeHudLayout(vp, 'monitor');
  const out: string[] = [];
  const at = `${vp.width}x${vp.height}`;
  const rects = { subtitle: L.subtitle, banner: L.banner, tracker: L.tracker } as const;
  if (!L.fits) out.push(`${at}: layout reports it does not fit`);
  for (const [name, r] of Object.entries(rects)) {
    if (!inside(r, vp)) out.push(`${at}: ${name} leaves the viewport`);
    if (intersects(r, L.screen)) out.push(`${at}: ${name} covers the screen rect`);
    if (r.width < HUD_MIN_WIDTH_PX - EPS) out.push(`${at}: ${name} is narrower than ${HUD_MIN_WIDTH_PX}px`);
  }
  const names = Object.keys(rects) as (keyof typeof rects)[];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) if (intersects(rects[names[i]!], rects[names[j]!])) out.push(`${at}: ${names[i]} overlaps ${names[j]}`);
  if (L.subtitle.height < subtitleMinHeight(L.fontPx) - EPS) out.push(`${at}: subtitle does not hold two lines at ${L.fontPx}px`);
  if (L.banner.height < bannerMinHeight(L.fontPx) - EPS) out.push(`${at}: banner is shorter than one title line`);
  if (L.tracker.height < trackerMinHeight(L.fontPx) - EPS) out.push(`${at}: tracker is shorter than its header and one row`);
  if (L.fontPx < HUD_FONT_MIN_PX) out.push(`${at}: font ${L.fontPx}px is below ${HUD_FONT_MIN_PX}px`);
  return out;
}

const arbViewport = fc.record({ width: fc.integer({ min: HUD_MIN_VIEWPORT.width, max: 5000 }), height: fc.integer({ min: HUD_MIN_VIEWPORT.height, max: 3000 }) });

describe('HUD layout in monitor mode (Property S2-P8)', () => {
  it('for every viewport of at least 440x320: inside the viewport, off the screen rect, no overlap, minimum sizes', () => {
    fc.assert(
      fc.property(arbViewport, (vp) => {
        expect(violations(vp)).toEqual([]);
      }),
      fcOpts,
    );
  });

  it('the same holds on a dense grid near the edge cases (small, tall, wide, and the aspect where the form changes)', () => {
    const problems: string[] = [];
    for (let w = 440; w <= 1100; w += 7) for (let h = 320; h <= 900; h += 11) problems.push(...violations({ width: w, height: h }));
    for (const [w, h] of [[440, 320], [569, 320], [570, 320], [440, 3000], [5000, 320], [1920, 1080], [1366, 768], [1280, 1024], [768, 1024], [2560, 1440]] as const)
      problems.push(...violations({ width: w, height: h }));
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('the real sizes: wide form at 1920x1080 and 1366x768, compact at 440x320, the subtitle below the monitor when there is room, else above it', () => {
    const big = computeHudLayout({ width: 1920, height: 1080 }, 'monitor');
    expect(big.form).toBe('wide');
    expect(big.fontPx).toBe(14);
    expect(big.subtitle.y).toBeGreaterThanOrEqual(big.screen.y + big.screen.height); // the bottom band
    expect(big.tracker.x + big.tracker.width).toBeLessThanOrEqual(big.screen.x); // the wider (left) column

    const mid = computeHudLayout({ width: 1366, height: 768 }, 'monitor');
    expect(mid.form).toBe('wide');
    // The new backdrop leaves only a thin band under the monitor, so at 1366x768 the subtitle goes above it.
    expect(mid.subtitle.y + mid.subtitle.height).toBeLessThanOrEqual(mid.screen.y);

    const small = computeHudLayout({ width: 440, height: 320 }, 'monitor');
    expect(small.form).toBe('compact');
    expect(small.fontPx).toBe(HUD_FONT_MIN_PX);
    expect(small.fits).toBe(true);
  });

  it('the screen rect matches the scene: at the image\'s own size the screen rect is the monitor glass', () => {
    const S = screenRectInViewport({ width: 1683, height: 1109 });
    expect(S).toEqual({ x: 400, y: 316, width: 884, height: 708 });
    const half = screenRectInViewport({ width: 841.5, height: 554.5 });
    expect(half.x).toBeCloseTo(200, 6);
    expect(half.width).toBeCloseTo(442, 6);
    expect(HUD_SIDE_MIN_PX).toBe(220);
  });

  it('a viewport below the supported minimum reports that it does not fit instead of throwing', () => {
    expect(() => computeHudLayout({ width: 200, height: 150 }, 'monitor')).not.toThrow();
    expect(computeHudLayout({ width: 200, height: 150 }, 'monitor').fits).toBe(false);
  });

  it('4:3 mode returns a layout (deferred: not checked beyond being well formed)', () => {
    const L = computeHudLayout({ width: 1600, height: 900 }, 'fourThree');
    expect(L.form).toBe('fourThree');
    for (const r of [L.subtitle, L.banner, L.tracker]) expect(r.width).toBeGreaterThan(0);
  });
});
