/**
 * Where the HUD goes (stage2 Req 6, 7, 8; decisions 3 to 6). Pure: one function for both view modes.
 *
 * Monitor mode: the HUD never covers the desktop. The free area around the screen rect is split into four
 * disjoint regions: the left and right columns (full viewport height) and the top and bottom bands (the screen's
 * width). The banner and the subtitle are placed first, each in the first region of its preference list that has
 * room; the tracker then takes the largest room left. Every rectangle is inset by `HUD_MARGIN_PX`, so it stays
 * strictly inside the viewport and away from the screen rect, and two rectangles never share a region slot.
 *
 * - `wide` form: a side column is at least `HUD_SIDE_MIN_PX` wide. The tracker has that column; the subtitle
 *   prefers the bottom band, the banner the other column.
 * - `compact` form: no side column is that wide. The subtitle and the banner prefer the top and bottom bands, and
 *   fall back to the columns; the tracker takes the largest room left.
 *
 * 4:3 mode (deferred, not tested, decision 3): the HUD may cover the desktop area. Tracker top left, banner top
 * centre, subtitle at the bottom of the desktop area.
 */
import { IMAGE_SIZE, SCREEN_RECT, type Size } from './scene-config';
import { computeSceneView, fitContain } from './scene-fit';

export type HudMode = 'monitor' | 'fourThree';
export type HudForm = 'wide' | 'compact' | 'fourThree';

export interface HudRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HudLayout {
  readonly mode: HudMode;
  readonly form: HudForm;
  /** The screen rect in viewport px (the desktop the HUD must not cover in monitor mode). */
  readonly screen: HudRect;
  readonly subtitle: HudRect;
  readonly banner: HudRect;
  readonly tracker: HudRect;
  readonly fontPx: number;
  readonly lineHeightPx: number;
  /** False only for viewports below the supported minimum, where some rectangle could not get its minimum size. */
  readonly fits: boolean;
}

export const HUD_SIDE_MIN_PX = 220;
export const HUD_FONT_MIN_PX = 13;
export const HUD_MARGIN_PX = 8;
/** The narrowest a HUD rectangle may be. */
export const HUD_MIN_WIDTH_PX = 80;
export const HUD_MIN_VIEWPORT: Size = { width: 440, height: 320 };

/** Vertical padding inside a HUD box. 3px keeps a two-line subtitle under the monitor at 1366x768. */
const PAD_V = 3;
const MAX_W = { subtitle: 720, banner: 560, tracker: 360 } as const;

export const lineHeightOf = (fontPx: number) => Math.ceil(fontPx * 1.35);
/** A subtitle holds at least two lines (Req 7.4). */
export const subtitleMinHeight = (fontPx: number) => 2 * lineHeightOf(fontPx) + 2 * PAD_V;
/** The banner title is set larger than the body text. */
export const bannerFontPx = (fontPx: number) => Math.round(fontPx * 1.25);
export const bannerMinHeight = (fontPx: number) => lineHeightOf(bannerFontPx(fontPx)) + 2 * PAD_V;
/** The tracker shows at least its header and one row; the rest scrolls. */
export const trackerMinHeight = (fontPx: number) => 2 * lineHeightOf(fontPx) + 2 * PAD_V;

/** The screen rect in viewport px, from the same constants as the scene (Core Req 2.3). */
export function screenRectInViewport(viewport: Size): HudRect {
  const fit = computeSceneView(viewport, IMAGE_SIZE, SCREEN_RECT);
  return {
    x: fit.x + SCREEN_RECT.x * fit.scale,
    y: fit.y + SCREEN_RECT.y * fit.scale,
    width: SCREEN_RECT.width * fit.scale,
    height: SCREEN_RECT.height * fit.scale,
  };
}

/** A region of free space, filled from the top. */
class Region {
  readonly inner: HudRect;
  private cursorY: number;
  constructor(readonly name: string, raw: HudRect) {
    const m = HUD_MARGIN_PX;
    this.inner = { x: raw.x + m, y: raw.y + m, width: Math.max(0, raw.width - 2 * m), height: Math.max(0, raw.height - 2 * m) };
    this.cursorY = this.inner.y;
  }
  get availWidth() {
    return this.inner.width;
  }
  get availHeight() {
    return Math.max(0, this.inner.y + this.inner.height - this.cursorY);
  }
  fits(height: number) {
    return this.availWidth >= HUD_MIN_WIDTH_PX && this.availHeight >= height;
  }
  /** Take `height` px from the top, `maxWidth` wide at most, centred. */
  take(height: number, maxWidth: number): HudRect {
    const width = Math.min(this.availWidth, maxWidth);
    const rect = { x: this.inner.x + (this.availWidth - width) / 2, y: this.cursorY, width, height };
    this.cursorY += height + HUD_MARGIN_PX;
    return rect;
  }
}

/** Place a rect of at least `minH` (up to `wantH`) in the first region of `prefs` that has room. */
function placeIn(prefs: readonly Region[], minH: number, wantH: number, maxW: number): HudRect | null {
  for (const r of prefs) if (r.fits(minH)) return r.take(Math.min(wantH, Math.max(minH, r.availHeight)), maxW);
  return null;
}

