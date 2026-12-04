import { IMAGE_SIZE, OS_SIZE, SCREEN_RECT } from '../core/scene-config';
import { computeSceneView, computeScreenFit } from '../core/scene-fit';

export interface SceneOptions {
  backdropUrl: string;
  desktopUrl: string;
}

export interface Scene {
  readonly osFrame: HTMLIFrameElement;
  refit(): void;
  dispose(): void;
}

function must<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el as T;
}

/**
 * Mounts the monitor scene: a stage the size of the backdrop image scaled to the viewport, with the
 * 800x600 desktop iframe scaled into the measured screen rectangle.
 * Pointer input needs no remapping because the browser maps events into the iframe.
 */
export function mountScene(opts: SceneOptions): Scene {
  const stage = must<HTMLDivElement>('stage');
  const backdrop = must<HTMLImageElement>('backdrop');
  const screen = must<HTMLDivElement>('screen');
  const os = must<HTMLIFrameElement>('os');

  // The stage is the size of the backdrop image (the stylesheet's size is only a default).
  stage.style.width = `${IMAGE_SIZE.width}px`;
  stage.style.height = `${IMAGE_SIZE.height}px`;
  screen.style.left = `${SCREEN_RECT.x}px`;
  screen.style.top = `${SCREEN_RECT.y}px`;
  screen.style.width = `${SCREEN_RECT.width}px`;
  screen.style.height = `${SCREEN_RECT.height}px`;

  const fit = computeScreenFit(SCREEN_RECT, OS_SIZE);
  os.style.width = `${OS_SIZE.width}px`;
  os.style.height = `${OS_SIZE.height}px`;
  os.style.left = `${fit.x}px`;
  os.style.top = `${fit.y}px`;
  os.style.transform = `scale(${fit.scale})`;

  const refit = (): void => {
    const p = computeSceneView({ width: window.innerWidth, height: window.innerHeight }, IMAGE_SIZE, SCREEN_RECT);
    stage.style.transform = `translate(${p.x}px, ${p.y}px) scale(${p.scale})`;
    stage.style.visibility = 'visible';
  };

  backdrop.src = opts.backdropUrl;
  os.src = opts.desktopUrl;
  window.addEventListener('resize', refit);
  refit();

  return {
    osFrame: os,
    refit,
    dispose: () => window.removeEventListener('resize', refit),
  };
}
