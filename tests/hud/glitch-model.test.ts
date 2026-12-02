import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_BANDS, MAX_DISPLACE, MAX_SPLIT, NO_GLITCH, glitchFrame } from '../../src/hud/glitch-model';
import { fcOpts } from '../support/fc';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const frames = (intensity: number, opts = {}, n = 400) => Array.from({ length: n }, (_, i) => glitchFrame(i, intensity, 1, opts));

describe('glitchFrame', () => {
  it('draws nothing at intensity 0 or below', () => {
    expect(glitchFrame(5, 0)).toBe(NO_GLITCH);
    expect(glitchFrame(5, -3)).toBe(NO_GLITCH);
    expect(glitchFrame(5, 0).displace).toBe(0);
  });

  it('is a pure function of frame, intensity and seed', () => {
    expect(glitchFrame(17, 0.6, 3)).toEqual(glitchFrame(17, 0.6, 3));
    expect(glitchFrame(17, 0.6, 3)).not.toEqual(glitchFrame(18, 0.6, 3));
    expect(glitchFrame(17, 0.6, 3)).not.toEqual(glitchFrame(17, 0.6, 4));
  });

  it('every number stays in its range for any frame, intensity and seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), fc.double({ min: -1, max: 2, noNaN: true }), fc.integer({ min: 0, max: 99999 }), fc.boolean(), (frame, intensity, seed, reducedMotion) => {
        const f = glitchFrame(frame, intensity, seed, { reducedMotion });
        expect(f.displace).toBeGreaterThanOrEqual(0);
        expect(f.displace).toBeLessThanOrEqual(MAX_DISPLACE);
        expect(f.rgbSplit).toBeGreaterThanOrEqual(0);
        expect(f.rgbSplit).toBeLessThanOrEqual(MAX_SPLIT);
        expect(f.flicker).toBeGreaterThanOrEqual(0);
        expect(f.flicker).toBeLessThanOrEqual(1);
        expect(f.scan).toBeGreaterThanOrEqual(0);
        expect(f.scan).toBeLessThanOrEqual(1);
        expect(f.bands.length).toBeLessThanOrEqual(MAX_BANDS);
        for (const b of f.bands) {
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeLessThanOrEqual(1);
          expect(b.h).toBeGreaterThan(0);
          expect(Math.abs(b.dx)).toBeLessThanOrEqual(MAX_DISPLACE);
        }
      }),
      fcOpts,
    );
  });

  it('a stronger glitch displaces more, splits colour more and tears more bands, on average', () => {
    const low = frames(0.2);
    const high = frames(1);
    expect(mean(high.map((f) => f.displace))).toBeGreaterThan(mean(low.map((f) => f.displace)) * 2);
    expect(mean(high.map((f) => f.rgbSplit))).toBeGreaterThan(mean(low.map((f) => f.rgbSplit)) * 2);
    expect(mean(high.map((f) => f.bands.length))).toBeGreaterThan(mean(low.map((f) => f.bands.length)));
  });

  it('it stutters: some frames are calm and some are violent, even at full strength', () => {
    const all = frames(1);
    expect(all.some((f) => f.displace < MAX_DISPLACE * 0.25)).toBe(true);
    expect(all.some((f) => f.displace > MAX_DISPLACE * 0.5)).toBe(true);
  });

  it('reduced motion removes the bands and the flicker and softens the displacement', () => {
    const calm = frames(1, { reducedMotion: true });
    expect(calm.every((f) => f.bands.length === 0 && f.flicker === 0)).toBe(true);
    expect(mean(calm.map((f) => f.displace))).toBeLessThan(mean(frames(1).map((f) => f.displace)) / 2);
  });
});
