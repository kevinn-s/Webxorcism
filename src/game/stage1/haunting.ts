/**
 * The haunting timeline (stage1 Req 3 to 8): a pure state machine over time. It never touches the DOM or the
 * sim. Each step returns the new state and a list of effect descriptions; the runtime maps those to sim actions
 * and bridge calls. Every delay, rate and cap is in `HauntingConfig`, so the author tunes the pacing in data and a
 * test runs the whole sequence with an injected clock.
 *
 *   calm --reply-shown--> reply --(replyDelayMs)--> climax --(climaxMs)--> wipe --(wipe steps)--> lockout --> done
 *
 * - climax: the helper multiplies, pop-ups start and speed up, the glitch layer rises.
 * - wipe: Start and Shutdown vanish, the wiper corrupts the desktop in steps and writes the damage.
 * - lockout: input is dead except the QTA key. Holding it, or 60 seconds, powers the machine off. No fail state.
 */

export const PHASES = ['calm', 'reply', 'climax', 'wipe', 'lockout', 'done'] as const;
export type HauntingPhase = (typeof PHASES)[number];

export interface HauntingConfig {
  /** From the first malware reply to the start of the climax. */
  readonly replyDelayMs: number;
  readonly climaxMs: number;
  /** The helper forks `spawnBatch` copies every `spawnEveryMs`, up to `spawnCap` copies in all. */
  readonly spawnEveryMs: number;
  readonly spawnBatch: number;
  readonly spawnCap: number;
  /** The first pop-up comes this long after the climax starts, then the gap shrinks from start to end. */
  readonly popupStartMs: number;
  readonly popupIntervalStartMs: number;
  readonly popupIntervalEndMs: number;
  readonly popupMaxOpen: number;
  readonly wipeSteps: number;
  readonly wipeStepMs: number;
  /** Glitch intensity at the start and end of the climax, during the wipe and in the lockout (0 to 1). */
  readonly glitchStart: number;
  readonly glitchClimaxEnd: number;
  readonly glitchWipe: number;
  readonly glitchLockout: number;
  /** The key to hold (a `KeyboardEvent.key` value), how long, and the time after which the PC turns off anyway. */
  readonly qtaKey: string;
  readonly qtaHoldMs: number;
  readonly qtaTimeoutMs: number;
}

export const DEFAULT_HAUNTING_CONFIG: HauntingConfig = {
  replyDelayMs: 3000,
  climaxMs: 24000,
  spawnEveryMs: 800,
  spawnBatch: 3,
  spawnCap: 60,
  popupStartMs: 2500,
  popupIntervalStartMs: 1600,
  popupIntervalEndMs: 280,
  popupMaxOpen: 40,
  wipeSteps: 8,
  wipeStepMs: 1500,
  glitchStart: 0.15,
  glitchClimaxEnd: 0.8,
  glitchWipe: 0.95,
  glitchLockout: 1,
  qtaKey: ' ',
  qtaHoldMs: 3000,
  qtaTimeoutMs: 60000,
};

/**
 * The same sequence for `prefers-reduced-motion`: the pop-ups come at half the rate with a lower cap, and the glitch
 * stays at or below half strength. The timings that decide how long the stage lasts do not change.
 */
export function reducedMotionConfig(cfg: HauntingConfig): HauntingConfig {
  return {
    ...cfg,
    popupIntervalStartMs: cfg.popupIntervalStartMs * 2,
    popupIntervalEndMs: cfg.popupIntervalEndMs * 2,
    popupMaxOpen: Math.min(cfg.popupMaxOpen, 20),
    glitchStart: Math.min(cfg.glitchStart, 0.1),
    glitchClimaxEnd: Math.min(cfg.glitchClimaxEnd, 0.5),
    glitchWipe: Math.min(cfg.glitchWipe, 0.5),
    glitchLockout: Math.min(cfg.glitchLockout, 0.5),
  };
}

export type HauntingEffect =
  /** The helper forks `count` copies. */
  | { readonly t: 'spawn'; readonly count: number }
  /** Show pop-up number `n` (the pop-up module picks which one from `n`). */
  | { readonly t: 'popup'; readonly n: number }
  | { readonly t: 'glitch'; readonly intensity: number }
  | { readonly t: 'hide-start' }
  | { readonly t: 'hide-shutdown' }
  /** Wiper step `step` of `of`. */
  | { readonly t: 'wipe-step'; readonly step: number; readonly of: number }
  /** The wiper has finished: write the damage the Stage 2 seed starts with. */
  | { readonly t: 'damage' }
  | { readonly t: 'block-input' }
  | { readonly t: 'qta-prompt' }
  | { readonly t: 'qta-progress'; readonly progress: number }
  | { readonly t: 'power-off' }
  | { readonly t: 'done' };

