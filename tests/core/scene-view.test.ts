import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { IMAGE_SIZE, SCREEN_RECT } from '../../src/core/scene-config';
import { computeSceneView } from '../../src/core/scene-fit';

describe('the scene fills the viewport', () => {
  it('a wide window is covered edge to edge, with the glass inside it', () => {
    const vp = { width: 1024, height: 506 };
    const p = computeSceneView(vp, IMAGE_SIZE, SCREEN_RECT);
    expect(p.x).toBeCloseTo(0, 6);
    expect(IMAGE_SIZE.width * p.scale).toBeCloseTo(vp.width, 6);
    expect(IMAGE_SIZE.height * p.scale).toBeGreaterThanOrEqual(vp.height);
  });

  it('never leaves a gap, or never cuts the glass', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 3840 }), fc.integer({ min: 240, max: 2160 }), (width, height) => {
        const p = computeSceneView({ width, height }, IMAGE_SIZE, SCREEN_RECT);
        const w = IMAGE_SIZE.width * p.scale;
        const h = IMAGE_SIZE.height * p.scale;
        const covers = p.x <= 1e-6 && p.y <= 1e-6 && p.x + w >= width - 1e-6 && p.y + h >= height - 1e-6;
        const glassIn =
          p.x + SCREEN_RECT.x * p.scale >= -1e-6 &&
          p.x + (SCREEN_RECT.x + SCREEN_RECT.width) * p.scale <= width + 1e-6 &&
          p.y + SCREEN_RECT.y * p.scale >= -1e-6 &&
          p.y + (SCREEN_RECT.y + SCREEN_RECT.height) * p.scale <= height + 1e-6;
        // Either the picture covers the window, or (a tall window) the whole picture is shown.
        expect(covers || (p.x >= -1e-6 && p.y >= -1e-6 && p.x + w <= width + 1e-6 && p.y + h <= height + 1e-6)).toBe(true);
        expect(glassIn).toBe(true);
      }),
    );
  });
});
