/**
 * The Stage 2 boot loop (webxorcism-boot; plot Stage 2 Phase 1), as a pure state machine over keys and time.
 * It never touches the DOM or the sim: each step returns the new state and effects, which the runtime turns into
 * sim actions and screen changes. Controls are keys (author's decision, 3 Dec): P power, L LAN cable, F8, arrows, Enter.
 *
 *   off --P (LAN out)--> f8-prompt --(time)--> cursed-logo --(time)--> hang --hold P 5 s--> off (attempt + 1)
 *                          |  F8 on attempt 1 or later
 *                          v
 *                         menu --Safe Mode--> safe-logo --(time)--> ready (Safe Mode)
 *                          |  any other choice
 *                          v
 *                       cursed-logo
 *
 * On the first power-on F8 does nothing: the player tries Safe Mode and it fails (the author's flow). The machine
 * refuses to power on while the LAN cable is in, so the host is always isolated first (CISA step 7).
 */

export type BootScreen = 'off' | 'f8-prompt' | 'cursed-logo' | 'hang' | 'menu' | 'safe-logo' | 'ready';
export const BOOT_SCREENS: readonly BootScreen[] = ['off', 'f8-prompt', 'cursed-logo', 'hang', 'menu', 'safe-logo', 'ready'];

/** The Advanced Options menu, in order. Only the first one boots safely. */
export const BOOT_MENU = ['safe', 'safe-network', 'boot-log', 'last-known', 'normal'] as const;
export type BootMenuItem = (typeof BOOT_MENU)[number];

export interface BootConfig {
  /** How long "Press F8 for Advanced Boot Options" stays up. */
  readonly f8PromptMs: number;
  /** How long the distorted logo shows before the screen goes black and the machine hangs. */
  readonly cursedLogoMs: number;
  /** How long the clean logo shows on the way into Safe Mode. */
  readonly safeLogoMs: number;
  /** How long the power button must be held to force the machine off. */
  readonly holdMs: number;
  /** How long a notice (such as "the LAN cable is still plugged in") stays on screen. */
  readonly noticeMs: number;
}

export const DEFAULT_BOOT_CONFIG: BootConfig = { f8PromptMs: 3000, cursedLogoMs: 4500, safeLogoMs: 4000, holdMs: 5000, noticeMs: 2500 };

export const BOOT_KEYS = { power: 'p', lan: 'l', f8: 'F8', up: 'ArrowUp', down: 'ArrowDown', choose: 'Enter' } as const;

export interface BootState {
  readonly screen: BootScreen;
  readonly since: number;
  /** Power-ons so far in this loop: 0 on the first. */
  readonly attempt: number;
  readonly menuIndex: number;
  readonly holdSince: number | null;
  readonly holdProgress: number;
  readonly notice: 'lan-plugged' | null;
  readonly noticeSince: number;
}

export type BootEvent =
  | { readonly t: 'key'; readonly key: string; readonly down: boolean; readonly repeat?: boolean; readonly now: number }
  | { readonly t: 'tick'; readonly now: number };

/** What the sim says at the moment of the event. */
export interface BootContext {
  readonly lanPlugged: boolean;
}

export type BootEffect =
  | { readonly t: 'power-on' }
  | { readonly t: 'power-off' }
  | { readonly t: 'set-lan'; readonly plugged: boolean }
  | { readonly t: 'boot-safe' }
  | { readonly t: 'beep' }
  | { readonly t: 'reload-desktop' }
  | { readonly t: 'attempt'; readonly attempt: number };

export interface BootOutput {
  readonly state: BootState;
  readonly effects: readonly BootEffect[];
}

