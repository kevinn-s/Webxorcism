/**
 * Bark engine types (stage2 Req 5). Pure and DOM-free. The engine resolves which line to show for a judgement
 * and paces the subtitles; the lines themselves are text keys, looked up in the string table by the HUD.
 *
 * The planner takes its index of bark definitions as an argument (the content lives in `src/game/stage2`), so
 * `src/core` stays free of story content, the way the objective engine takes its definitions.
 */
export type BarkOutcome = 'right' | 'wrong';

/** A scripted bark: the records it reacts to, the detail that narrows it, the outcome it speaks for, its key. */
export interface BarkDef {
  readonly action: string;
  readonly records: readonly string[];
  readonly detail?: readonly string[];
  readonly outcome: BarkOutcome;
  readonly key: string;
}

/** The fallback line for an action and outcome when no scripted bark matches. */
export interface GenericBark {
  readonly action: string;
  readonly outcome: BarkOutcome;
  readonly key: string;
}

export interface BarkIndex {
  readonly barks: readonly BarkDef[];
  readonly generic: readonly GenericBark[];
  /** Rotated for a repeated neutral line, so two wrong actions in a row do not read identically. */
  readonly neutral: readonly string[];
}

/** The accepted records per timeline slot, for deciding whether a pin is right. */
export type ExpectedPins = Readonly<Record<string, readonly string[]>>;

/** What happened, as the planner needs it. `slotId` is set for a pin; `detail` for a tag (the tag) or a sim variant. */
export interface BarkEvent {
  readonly action: string;
  readonly record: string;
  readonly detail?: string;
  readonly slotId?: string;
}

/** A planned bark: the key to show, plus the fields the queue dedupes and paces on. */
export interface Bark {
  readonly key: string;
  readonly action: string;
  readonly record: string;
  readonly outcome: BarkOutcome;
  /** A generic neutral fallback: the queue rotates its displayed line through the neutral variants. */
  readonly neutral: boolean;
}

export const BARK_MIN_GAP_MS = 2500;
export const BARK_DEDUPE_MS = 30_000;
/** On-screen time for one subtitle: at least 2.5 s, longer for longer lines. */
export const barkDurationMs = (text: string) => Math.max(2500, text.length * 60);
