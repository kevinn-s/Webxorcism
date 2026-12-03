/**
 * Putting the boot loop on the screen: the runtime (keys, time, sim) and the boot screens with the author's art,
 * wired together in one call so `main.ts` stays short.
 */
import normalLogo from '../../../assets/boot/normal/seraos_startup_screen.png?url';
import cursedLogo from '../../../assets/boot/cursed/seraos_startup_screen_cursed.png?url';
import { BOOT_MENU } from '../../core/boot';
import type { GameState } from '../../core/game-state';
import type { SimKernel } from '../../core/sim/kernel';
import type { Store } from '../../core/store';
import { mountBootScreen } from '../../hud/boot-screen';
import { BOOT_KEY_SET, createBootRuntime, type BootRuntime } from './boot-runtime';
import { bootText } from './text';

export interface BootHandle extends BootRuntime {
  /** The screen shown now (or null), for stage scenarios. */
  shown(): string | null;
}

export function startBoot(deps: {
  store: Store<GameState>;
  kernel: SimKernel;
  now: () => number;
  screen: HTMLElement;
  osFrame: HTMLIFrameElement;
  /** Load the desktop afresh (the Safe Mode boot). */
  reloadDesktop(): void;
}): BootHandle {
  let runtime: BootRuntime | null = null;
  const screen = mountBootScreen({
    screen: deps.screen,
    osFrame: deps.osFrame,
    images: { normal: normalLogo, cursed: cursedLogo },
    text: {
      f8Prompt: bootText('f8.prompt'),
      menuTitle: bootText('menu.title'),
      menuSelect: bootText('menu.select'),
      menuItems: BOOT_MENU.map((id) => bootText(`menu.item.${id}`)),
      menuHelp: bootText('menu.help'),
      menuEnter: bootText('menu.enter'),
      keysLanUnplug: bootText('keys.lan.unplug'),
      keysLanPlug: bootText('keys.lan.plug'),
      keysPowerOn: bootText('keys.power.on'),
      keysPowerHold: bootText('keys.power.hold'),
      lanPlugged: bootText('lan.state.plugged'),
      lanUnplugged: bootText('lan.state.unplugged'),
      noticeLanPlugged: bootText('notice.lan-plugged'),
    },
    isBootKey: (key) => BOOT_KEY_SET.has(key),
    onKey: (key, down, repeat) => runtime?.key(key, down, repeat),
  });
  runtime = createBootRuntime({
    store: deps.store,
    kernel: deps.kernel,
    now: deps.now,
    timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
    handlers: {
      render: (view) => screen.render(view),
      // The author will supply the sound; until then the beep is silent.
      beep: () => undefined,
      reloadDesktop: deps.reloadDesktop,
    },
  });
  const r = runtime;
  return {
    key: (key, down, repeat) => r.key(key, down, repeat),
    state: () => r.state(),
    shown: () => screen.shown(),
    dispose() {
      r.dispose();
      screen.dispose();
    },
  };
}
