/** Single source of truth for scene geometry. Pixel values are in backdrop-image space. */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/** Backdrop images are all 1920x1080. */
export const IMAGE_SIZE: Size = { width: 1920, height: 1080 };

/** Bright screen area measured from monitor_level_10_light.png (identical in level 6). */
export const SCREEN_RECT: Rect = { x: 433, y: 166, width: 1097, height: 827 };

/** Logical resolution of the vendored Sera Workserver 2002 desktop. */
export const OS_SIZE: Size = { width: 800, height: 600 };
