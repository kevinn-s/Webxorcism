/**
 * The game owns the SERA OS wallpaper. The desktop reads it from its own settings (`wallpaperImage`), which the
 * renderer redraws on change, so setting it there survives every later theme or colour change inside the desktop.
 * The value is written on each boot, so a wallpaper picked in Display Properties lasts for one session only.
 */
export interface WallpaperSettings {
  set(key: string, value: unknown): unknown;
}

export interface DesktopWithSettings {
  settings?: WallpaperSettings;
}

/** Set the desktop wallpaper to `imageUrl`, filling the screen. Returns false when the desktop has no settings store. */
export function applyDesktopWallpaper(sys: DesktopWithSettings, imageUrl: string, base: string): boolean {
  const settings = sys.settings;
  if (!settings || typeof settings.set !== 'function') return false;
  // The desktop document lives under /desktop/, so a relative asset URL must be resolved against the page first.
  settings.set('wallpaperFit', 'cover');
  settings.set('wallpaperImage', new URL(imageUrl, base).href);
  return true;
}

/** Safe Mode draws a plain black desktop, with no picture and no pattern. */
export function applySafeModeWallpaper(sys: DesktopWithSettings): boolean {
  const settings = sys.settings;
  if (!settings || typeof settings.set !== 'function') return false;
  settings.set('wallpaperImage', null);
  settings.set('wallpaperPattern', 'none');
  settings.set('wallpaperColor', '#000000');
  return true;
}

/** The wallpaper for a boot mode: black in Safe Mode, the SERA OS picture otherwise. */
export function applyWallpaperFor(sys: DesktopWithSettings, bootMode: 'normal' | 'safe' | null, imageUrl: string, base: string): boolean {
  return bootMode === 'safe' ? applySafeModeWallpaper(sys) : applyDesktopWallpaper(sys, imageUrl, base);
}