/** Degraded placement below the supported viewport: the largest region, whatever its size. */
function placeAnyway(regions: readonly Region[], height: number, maxW: number): HudRect {
  const best = [...regions].sort((a, b) => b.availWidth * b.availHeight - a.availWidth * a.availHeight)[0]!;
  return best.take(Math.max(0, Math.min(height, best.availHeight)), maxW);
}

function monitorLayout(viewport: Size): HudLayout {
  const S = screenRectInViewport(viewport);
  const right = S.x + S.width;
  const bottom = S.y + S.height;
  const L = new Region('left', { x: 0, y: 0, width: S.x, height: viewport.height });
  const R = new Region('right', { x: right, y: 0, width: viewport.width - right, height: viewport.height });
  const T = new Region('top', { x: S.x, y: 0, width: S.width, height: S.y });
  const B = new Region('bottom', { x: S.x, y: bottom, width: S.width, height: viewport.height - bottom });

  const [bigSide, smallSide] = S.x >= viewport.width - right ? [L, R] : [R, L];
  const wide = bigSide.inner.width + 2 * HUD_MARGIN_PX >= HUD_SIDE_MIN_PX;
  const fontPx = wide ? 14 : HUD_FONT_MIN_PX;
  const lineH = lineHeightOf(fontPx);
  const subMin = subtitleMinHeight(fontPx);
  const banMin = bannerMinHeight(fontPx);
  const trkMin = trackerMinHeight(fontPx);
  const [bigBand, smallBand] = T.availHeight >= B.availHeight ? [T, B] : [B, T];

  const subPrefs = wide ? [B, T, smallSide, bigSide] : [bigBand, smallBand, bigSide, smallSide];
  const banPrefs = wide ? [smallSide, T, B, bigSide] : [smallBand, bigBand, smallSide, bigSide];
  const regions = [L, R, T, B];
  let fits = true;

  // A subtitle in a narrow column wraps more, so it may take more lines there.
  const subWant = (r: Region) => (r.availWidth < 300 ? 6 : 3) * lineH + 2 * PAD_V;
  const subRegion = subPrefs.find((r) => r.fits(subMin));
  let subtitle: HudRect;
  if (subRegion) subtitle = subRegion.take(Math.min(subWant(subRegion), subRegion.availHeight), MAX_W.subtitle);
  else {
    fits = false;
    subtitle = placeAnyway(regions, subMin, MAX_W.subtitle);
  }

  const banWant = 2 * lineHeightOf(bannerFontPx(fontPx)) + 2 * PAD_V;
  let banner = placeIn(banPrefs, banMin, banWant, MAX_W.banner);
  if (!banner) {
    fits = false;
    banner = placeAnyway(regions, banMin, MAX_W.banner);
  }

  // The tracker takes all the room left in the best region: the big column in the wide form, else the largest.
  const room = (r: Region) => Math.min(r.availWidth, MAX_W.tracker) * r.availHeight;
  const candidates = regions.filter((r) => r.fits(trkMin)).sort((a, b) => room(b) - room(a));
  const trackerRegion = wide && bigSide.fits(trkMin) ? bigSide : candidates[0];
  let tracker: HudRect;
  if (trackerRegion) tracker = trackerRegion.take(trackerRegion.availHeight, MAX_W.tracker);
  else {
    fits = false;
    tracker = placeAnyway(regions, trkMin, MAX_W.tracker);
  }

  return { mode: 'monitor', form: wide ? 'wide' : 'compact', screen: S, subtitle, banner, tracker, fontPx, lineHeightPx: lineH, fits };
}

/** 4:3 mode: placements over the desktop area. Not tested and not in the definition of done (decision 3). */
function fourThreeLayout(viewport: Size): HudLayout {
  const fit = fitContain({ width: 4, height: 3 }, viewport);
  const D = { x: fit.x, y: fit.y, width: 4 * fit.scale, height: 3 * fit.scale };
  const m = HUD_MARGIN_PX;
  const fontPx = D.width >= 900 ? 14 : HUD_FONT_MIN_PX;
  const lineH = lineHeightOf(fontPx);
  const subH = 3 * lineH + 2 * PAD_V;
  const banH = bannerMinHeight(fontPx);
  const subW = Math.min(MAX_W.subtitle, D.width - 2 * m);
  const banW = Math.min(MAX_W.banner, D.width - 2 * m);
  return {
    mode: 'fourThree',
    form: 'fourThree',
    screen: D,
    tracker: { x: D.x + m, y: D.y + m, width: Math.min(MAX_W.tracker, D.width * 0.3), height: D.height * 0.5 },
    banner: { x: D.x + (D.width - banW) / 2, y: D.y + m, width: banW, height: banH },
    subtitle: { x: D.x + (D.width - subW) / 2, y: D.y + D.height - m - subH, width: subW, height: subH },
    fontPx,
    lineHeightPx: lineH,
    fits: true,
  };
}

export function computeHudLayout(viewport: Size, mode: HudMode): HudLayout {
  return mode === 'fourThree' ? fourThreeLayout(viewport) : monitorLayout(viewport);
}
