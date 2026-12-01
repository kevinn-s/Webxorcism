/**
 * Backdrop keys (Core design Component 11). Only the key type and its guard are needed now, so that GameState
 * and the save decoder can validate `scene.backdrop`. The transition state machine lands with M3.
 */
export const LIGHT_LEVELS = [10, 6] as const;
export const BLOOD_VARIANTS = ['none', 'crimson', 'deep', 'pure'] as const;
export type LightLevel = (typeof LIGHT_LEVELS)[number];
export type BloodVariant = (typeof BLOOD_VARIANTS)[number];
export type BackdropKey = `l${LightLevel}-${BloodVariant}`;

export const BACKDROP_KEYS: readonly BackdropKey[] = LIGHT_LEVELS.flatMap((l) =>
  BLOOD_VARIANTS.map((b) => `l${l}-${b}` as BackdropKey),
);
export const DEFAULT_BACKDROP: BackdropKey = 'l10-none';

export function isBackdropKey(x: unknown): x is BackdropKey {
  return typeof x === 'string' && (BACKDROP_KEYS as readonly string[]).includes(x);
}