export interface HauntingState {
  readonly phase: HauntingPhase;
  readonly since: number;
  readonly spawned: number;
  readonly popupsShown: number;
  readonly popupsOpen: number;
  readonly nextSpawnAt: number;
  readonly nextPopupAt: number;
  readonly wipeStep: number;
  readonly lastGlitch: number;
  /** When the QTA key went down, or null. */
  readonly holdSince: number | null;
  readonly progress: number;
}

export type HauntingEvent =
  | { readonly t: 'tick'; readonly now: number }
  /** The malware answered `pkill`. */
  | { readonly t: 'reply-shown'; readonly now: number }
  | { readonly t: 'popup-closed' }
  | { readonly t: 'key'; readonly down: boolean; readonly key: string; readonly now: number };

export interface StepOutput {
  readonly state: HauntingState;
  readonly effects: readonly HauntingEffect[];
}

export function initialHauntingState(): HauntingState {
  return { phase: 'calm', since: 0, spawned: 0, popupsShown: 0, popupsOpen: 0, nextSpawnAt: 0, nextPopupAt: 0, wipeStep: 0, lastGlitch: 0, holdSince: null, progress: 0 };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
/** Glitch changes smaller than this are not announced, so a tick does not repaint for nothing. */
const GLITCH_EPSILON = 0.02;
/** A tick after a long gap (a stage jump, a backgrounded tab) catches up at most this many scheduled events. */
const MAX_CATCH_UP = 200;

/** The glitch intensity at `now` in `state`'s phase. */
export function glitchAt(state: HauntingState, now: number, cfg: HauntingConfig): number {
  switch (state.phase) {
    case 'climax':
      return lerp(cfg.glitchStart, cfg.glitchClimaxEnd, (now - state.since) / cfg.climaxMs);
    case 'wipe':
      return lerp(cfg.glitchClimaxEnd, cfg.glitchWipe, (now - state.since) / (cfg.wipeSteps * cfg.wipeStepMs));
    case 'lockout':
    case 'done':
      return cfg.glitchLockout;
    default:
      return 0;
  }
}

/** The gap between pop-ups, which shrinks as the climax goes on. */
export function popupInterval(elapsedMs: number, cfg: HauntingConfig): number {
  return lerp(cfg.popupIntervalStartMs, cfg.popupIntervalEndMs, elapsedMs / cfg.climaxMs);
}

/** What entering a phase shows. Used both when the phase is reached and when a stage jump resumes in it. */
export function entryEffects(phase: HauntingPhase, cfg: HauntingConfig): HauntingEffect[] {
  switch (phase) {
    case 'wipe':
      return [{ t: 'hide-start' }, { t: 'hide-shutdown' }];
    case 'lockout':
      return [{ t: 'hide-start' }, { t: 'hide-shutdown' }, { t: 'glitch', intensity: cfg.glitchLockout }, { t: 'block-input' }, { t: 'qta-prompt' }];
    default:
      return [];
  }
}

/** The state of a phase entered at `now`, for a stage jump into the middle of the sequence. */
export function resumeHaunting(phase: HauntingPhase, now: number, cfg: HauntingConfig = DEFAULT_HAUNTING_CONFIG): StepOutput {
  const base = { ...initialHauntingState(), phase, since: now, nextSpawnAt: now, nextPopupAt: now + cfg.popupStartMs };
  const state: HauntingState = phase === 'climax' ? { ...base, lastGlitch: cfg.glitchStart } : phase === 'wipe' ? { ...base, lastGlitch: cfg.glitchClimaxEnd, spawned: cfg.spawnCap } : base;
  return { state, effects: entryEffects(phase, cfg) };
}

export function hauntingStep(s: HauntingState, ev: HauntingEvent, cfg: HauntingConfig = DEFAULT_HAUNTING_CONFIG): StepOutput {
  switch (ev.t) {
    case 'reply-shown':
      return s.phase === 'calm' ? { state: { ...s, phase: 'reply', since: ev.now }, effects: [] } : { state: s, effects: [] };
    case 'popup-closed':
      return s.popupsOpen > 0 ? { state: { ...s, popupsOpen: s.popupsOpen - 1 }, effects: [] } : { state: s, effects: [] };
    case 'key':
      return keyStep(s, ev, cfg);
    case 'tick':
      return tickStep(s, ev.now, cfg);
  }
}

function keyStep(s: HauntingState, ev: Extract<HauntingEvent, { t: 'key' }>, cfg: HauntingConfig): StepOutput {
  if (s.phase !== 'lockout' || ev.key !== cfg.qtaKey) return { state: s, effects: [] };
  if (ev.down) {
    // Key repeat sends more keydowns while held; only the first one starts the hold.
    return s.holdSince === null ? { state: { ...s, holdSince: ev.now, progress: 0 }, effects: [{ t: 'qta-progress', progress: 0 }] } : { state: s, effects: [] };
  }
  if (s.holdSince === null) return { state: s, effects: [] };
  return { state: { ...s, holdSince: null, progress: 0 }, effects: [{ t: 'qta-progress', progress: 0 }] };
}

function tickStep(s0: HauntingState, now: number, cfg: HauntingConfig): StepOutput {
  let s = s0;
  const effects: HauntingEffect[] = [];
  const emit = (e: HauntingEffect) => effects.push(e);
  const enter = (phase: HauntingPhase, at: number, patch: Partial<HauntingState> = {}) => {
    s = { ...s, ...patch, phase, since: at };
    for (const e of entryEffects(phase, cfg)) emit(e);
  };

  if (s.phase === 'reply' && now - s.since >= cfg.replyDelayMs) {
    const at = s.since + cfg.replyDelayMs;
    enter('climax', at, { nextSpawnAt: at, nextPopupAt: at + cfg.popupStartMs, lastGlitch: cfg.glitchStart });
    emit({ t: 'glitch', intensity: cfg.glitchStart });
  }

  if (s.phase === 'climax' || s.phase === 'wipe') {
    // The helper multiplies from the start of the climax to its cap; pop-ups keep coming through the wipe.
    for (let i = 0; i < MAX_CATCH_UP && s.spawned < cfg.spawnCap && s.nextSpawnAt <= now; i++) {
      const count = Math.min(cfg.spawnBatch, cfg.spawnCap - s.spawned);
      emit({ t: 'spawn', count });
      s = { ...s, spawned: s.spawned + count, nextSpawnAt: s.nextSpawnAt + cfg.spawnEveryMs };
    }
    const climaxStart = s.phase === 'climax' ? s.since : s.since - cfg.climaxMs;
    for (let i = 0; i < MAX_CATCH_UP && s.nextPopupAt <= now; i++) {
      const at = s.nextPopupAt;
      if (s.popupsOpen < cfg.popupMaxOpen) {
        emit({ t: 'popup', n: s.popupsShown });
        s = { ...s, popupsShown: s.popupsShown + 1, popupsOpen: s.popupsOpen + 1 };
      }
      s = { ...s, nextPopupAt: at + popupInterval(at - climaxStart, cfg) };
    }
  }

  if (s.phase === 'climax' && now - s.since >= cfg.climaxMs) {
    enter('wipe', s.since + cfg.climaxMs, { wipeStep: 0 });
  }

  if (s.phase === 'wipe') {
    const steps = Math.min(cfg.wipeSteps, Math.floor((now - s.since) / cfg.wipeStepMs));
    for (let step = s.wipeStep + 1; step <= steps; step++) emit({ t: 'wipe-step', step, of: cfg.wipeSteps });
    s = { ...s, wipeStep: Math.max(s.wipeStep, steps) };
    if (s.wipeStep >= cfg.wipeSteps) {
      emit({ t: 'damage' });
      enter('lockout', s.since + cfg.wipeSteps * cfg.wipeStepMs, { holdSince: null, progress: 0 });
    }
  }

  if (s.phase === 'lockout') {
    if (s.holdSince !== null) {
      const progress = Math.min(1, (now - s.holdSince) / cfg.qtaHoldMs);
      if (progress !== s.progress) emit({ t: 'qta-progress', progress });
      s = { ...s, progress };
    }
    // Either the hold completes or 60 seconds pass. Both end the same way: the power goes off. No fail state.
    if (s.progress >= 1 || now - s.since >= cfg.qtaTimeoutMs) {
      emit({ t: 'power-off' });
      emit({ t: 'done' });
      s = { ...s, phase: 'done', since: now, holdSince: null };
    }
  }

  if (s.phase === 'climax' || s.phase === 'wipe') {
    const g = glitchAt(s, now, cfg);
    if (Math.abs(g - s.lastGlitch) >= GLITCH_EPSILON) {
      emit({ t: 'glitch', intensity: Number(g.toFixed(3)) });
      s = { ...s, lastGlitch: g };
    }
  }
  return { state: s, effects };
}
