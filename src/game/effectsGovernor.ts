/**
 * The Effects_Governor (haunted-ui-and-audio, Requirements 16.1, 16.2 and 17.2 to 17.4).
 * Pure: time and the reduced-motion setting are passed in.
 */
import { stepDown } from './effectsLevel';
import type { EffectsLevel } from './effectsLevel';

/** Below this frame rate the governor starts counting. */
export const MIN_FPS = 30;
/** A frame longer than this is under MIN_FPS. */
export const SLOW_FRAME_MS = 1000 / MIN_FPS;
/** The frame rate must stay under MIN_FPS this long, in a row, to lower the level. */
export const LOW_FPS_RUN_MS = 3000;

/**
 * Design signature. `belowThresholdMsRun` is how long, in a row, the frame rate
 * has stayed under 30. Reduced_Motion overrides everything with `still`. The
 * level never goes up here.
 */
export function nextEffectsLevel(
  belowThresholdMsRun: number,
  current: EffectsLevel,
  reducedMotionPref: boolean,
): EffectsLevel {
  if (reducedMotionPref) return 'still';
  if (belowThresholdMsRun >= LOW_FPS_RUN_MS) return stepDown(current);
  return current;
}

/**
 * Holds the run timer and the level. Feed it every frame's duration.
 *
 * The frame-rate level and the Reduced_Motion setting are kept apart, so turning
 * Reduced_Motion off again returns to the level the frame rate had reached, never
 * higher than it.
 */
export class EffectsGovernor {
  private fpsLevel: EffectsLevel = 'full';
  private reducedMotion: boolean;
  private runMs = 0;
  private hidden = false;
  private skipNextFrame = false;
  private readonly listeners = new Set<(level: EffectsLevel) => void>();

  constructor(reducedMotion = false) {
    this.reducedMotion = reducedMotion;
  }

  get level(): EffectsLevel {
    return nextEffectsLevel(0, this.fpsLevel, this.reducedMotion);
  }

  /** The time the frame rate has been under 30 in a row. */
  get belowThresholdMs(): number {
    return this.runMs;
  }

  /** `dtMs` is the time since the previous frame. */
  onFrame(dtMs: number): void {
    // Frames while hidden, and the first one after, carry the tab gap, not the frame rate.
    if (this.hidden) return;
    if (this.skipNextFrame) {
      this.skipNextFrame = false;
      this.runMs = 0;
      return;
    }
    if (!(dtMs > SLOW_FRAME_MS)) {
      this.runMs = 0;
      return;
    }
    this.runMs += dtMs;
    this.applyRun();
  }

  onHidden(): void {
    this.hidden = true;
    this.runMs = 0;
  }

  onVisible(): void {
    this.hidden = false;
    this.skipNextFrame = true;
    this.runMs = 0;
  }

  setReducedMotion(pref: boolean): void {
    if (pref === this.reducedMotion) return;
    const before = this.level;
    this.reducedMotion = pref;
    this.notify(before);
  }

  /** Calls `listener` whenever `level` changes. Returns an unsubscribe function. */
  subscribe(listener: (level: EffectsLevel) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private applyRun(): void {
    const before = this.level;
    const next = nextEffectsLevel(this.runMs, this.fpsLevel, false);
    if (next !== this.fpsLevel) {
      this.fpsLevel = next;
      this.runMs = 0; // the next step needs its own 3 s
    }
    this.notify(before);
  }

  private notify(before: EffectsLevel): void {
    const after = this.level;
    if (after === before) return;
    for (const listener of [...this.listeners]) listener(after);
  }
}
