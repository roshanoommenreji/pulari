/**
 * The Caption queue (haunted-ui-and-audio, Requirements 6.3, 6.6, 15.4). Pure:
 * the caller passes the time and the flash limiter's answer.
 *
 * One Caption is shown at a time, each for 3 s, in the order Yakshi, Odiyan,
 * Chathan. The next starts when the previous has finished, and never sooner than
 * 700 ms after it, so the 700 ms of Requirement 15.4 is a lower bound (the 3 s
 * of 6.3 and the one-at-a-time rule of 6.6 decide the actual gap).
 */
import type { GhostName } from './assets/storyMath';

export const CAPTION_STAGGER_MS = 700;
export const CAPTION_SHOW_MS = 3000;
/** A Caption fades in over this long, or over the longer one when the flash limiter refused it. */
export const CAPTION_FADE_MS = 400;
export const CAPTION_GENTLE_FADE_MS = 1200;

const ORDER: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

/** `banish`: the ghost's own line. `escape`: the one shared line of a ghost that slipped away (haunted-story R6.3). */
export type CaptionKind = 'banish' | 'escape';

interface Entry {
  readonly ghost: GhostName;
  readonly kind: CaptionKind;
  readonly startMs: number;
  fadeInMs: number;
  started: boolean;
}

export interface ActiveCaption {
  readonly ghost: GhostName;
  readonly kind: CaptionKind;
  readonly elapsedMs: number;
  readonly fadeInMs: number;
}

/** Opacity of a shown Caption: a gentle fade in, full, a gentle fade out. Never a flash. */
export function captionAlpha(elapsedMs: number, fadeInMs: number = CAPTION_FADE_MS): number {
  if (!(elapsedMs >= 0) || elapsedMs >= CAPTION_SHOW_MS) return 0;
  const fadeIn = Math.min(1, elapsedMs / Math.max(fadeInMs, 1));
  const fadeOut = Math.min(1, (CAPTION_SHOW_MS - elapsedMs) / CAPTION_GENTLE_FADE_MS);
  return Math.min(fadeIn, fadeOut);
}

export class CaptionQueue {
  private entries: Entry[] = [];
  /** The ghosts already queued this session: a ghost is captioned once, in the routine or at dawn, never twice. */
  private readonly captioned = new Set<GhostName>();

  /**
   * Queue the Captions of `ghosts`, sorted into Yakshi, Odiyan, Chathan order, after anything already queued.
   * A ghost that already had its Caption this session (until `clear`) is skipped.
   * `kindOf` names the kind of each Caption (default `banish`).
   */
  enqueue(ghosts: ReadonlyArray<GhostName>, nowMs: number, kindOf: (ghost: GhostName) => CaptionKind = () => 'banish'): void {
    const sorted = ORDER.filter((g) => ghosts.includes(g) && !this.captioned.has(g));
    for (const ghost of sorted) {
      this.captioned.add(ghost);
      const last = this.entries[this.entries.length - 1];
      const startMs = last === undefined ? nowMs : Math.max(nowMs, last.startMs + CAPTION_SHOW_MS, last.startMs + CAPTION_STAGGER_MS);
      this.entries.push({ ghost, kind: kindOf(ghost), startMs, fadeInMs: CAPTION_FADE_MS, started: false });
    }
  }

  /** The start times of the queued Captions, in order. */
  starts(): ReadonlyArray<{ ghost: GhostName; startMs: number }> {
    return this.entries.map((e) => ({ ghost: e.ghost, startMs: e.startMs }));
  }

  /**
   * Advance to `nowMs`. `request(startMs)` is the flash limiter's answer for a Caption
   * that starts now; a refusal gives that Caption the longer fade. Returns the Caption
   * being shown, if any, and drops the ones that have finished.
   */
  tick(nowMs: number, request: (startMs: number) => boolean): ActiveCaption | undefined {
    this.entries = this.entries.filter((e) => nowMs < e.startMs + CAPTION_SHOW_MS);
    for (const e of this.entries) {
      if (!e.started && nowMs >= e.startMs) {
        e.started = true;
        e.fadeInMs = request(nowMs) ? CAPTION_FADE_MS : CAPTION_GENTLE_FADE_MS;
      }
    }
    const e = this.entries.find((x) => x.started && nowMs >= x.startMs);
    return e === undefined ? undefined : { ghost: e.ghost, kind: e.kind, elapsedMs: nowMs - e.startMs, fadeInMs: e.fadeInMs };
  }

  /** Drop everything, including the memory of who was captioned (a new session). */
  clear(): void {
    this.entries = [];
    this.captioned.clear();
  }
}
