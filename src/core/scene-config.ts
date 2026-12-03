/** Single source of truth for scene geometry. Pixel values are in backdrop-image space. */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/** The backdrop image (assets/background/monitor_light_normal.jpg) is 1683x1109. */
export const IMAGE_SIZE: Size = { width: 1683, height: 1109 };

/**
 * The lit glass, measured from monitor_light_normal.jpg: the inside of the dark frame line (left edge about x 397,
 * right 1285, top 313, bottom 1025), taken in by 3 px so no dark edge shows. The glass is a little wider than 4:3
 * (884 x 708), so the 800x600 desktop is scaled to the width (884 / 800) and sits with 22 px of black above and
 * below; boot screens and blackouts cover the whole glass.
 */
export const SCREEN_RECT: Rect = { x: 400, y: 316, width: 884, height: 708 };

/** Logical resolution of the vendored Sera Workserver 2002 desktop. */
export const OS_SIZE: Size = { width: 800, height: 600 };
