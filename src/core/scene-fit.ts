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

/**
 * The scene filling the whole viewport (no black bars): the backdrop is scaled to cover it and the monitor glass is
 * kept in the middle, so a wide window crops the top and bottom of the picture instead of leaving bars at the sides.
 * When that would cut the glass itself (a tall, narrow window), the whole picture is shown instead.
 */
export function computeSceneView(viewport: Size, image: Size, glass: Rect): Placement {
  const scale = Math.max(viewport.width / image.width, viewport.height / image.height);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const x = clamp(viewport.width / 2 - (glass.x + glass.width / 2) * scale, viewport.width - image.width * scale, 0);
  const y = clamp(viewport.height / 2 - (glass.y + glass.height / 2) * scale, viewport.height - image.height * scale, 0);
  const eps = 1e-6;
  const visible =
    x + glass.x * scale >= -eps &&
    x + (glass.x + glass.width) * scale <= viewport.width + eps &&
    y + glass.y * scale >= -eps &&
    y + (glass.y + glass.height) * scale <= viewport.height + eps;
  return visible ? { scale, x, y } : fitContain(image, viewport);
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
