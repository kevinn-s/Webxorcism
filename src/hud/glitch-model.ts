/**
 * The glitch layer's look as a pure function (stage1 Req 5.5). `glitchFrame(frame, intensity, seed)` returns what
 * one animation frame draws: how hard the picture is displaced, how far the red and blue channels split, the
 * flicker, the scan lines, and a few torn bands. Same inputs give the same frame, so tests need no DOM.
 */
import { createRandom } from '../../apps/story/random.js';

export interface GlitchBand {
  /** Top and height as fractions of the screen (0 to 1). */
  readonly y: number;
  readonly h: number;
  /** Horizontal tear in screen px (negative is left). */
  readonly dx: number;
  readonly hue: 'red' | 'blue' | 'white';
}

export interface GlitchFrame {
  /** feDisplacementMap scale in px: how far the picture is pushed sideways in torn rows. */
  readonly displace: number;
  /** Row-noise frequencies for the displacement (a high vertical frequency makes thin horizontal tears). */
  readonly noiseX: number;
  readonly noiseY: number;
  /** Noise seed for this frame. */
  readonly noiseSeed: number;
  /** The red channel moves by `+rgbSplit`, the blue by `-rgbSplit` (px). */
  readonly rgbSplit: number;
  /** Alpha of a black flash over the screen, 0 to 1. */
  readonly flicker: number;
  /** Alpha of the scan lines, 0 to 1. */
  readonly scan: number;
  readonly bands: readonly GlitchBand[];
}

/** Frames per second the layer animates at; a glitch reads as stepped, not smooth. */
export const GLITCH_FPS = 12;
/** The strongest displacement and split, at intensity 1. */
export const MAX_DISPLACE = 60;
export const MAX_SPLIT = 14;
export const MAX_BANDS = 5;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export const NO_GLITCH: GlitchFrame = { displace: 0, noiseX: 0.001, noiseY: 0.12, noiseSeed: 1, rgbSplit: 0, flicker: 0, scan: 0, bands: [] };

export function glitchFrame(frame: number, intensityIn: number, seed = 1, opts: { reducedMotion?: boolean } = {}): GlitchFrame {
  const intensity = clamp01(intensityIn);
  if (intensity <= 0) return NO_GLITCH;
  const rng = createRandom((seed * 2654435761 + frame * 40503) >>> 0);
  // Most frames are calm, and the share of violent frames grows with the intensity, so it stutters instead of buzzing.
  const burst = rng.chance(0.15 + intensity * 0.6);
  const energy = burst ? 0.5 + rng.next() * 0.5 : rng.next() * 0.25;
  const reduce = opts.reducedMotion === true;
  const strength = intensity * (reduce ? 0.35 : 1);
  const bandCount = reduce ? 0 : burst ? rng.int(1, Math.max(1, Math.round(MAX_BANDS * intensity))) : 0;
  const bands: GlitchBand[] = Array.from({ length: bandCount }, () => ({
    y: Number(rng.next().toFixed(3)),
    h: Number((0.01 + rng.next() * 0.08).toFixed(3)),
    dx: Math.round((rng.next() - 0.5) * 2 * MAX_DISPLACE * intensity),
    hue: rng.pick(['red', 'blue', 'white'] as const),
  }));
  return {
    displace: Math.round(MAX_DISPLACE * strength * energy),
    noiseX: 0.0008 + rng.next() * 0.004,
    noiseY: 0.04 + rng.next() * 0.25,
    noiseSeed: rng.int(1, 9999),
    rgbSplit: Number((MAX_SPLIT * strength * energy).toFixed(1)),
    flicker: reduce ? 0 : burst && rng.chance(0.25) ? Number((0.15 + rng.next() * 0.5 * intensity).toFixed(2)) : 0,
    scan: Number((0.05 + 0.2 * intensity).toFixed(2)),
    bands,
  };
}