/** The state to start in, from what the sim and the save say. */
export function initialBootState(sim: { power: 'on' | 'off'; bootMode: 'normal' | 'safe' | null }, attempt: number, now: number): BootState {
  const base: BootState = { screen: 'off', since: now, attempt: Math.max(0, Math.floor(attempt) || 0), menuIndex: 0, holdSince: null, holdProgress: 0, notice: null, noticeSince: 0 };
  if (sim.power === 'off') return base;
  // A machine that is on but never finished booting is the hang (a reload while it hung, or a jump into it).
  if (sim.bootMode === null) return { ...base, screen: 'hang' };
  return { ...base, screen: 'ready' };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const enter = (s: BootState, screen: BootScreen, now: number, patch: Partial<BootState> = {}): BootState => ({ ...s, ...patch, screen, since: now });

export function bootStep(s: BootState, ev: BootEvent, ctx: BootContext, cfg: BootConfig = DEFAULT_BOOT_CONFIG): BootOutput {
  const effects: BootEffect[] = [];
  let next = s;

  if (ev.t === 'key') {
    const { key, down, now } = ev;
    const fresh = down && !ev.repeat;
    switch (s.screen) {
      case 'off':
        if (fresh && same(key, BOOT_KEYS.lan)) effects.push({ t: 'set-lan', plugged: !ctx.lanPlugged });
        else if (fresh && same(key, BOOT_KEYS.power)) {
          if (ctx.lanPlugged) next = { ...s, notice: 'lan-plugged', noticeSince: now };
          else {
            effects.push({ t: 'power-on' });
            next = enter(s, 'f8-prompt', now, { notice: null });
          }
        }
        break;
      case 'f8-prompt':
        // The first time, F8 does nothing: the normal boot goes ahead and fails.
        if (fresh && key === BOOT_KEYS.f8 && s.attempt >= 1) next = enter(s, 'menu', now, { menuIndex: 0 });
        break;
      case 'menu':
        if (fresh && key === BOOT_KEYS.up) next = { ...s, menuIndex: (s.menuIndex + BOOT_MENU.length - 1) % BOOT_MENU.length };
        else if (fresh && key === BOOT_KEYS.down) next = { ...s, menuIndex: (s.menuIndex + 1) % BOOT_MENU.length };
        else if (fresh && key === BOOT_KEYS.choose) {
          if (BOOT_MENU[s.menuIndex] === 'safe') {
            effects.push({ t: 'reload-desktop' });
            next = enter(s, 'safe-logo', now);
          } else {
            effects.push({ t: 'beep' });
            next = enter(s, 'cursed-logo', now);
          }
        }
        break;
      case 'hang':
        if (same(key, BOOT_KEYS.power)) {
          if (fresh && s.holdSince === null) next = { ...s, holdSince: now, holdProgress: 0 };
          else if (!down) next = { ...s, holdSince: null, holdProgress: 0 };
        }
        break;
      default:
        break;
    }
    return { state: next, effects };
  }

  const now = ev.now;
  if (next.notice && now - next.noticeSince >= cfg.noticeMs) next = { ...next, notice: null };
  switch (next.screen) {
    case 'f8-prompt':
      if (now - next.since >= cfg.f8PromptMs) {
        effects.push({ t: 'beep' });
        next = enter(next, 'cursed-logo', next.since + cfg.f8PromptMs);
      }
      break;
    case 'cursed-logo':
      if (now - next.since >= cfg.cursedLogoMs) next = enter(next, 'hang', next.since + cfg.cursedLogoMs, { holdSince: null, holdProgress: 0 });
      break;
    case 'hang':
      if (next.holdSince !== null) {
        const progress = Math.min(1, (now - next.holdSince) / cfg.holdMs);
        next = { ...next, holdProgress: progress };
        if (progress >= 1) {
          const attempt = next.attempt + 1;
          effects.push({ t: 'power-off' }, { t: 'attempt', attempt });
          next = enter(next, 'off', now, { attempt, holdSince: null, holdProgress: 0 });
        }
      }
      break;
    case 'safe-logo':
      if (now - next.since >= cfg.safeLogoMs) {
        effects.push({ t: 'boot-safe' });
        next = enter(next, 'ready', now);
      }
      break;
    default:
      break;
  }
  return { state: next, effects };
}
