/**
 * Putting the haunting on the screen: the runtime (timeline and sim), the pop-up windows, the glitch layer, the
 * desktop lockout and wipe, and the input block with the QTA prompt, wired together in one call so `main.ts` stays
 * short. All the upstream and DOM contact is in `src/bridge/` and `src/hud/`.
 */
import { createDesktopControl, type LockoutHost } from '../../bridge/desktop-lockout';
import { showPopup, type PopupHost } from '../../bridge/popup';
import type { EventBus } from '../../core/bus';
import type { SeraEvents } from '../../core/events';
import type { GameState } from '../../core/game-state';
import type { SimKernel } from '../../core/sim/kernel';
import type { Store } from '../../core/store';
import { mountGlitchLayer } from '../../hud/glitch';
import { mountInputBlock } from '../../hud/input-block';
import { DEFAULT_HAUNTING_CONFIG, reducedMotionConfig } from './haunting';
import { createHauntingRuntime, type HauntingRuntime } from './haunting-runtime';
import { popupFor, popupSpot } from './popups';
import { qtaKeyLabel, stage1Text } from './text';

/** How long the power-off fade lasts before the input block lets go (src/hud/input-block.css, `fx-power-off`). */
const POWER_OFF_FADE_MS = 800;

export interface HauntingHandle extends HauntingRuntime {
  /** The pieces, for stage scenarios. */
  readonly parts: { readonly glitchLevel: () => number; readonly inputShown: () => boolean };
}

export function startHaunting(deps: {
  store: Store<GameState>;
  bus: EventBus<SeraEvents>;
  kernel: SimKernel;
  now: () => number;
  /** The desktop host (`window.win98`). */
  sys: PopupHost & LockoutHost;
  osFrame: HTMLIFrameElement;
  screen: HTMLElement;
  reducedMotion: boolean;
  seed?: number;
}): HauntingHandle {
  const seed = deps.seed ?? 1;
  const cfg = deps.reducedMotion ? reducedMotionConfig(DEFAULT_HAUNTING_CONFIG) : DEFAULT_HAUNTING_CONFIG;
  const doc = deps.osFrame.contentDocument;
  if (!doc) throw new Error('The desktop document is not available.');

  const glitch = mountGlitchLayer({ screen: deps.screen, target: deps.osFrame, seed, reducedMotion: deps.reducedMotion });
  const control = createDesktopControl(deps.sys, doc, seed);
  let runtime: HauntingRuntime | null = null;
  const block = mountInputBlock({
    screen: deps.screen,
    osFrame: deps.osFrame,
    prompt: stage1Text('qta.prompt', { key: qtaKeyLabel(cfg.qtaKey) }),
    qtaKey: cfg.qtaKey,
    onKey: (down, key) => runtime?.key(down, key),
  });

  runtime = createHauntingRuntime({
    store: deps.store,
    bus: deps.bus,
    kernel: deps.kernel,
    now: deps.now,
    cfg,
    timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
    handlers: {
      popup: (n) => void showPopup(deps.sys, popupFor(n, seed), popupSpot(n, seed), () => runtime?.popupClosed()),
      glitch: (i) => glitch.setIntensity(i),
      hideStart: () => control.hideStart(),
      hideShutdown: () => control.hideShutdown(),
      wipeStep: (step, of) => control.wipeStep(step, of),
      blockInput: () => block.show(),
      qtaPrompt: () => block.show(),
      qtaProgress: (p) => block.setProgress(p),
      powerOff: () => {
        glitch.setIntensity(0);
        block.powerOff();
        // The screen stays dark; the boot loop's own screen takes over the keys once the fade is done.
        window.setTimeout(() => block.dispose(), POWER_OFF_FADE_MS);
      },
    },
  });

  return {
    ...runtime,
    dispose() {
      runtime?.dispose();
      glitch.dispose();
      block.dispose();
    },
    parts: { glitchLevel: () => glitch.intensity(), inputShown: () => block.isShown() },
  };
}
