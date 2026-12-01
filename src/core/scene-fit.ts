import type { Rect, Size } from './scene-config';

export interface Placement {
  /** Uniform scale factor. */
  readonly scale: number;
  /** Top-left offset of the scaled content, relative to the container origin. */
  readonly x: number;
  readonly y: number;
}

/** Largest uniform scale that fits `inner` into `outer`, centered (letterboxed). */
export function fitContain(inner: Size, outer: Size): Placement {
  const scale = Math.min(outer.width / inner.width, outer.height / inner.height);
  return {
    scale,
    x: (outer.width - inner.width * scale) / 2,
    y: (outer.height - inner.height * scale) / 2,
  };
}

/** Scene (backdrop image) placed inside the browser viewport. */
export function computeSceneFit(viewport: Size, image: Size): Placement {
  return fitContain(image, viewport);
}

/** OS desktop placed inside the screen rectangle; x/y are relative to the screen rect. */
export function computeScreenFit(screen: Rect, os: Size): Placement {
  return fitContain(os, screen);
}

/** Map a point in the viewport to OS logical coordinates. */
export function viewportToOs(
  point: { x: number; y: number },
  scene: Placement,
  screen: Rect,
  screenFit: Placement,
): { x: number; y: number } {
  const imgX = (point.x - scene.x) / scene.scale;
  const imgY = (point.y - scene.y) / scene.scale;
  return {
    x: (imgX - screen.x - screenFit.x) / screenFit.scale,
    y: (imgY - screen.y - screenFit.y) / screenFit.scale,
  };
}

/** Map a point in OS logical coordinates to the viewport. */
export function osToViewport(
  point: { x: number; y: number },
  scene: Placement,
  screen: Rect,
  screenFit: Placement,
): { x: number; y: number } {
  const imgX = screen.x + screenFit.x + point.x * screenFit.scale;
  const imgY = screen.y + screenFit.y + point.y * screenFit.scale;
  return { x: scene.x + imgX * scene.scale, y: scene.y + imgY * scene.scale };
}
