import { parseStreakRecord } from '../session/streak';
import type { StreakRecordV1 } from '../session/types';
import type { GhostName } from './assets/storyMath';

/**
 * Pure schedule and helpers for the Story_Opening (haunted-story requirement 2).
 * No clock, no DOM, no speech: the opening controller reads these tables.
 */

export type StoryLineNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface StorySlot {
  readonly line: StoryLineNumber;
  readonly startMs: number;
  readonly durationMs: number;
  /** Ghost to fade in at this slot's start, if any (lines 2, 3, 4). */
  readonly ghostCue: GhostName | undefined;
}

export const OPENING_TOTAL_MS = 30000;
export const SHORT_OPENING_TOTAL_MS = 14000;
export const SHORT_LINES: ReadonlyArray<1 | 5 | 7> = [1, 5, 7];
export const GHOST_FADE_MS = 1500;
export const GHOST_FADE_MS_REDUCED = 3000;
export const OPENING_INPUT_GUARD_MS = 400;
/** Share of a slot in which its Subtitle types in. */
export const TYPING_SHARE = 0.6;

const FULL_SCHEDULE: ReadonlyArray<StorySlot> = Object.freeze([
  { line: 1, startMs: 0, durationMs: 4286, ghostCue: undefined },
  { line: 2, startMs: 4286, durationMs: 4286, ghostCue: 'yakshi' },
  { line: 3, startMs: 8572, durationMs: 4286, ghostCue: 'odiyan' },
  { line: 4, startMs: 12858, durationMs: 4286, ghostCue: 'chathan' },
  { line: 5, startMs: 17144, durationMs: 4286, ghostCue: undefined },
  { line: 6, startMs: 21430, durationMs: 4286, ghostCue: undefined },
  { line: 7, startMs: 25716, durationMs: 4284, ghostCue: undefined },
] as const);

const SHORT_SCHEDULE: ReadonlyArray<StorySlot> = Object.freeze([
  { line: 1, startMs: 0, durationMs: 4667, ghostCue: undefined },
  { line: 5, startMs: 4667, durationMs: 4667, ghostCue: undefined },
  { line: 7, startMs: 9334, durationMs: 4666, ghostCue: undefined },
] as const);

/** The fixed Story_Schedule. Constant tables; independent of any speech event. */
export function storySchedule(short: boolean): ReadonlyArray<StorySlot> {
  return short ? SHORT_SCHEDULE : FULL_SCHEDULE;
}

/**
 * Characters of `text` shown `elapsedMs` into a slot of `slotMs`. Types in
 * linearly over the first 60% of the slot, then holds the whole line.
 */
export function typedChars(text: string, elapsedMs: number, slotMs: number): number {
  if (!(elapsedMs > 0) || !(slotMs > 0)) return 0;
  const typingMs = TYPING_SHARE * slotMs;
  if (elapsedMs >= typingMs) return text.length;
  return Math.min(text.length, Math.floor((text.length * elapsedMs) / typingMs));
}

/** Ghost opacity `elapsedMs` after its Story_Line starts: 0 before, 1 once the fade is done. */
export function ghostFadeAlpha(elapsedMs: number, reducedMotion: boolean): number {
  if (!(elapsedMs > 0)) return 0;
  const fadeMs = reducedMotion ? GHOST_FADE_MS_REDUCED : GHOST_FADE_MS;
  return Math.min(1, elapsedMs / fadeMs);
}

/**
 * Opening alpha multiplier of one ghost, `elapsedMs` after a fade began from `from` (0 to 1) over
 * `durationMs`. Rises linearly to 1 and stays there, so the normal ghost drawing it multiplies
 * takes over without a jump. No fade can start higher than `from` or end below it.
 */
export function openingFadeMul(from: number, elapsedMs: number, durationMs: number): number {
  const start = Math.min(1, Math.max(0, Number.isFinite(from) ? from : 0));
  if (!(durationMs > 0)) return 1;
  if (!(elapsedMs > 0)) return start;
  return start + (1 - start) * Math.min(1, elapsedMs / durationMs);
}

/**
 * The ghosts' opening alpha multipliers, driven by an injected clock: the same clock the opening
 * controller types its Subtitles from, so a ghost is as far faded in as the line that names it
 * says, whatever the frame rate. Reading a multiplier never advances anything; only the clock does.
 * A ghost with no entry is drawn as usual (multiplier 1).
 */
export class OpeningGhostFades {
  private readonly now: () => number;
  private readonly fades = new Map<GhostName, { from: number; startMs: number | undefined; durationMs: number }>();

  constructor(now: () => number) {
    this.now = now;
  }

  /** The opening starts on a night with no ghosts: hold these hidden until they are named. */
  hide(names: ReadonlyArray<GhostName>): void {
    for (const name of names) this.fades.set(name, { from: 0, startMs: undefined, durationMs: 1 });
  }

  /** Fades one ghost in over `durationMs` from now, starting at its current multiplier. */
  fadeIn(name: GhostName, durationMs: number): void {
    this.fades.set(name, { from: this.mul(name), startMs: this.now(), durationMs });
  }

  /** The opening is over: a ghost not yet at full alpha eases in over `durationMs`; the rest are untouched. */
  end(names: ReadonlyArray<GhostName>, durationMs: number): void {
    for (const name of names) {
      if (!this.fades.has(name)) continue;
      const mul = this.mul(name);
      if (mul >= 1) this.fades.delete(name);
      else this.fades.set(name, { from: mul, startMs: this.now(), durationMs });
    }
  }

  /** The multiplier now: 0 while held hidden, rising linearly to 1, then no entry. */
  mul(name: GhostName): number {
    const fade = this.fades.get(name);
    if (fade === undefined) return 1;
    if (fade.startMs === undefined) return 0;
    const mul = openingFadeMul(fade.from, this.now() - fade.startMs, fade.durationMs);
    if (mul >= 1) this.fades.delete(name);
    return mul;
  }
}

/** Enter and S skip only once the input guard has passed. */
export function acceptsSkip(elapsedMs: number): boolean {
  return elapsedMs >= OPENING_INPUT_GUARD_MS;
}

/** The Short_Opening is for a valid Streak_Record with `currentStreak` of at least 1. */
export function useShortOpening(record: StreakRecordV1 | undefined): boolean {
  if (record === undefined || record === null) return false;
  const valid = parseStreakRecord(JSON.stringify(record));
  return valid !== undefined && valid.currentStreak >= 1;
}
