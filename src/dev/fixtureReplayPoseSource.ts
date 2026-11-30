// __PULARI_DEV_MARKER__
// Dev-only. Must never be statically imported from src/game or src/ui, and must not
// appear in the production build. Reads no files itself: fixtures are passed in.
import type { FixtureFrame, MoveId, PoseFrame, Side } from '../detector';
import type { MsClock } from '../game/clock';
import type { PoseSource, PoseSourceError, Unsubscribe } from '../game/poseSource';
import { DEFAULT_REPLAY_SPEED, selectFixture } from './fixtureSelection';
import type { FixtureAssignment } from './fixtureSelection';

/** Shortest real delay between two frames, so a replay never spins. */
const MIN_DELAY_MS = 1;
/** Gap used between the last and the first frame when a fixture has one frame only. */
const FALLBACK_FRAME_GAP_MS = 33;
/** Smallest step that keeps re-based timestamps strictly increasing. */
const TIMESTAMP_STEP_MS = 0.001;

/** Starts a timer and returns its cancel function. Injectable so tests need no real time. */
export type After = (ms: number, callback: () => void) => () => void;

export const realAfter: After = (ms, callback) => {
  const handle = setTimeout(callback, ms);
  return () => clearTimeout(handle);
};

export interface FixtureReplayOptions {
  readonly assignments: readonly FixtureAssignment[];
  /** The controller's clock. Frame timestamps are re-based onto it. */
  readonly clock: MsClock;
  /** 0.5, 1, 2 or 4. The delay between frames is divided by it (D44). Default 1. */
  readonly speed?: number;
  readonly after?: After;
  /** Receives the one message written when a Move has no usable fixture (D46). */
  readonly warn?: (message: string) => void;
  /** Files that could not be read or parsed. Added to the message. */
  readonly problems?: readonly string[];
}

function toPoseFrame(frame: FixtureFrame, timestampMs: number): PoseFrame {
  const toLandmarks = (list: NonNullable<FixtureFrame['world']>) =>
    list.map(([x, y, z, visibility]) => ({ x, y, z, visibility }));
  const out: PoseFrame = {
    timestampMs,
    imageSize: { width: frame.w, height: frame.h },
    image: toLandmarks(frame.image),
  };
  if (frame.world !== undefined) out.world = toLandmarks(frame.world);
  return out;
}

/** Average gap between frames, used where the loop wraps around. */
function loopGapMs(frames: readonly FixtureFrame[]): number {
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (first === undefined || last === undefined || frames.length < 2) return FALLBACK_FRAME_GAP_MS;
  const gap = (last.t - first.t) / (frames.length - 1);
  return gap > 0 ? gap : FALLBACK_FRAME_GAP_MS;
}

/**
 * Replays a fixture's frames through the PoseSource interface. Each frame keeps
 * the delay it had in the recording (divided by `speed`) and gets a timestamp
 * from the controller's clock, strictly increasing across loops. Before any Move
 * is selected it replays the first assigned fixture, so framing and the first
 * calibration have a body to see.
 */
export class FixtureReplayPoseSource implements PoseSource {
  private readonly options: FixtureReplayOptions;
  private readonly after: After;
  private readonly speed: number;
  private readonly frameListeners = new Set<(f: PoseFrame) => void>();
  private readonly errorListeners = new Set<(e: PoseSourceError) => void>();
  private active = false;
  private frames: readonly FixtureFrame[] = [];
  private index = 0;
  private lastTimestampMs = Number.NEGATIVE_INFINITY;
  private cancelTimer: (() => void) | undefined;
  /** Bumped by every restart and stop, so a timer from before can tell it is stale. */
  private generation = 0;

  constructor(options: FixtureReplayOptions) {
    this.options = options;
    this.after = options.after ?? realAfter;
    this.speed = options.speed ?? DEFAULT_REPLAY_SPEED;
  }

  start(): Promise<void> {
    if (!this.active) {
      this.active = true;
      const first = this.options.assignments[0];
      if (first === undefined) this.noFixture('any Move');
      else this.restart(first.fixture.frames);
    }
    return Promise.resolve();
  }

  stop(): void {
    this.active = false;
    this.generation += 1;
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    this.frames = [];
  }

  onFrame(cb: (f: PoseFrame) => void): Unsubscribe {
    this.frameListeners.add(cb);
    return () => {
      this.frameListeners.delete(cb);
    };
  }

  onError(cb: (e: PoseSourceError) => void): Unsubscribe {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  /** Restarts the first assigned fixture from its first frame (framing and the first calibration). */
  restartDefault(): void {
    if (!this.active) return;
    const first = this.options.assignments[0];
    if (first !== undefined) this.restart(first.fixture.frames);
  }

  /**
   * Switches to the fixture for `moveId` and restarts it from its first frame
   * (R21.2, R21.6, D47). With no fixture for the Move, no frames are sent and
   * one message is written (D46).
   */
  selectMove(moveId: MoveId, side?: Side): void {
    if (!this.active) return;
    const chosen = selectFixture(this.options.assignments, moveId, side);
    if (chosen === undefined) {
      this.noFixture(moveId);
      return;
    }
    this.restart(chosen.fixture.frames);
  }

  private noFixture(what: string): void {
    this.generation += 1;
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    this.frames = [];
    const problems = this.options.problems ?? [];
    const detail = problems.length > 0 ? ` Problems: ${problems.join('; ')}.` : '';
    (this.options.warn ?? ((m) => console.warn(m)))(
      `Fixture replay: no usable fixture for ${what}, so no frames are sent.${detail}`,
    );
  }

  private restart(frames: readonly FixtureFrame[]): void {
    this.generation += 1;
    this.cancelTimer?.();
    this.frames = frames;
    this.index = 0;
    this.schedule(0);
  }

  private schedule(delayMs: number): void {
    const generation = this.generation;
    this.cancelTimer = this.after(Math.max(MIN_DELAY_MS, delayMs), () => {
      if (generation === this.generation) this.emitNext();
    });
  }

  private emitNext(): void {
    if (!this.active) return;
    const frame = this.frames[this.index];
    if (frame === undefined) return;
    const generation = this.generation;
    const now = this.options.clock.nowMs();
    const timestampMs =
      now > this.lastTimestampMs ? now : this.lastTimestampMs + TIMESTAMP_STEP_MS;
    this.lastTimestampMs = timestampMs;
    const poseFrame = toPoseFrame(frame, timestampMs);
    for (const cb of [...this.frameListeners]) {
      if (!this.active || generation !== this.generation) return;
      cb(poseFrame);
    }
    // A listener may have stopped the source or switched Moves.
    if (!this.active || generation !== this.generation) return;
    const nextIndex = this.index + 1;
    const next = this.frames[nextIndex];
    const gapMs = next !== undefined ? next.t - frame.t : loopGapMs(this.frames);
    this.index = next !== undefined ? nextIndex : 0;
    this.schedule(gapMs / this.speed);
  }
}
