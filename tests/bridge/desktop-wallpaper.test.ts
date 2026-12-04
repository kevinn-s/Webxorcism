import { describe, expect, it } from 'vitest';
import { applyDesktopWallpaper, applySafeModeWallpaper, applyWallpaperFor } from '../../src/bridge/desktop-wallpaper';

describe('applyDesktopWallpaper', () => {
  it('sets an absolute image URL and the cover fit', () => {
    const writes: Record<string, unknown> = {};
    const sys = { settings: { set: (k: string, v: unknown) => (writes[k] = v) } };
    expect(applyDesktopWallpaper(sys, './_app/normal_mode-abc.jpg', 'http://localhost:4000/webxorcism/')).toBe(true);
    expect(writes).toEqual({
      wallpaperFit: 'cover',
      wallpaperImage: 'http://localhost:4000/webxorcism/_app/normal_mode-abc.jpg',
    });
  });

  it('reports false when the desktop has no settings store', () => {
    expect(applyDesktopWallpaper({}, '/a.jpg', 'http://localhost/')).toBe(false);
  });
});

describe('Safe Mode wallpaper', () => {
  const recorder = () => {
    const writes: Record<string, unknown> = {};
    return { writes, sys: { settings: { set: (k: string, v: unknown) => (writes[k] = v) } } };
  };

  it('is a plain black desktop: no picture, no pattern', () => {
    const { writes, sys } = recorder();
    expect(applySafeModeWallpaper(sys)).toBe(true);
    expect(writes).toEqual({ wallpaperImage: null, wallpaperPattern: 'none', wallpaperColor: '#000000' });
  });

  it('applyWallpaperFor picks black in Safe Mode and the picture in a normal boot or before any boot', () => {
    const safe = recorder();
    applyWallpaperFor(safe.sys, 'safe', './a.jpg', 'http://x/');
    expect(safe.writes.wallpaperImage).toBeNull();
    for (const mode of ['normal', null] as const) {
      const r = recorder();
      applyWallpaperFor(r.sys, mode, './a.jpg', 'http://x/');
      expect(r.writes.wallpaperImage).toBe('http://x/a.jpg');
    }
  });

  it('reports false when the desktop has no settings store', () => {
    expect(applySafeModeWallpaper({})).toBe(false);
  });
});
