import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { IMAGE_SIZE, OS_SIZE, SCREEN_RECT } from '../../src/core/scene-config';
import {
  computeSceneFit,
  computeScreenFit,
  fitContain,
  osToViewport,
  viewportToOs,
} from '../../src/core/scene-fit';

const dim = fc.integer({ min: 1, max: 5000 });
const viewport = fc.record({ width: dim, height: dim });
const EPS = 1e-6;

describe('scene fit', () => {
  it('real constants: the OS is scaled to the glass width (884 / 800) and fits inside the screen rect', () => {
    const p = computeScreenFit(SCREEN_RECT, OS_SIZE);
    expect(p.scale).toBeCloseTo(1.105, 5);
    expect(OS_SIZE.width * p.scale).toBeLessThanOrEqual(SCREEN_RECT.width + EPS);
    expect(OS_SIZE.height * p.scale).toBeLessThanOrEqual(SCREEN_RECT.height + EPS);
    expect(p.y).toBeCloseTo(22.5, 3); // 22.5 px of black above and below
    expect(p.x).toBeCloseTo(0, 6);
  });

  it('scene is always contained in the viewport and touches it on one axis', () => {
    fc.assert(
      fc.property(viewport, (vp) => {
        const p = computeSceneFit(vp, IMAGE_SIZE);
        const w = IMAGE_SIZE.width * p.scale;
        const h = IMAGE_SIZE.height * p.scale;
        expect(p.x).toBeGreaterThanOrEqual(-EPS);
        expect(p.y).toBeGreaterThanOrEqual(-EPS);
        expect(p.x + w).toBeLessThanOrEqual(vp.width + EPS);
        expect(p.y + h).toBeLessThanOrEqual(vp.height + EPS);
        const touches = Math.abs(w - vp.width) < 1e-6 || Math.abs(h - vp.height) < 1e-6;
        expect(touches).toBe(true);
      }),
    );
  });

  it('fit is centered and keeps aspect ratio', () => {
    fc.assert(
      fc.property(viewport, (vp) => {
        const p = fitContain(IMAGE_SIZE, vp);
        expect(p.x * 2 + IMAGE_SIZE.width * p.scale).toBeCloseTo(vp.width, 6);
        expect(p.y * 2 + IMAGE_SIZE.height * p.scale).toBeCloseTo(vp.height, 6);
      }),
    );
  });

  it('viewport <-> OS mapping round-trips', () => {
    fc.assert(
      fc.property(
        viewport,
        fc.double({ min: 0, max: 800, noNaN: true }),
        fc.double({ min: 0, max: 600, noNaN: true }),
        (vp, ox, oy) => {
          const scene = computeSceneFit(vp, IMAGE_SIZE);
          const sf = computeScreenFit(SCREEN_RECT, OS_SIZE);
          const v = osToViewport({ x: ox, y: oy }, scene, SCREEN_RECT, sf);
          const back = viewportToOs(v, scene, SCREEN_RECT, sf);
          expect(back.x).toBeCloseTo(ox, 6);
          expect(back.y).toBeCloseTo(oy, 6);
        },
      ),
    );
  });

  it('OS drag delta in viewport pixels divides by total scale', () => {
    fc.assert(
      fc.property(viewport, (vp) => {
        const scene = computeSceneFit(vp, IMAGE_SIZE);
        const sf = computeScreenFit(SCREEN_RECT, OS_SIZE);
        const a = viewportToOs(osToViewport({ x: 100, y: 100 }, scene, SCREEN_RECT, sf), scene, SCREEN_RECT, sf);
        const b = viewportToOs(osToViewport({ x: 200, y: 160 }, scene, SCREEN_RECT, sf), scene, SCREEN_RECT, sf);
        expect(b.x - a.x).toBeCloseTo(100, 6);
        expect(b.y - a.y).toBeCloseTo(60, 6);
      }),
    );
  });
});
