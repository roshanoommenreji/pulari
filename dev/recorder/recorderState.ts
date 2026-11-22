/**
 * Recorder logic for the dev-only Fixture_Recorder (Requirement 20).
 *
 * Pure logic: no DOM, no camera, no clock of its own. The page passes in
 * frames and timestamps from the Pose_Adapter, which makes this testable with
 * a fake adapter.
 *
 * State machine: idle -> neutral -> move -> stopped.
 */
import {
  DEFAULT_THRESHOLDS,
  FIXTURE_FORMAT_VERSION,
  serializeFixture,
} from '../../src/detector';
import type {
  Fixture,
  FixtureExpected,
  FixtureFrame,
  Landmark,
  MoveId,
  PlayMode,
  PoseFrame,
} from '../../src/detector';

export type RecorderPhase = 'idle' | 'neutral' | 'move' | 'stopped';

export const REP_MOVE_IDS: readonly MoveId[] = [
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
];

export const HOLD_MOVE_IDS: readonly MoveId[] = [
  'pranamasana',
  'hasta-uttanasana',
  'standing-forward-bend',
  'virabhadrasana-ii',
  'vrikshasana',
];

export const ALL_MOVE_IDS: readonly MoveId[] = [...REP_MOVE_IDS, ...HOLD_MOVE_IDS];

export const PLAY_MODES: readonly PlayMode[] = ['standing', 'seated'];

/** Labels the developer chooses before recording. There is no name field. */
export interface RecorderLabels {
  /** Empty or undefined means "not selected". */
  moveId?: MoveId | '';
  playMode: PlayMode;
  /** Expected rep count, for rep moves. */
  expectedReps?: number;
  /** Expected hold result, for hold moves. */
  expectedHoldResult?: 'complete' | 'broken';
}

export type RecorderError =
  | { kind: 'missing-move-id'; message: string }
  | { kind: 'invalid-move-id'; message: string }
  | { kind: 'invalid-play-mode'; message: string }
  | { kind: 'invalid-expected'; message: string }
  | { kind: 'invalid-state'; message: string }
  | { kind: 'stopped-early'; message: string }
  | { kind: 'no-frames'; message: string };

export type LabelValidation =
  | { ok: true; moveId: MoveId; playMode: PlayMode }
  | { ok: false; error: RecorderError };

export type StartResult = { ok: true } | { ok: false; error: RecorderError };

export type StopResult =
  | { ok: true; fixture: Fixture; text: string; frameCount: number; durationMs: number; byteSize: number }
  | { ok: false; error: RecorderError };

/** Default expected hold counts: complete is {1, 0}, broken is {0, 1}. */
export function defaultHoldCounts(result: 'complete' | 'broken'): {
  completeCount: number;
  brokenCount: number;
} {
  return result === 'complete'
    ? { completeCount: 1, brokenCount: 0 }
    : { completeCount: 0, brokenCount: 1 };
}

/** Prompt for the neutral period: "stand still" or "sit still". */
export function neutralPrompt(playMode: PlayMode): string {
  return playMode === 'seated' ? 'sit still' : 'stand still';
}

export const MOVE_PROMPT = 'perform the move';

function isMoveId(v: unknown): v is MoveId {
  return ALL_MOVE_IDS.some((id) => id === v);
}

function isHoldMove(moveId: MoveId): boolean {
  return HOLD_MOVE_IDS.includes(moveId);
}

/** Move_Id is required (20.9). Play_Mode and the expected outcome must be valid. */
export function validateLabels(labels: RecorderLabels): LabelValidation {
  const moveId = labels.moveId;
  if (moveId === undefined || moveId === '') {
    return {
      ok: false,
      error: { kind: 'missing-move-id', message: 'Select a Move_Id before recording.' },
    };
  }
  if (!isMoveId(moveId)) {
    return {
      ok: false,
      error: { kind: 'invalid-move-id', message: `Unknown Move_Id: ${String(moveId)}.` },
    };
  }
  if (!PLAY_MODES.includes(labels.playMode)) {
    return {
      ok: false,
      error: { kind: 'invalid-play-mode', message: 'Play_Mode must be standing or seated.' },
    };
  }
  if (isHoldMove(moveId)) {
    const result = labels.expectedHoldResult;
    if (result !== 'complete' && result !== 'broken') {
      return {
        ok: false,
        error: {
          kind: 'invalid-expected',
          message: 'Choose an expected hold result: complete or broken.',
        },
      };
    }
  } else {
    const count = labels.expectedReps;
    if (count === undefined || !Number.isInteger(count) || count < 0) {
      return {
        ok: false,
        error: {
          kind: 'invalid-expected',
          message: 'Enter an expected rep count as a whole number of 0 or more.',
        },
      };
    }
  }
  return { ok: true, moveId, playMode: labels.playMode };
}

function toExpected(moveId: MoveId, labels: RecorderLabels): FixtureExpected {
  if (isHoldMove(moveId)) {
    const result = labels.expectedHoldResult === 'broken' ? 'broken' : 'complete';
    return { kind: 'hold', result, ...defaultHoldCounts(result) };
  }
  return { kind: 'reps', count: labels.expectedReps ?? 0 };
}

function toFixtureLandmarks(list: readonly Landmark[]): FixtureFrame['image'] {
  return list.map((l) => [l.x, l.y, l.z, l.visibility] as const);
}

/** Copies only numbers, the Image_Size and the timestamp. No image data. */
export function toFixtureFrame(frame: PoseFrame): FixtureFrame {
  const out: FixtureFrame = {
    t: frame.timestampMs,
    w: frame.imageSize.width,
    h: frame.imageSize.height,
    image: toFixtureLandmarks(frame.image),
  };
  return frame.world === undefined ? out : { ...out, world: toFixtureLandmarks(frame.world) };
}

/** Input for the fixture builder: the two recorded periods plus labels. */
export interface FixtureBuildInput {
  moveId: MoveId;
  playMode: PlayMode;
  labels: RecorderLabels;
  neutralFrames: readonly PoseFrame[];
  moveFrames: readonly PoseFrame[];
}

/**
 * Builds a Fixture from a neutral period and a move period. `neutralSegmentEnd`
 * is the number of neutral frames, so it is the index of the first move frame.
 * The fixture has no name and no image data.
 */
export function buildFixture(input: FixtureBuildInput): Fixture {
  return {
    formatVersion: FIXTURE_FORMAT_VERSION,
    moveId: input.moveId,
    playMode: input.playMode,
    expected: toExpected(input.moveId, input.labels),
    neutralSegmentEnd: input.neutralFrames.length,
    frames: [...input.neutralFrames, ...input.moveFrames].map(toFixtureFrame),
  };
}

export interface RecorderOptions {
  /** Neutral period length in milliseconds. Defaults to `calibration.durationMs`. */
  calibrationDurationMs?: number;
}

const textEncoder = new TextEncoder();

export class RecorderState {
  private phaseValue: RecorderPhase = 'idle';
  private readonly calibrationDurationMs: number;
  private validated: { moveId: MoveId; playMode: PlayMode } | undefined;
  private labels: RecorderLabels | undefined;
  private startMs = 0;
  private neutralFrames: PoseFrame[] = [];
  private moveFrames: PoseFrame[] = [];

  constructor(options: RecorderOptions = {}) {
    this.calibrationDurationMs =
      options.calibrationDurationMs ?? DEFAULT_THRESHOLDS.calibration.durationMs;
  }

  get phase(): RecorderPhase {
    return this.phaseValue;
  }

  /** Prompt to show now, or undefined when idle or stopped. */
  get prompt(): string | undefined {
    if (this.phaseValue === 'neutral' && this.validated !== undefined) {
      return neutralPrompt(this.validated.playMode);
    }
    if (this.phaseValue === 'move') return MOVE_PROMPT;
    return undefined;
  }

  get frameCount(): number {
    return this.neutralFrames.length + this.moveFrames.length;
  }

  /** Starts a recording. Refuses without a Move_Id (20.9). `nowMs` is on the frame clock. */
  start(labels: RecorderLabels, nowMs: number): StartResult {
    if (this.phaseValue === 'neutral' || this.phaseValue === 'move') {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'A recording is already running.' },
      };
    }
    const check = validateLabels(labels);
    if (!check.ok) return check;
    this.validated = { moveId: check.moveId, playMode: check.playMode };
    this.labels = labels;
    this.startMs = nowMs;
    this.neutralFrames = [];
    this.moveFrames = [];
    this.phaseValue = 'neutral';
    return { ok: true };
  }

  /** Moves from neutral to move once the calibration duration has elapsed (20.14). */
  tick(nowMs: number): void {
    if (this.phaseValue === 'neutral' && nowMs - this.startMs >= this.calibrationDurationMs) {
      this.phaseValue = 'move';
    }
  }

  /** Adds one Pose_Frame to the current period. Ignored when not recording. */
  addFrame(frame: PoseFrame): void {
    this.tick(frame.timestampMs);
    if (this.phaseValue === 'neutral') {
      this.neutralFrames.push(frame);
    } else if (this.phaseValue === 'move') {
      this.moveFrames.push(frame);
    }
  }

  /**
   * Stops the recording. Before the neutral period has ended it refuses to save
   * (20.16). Otherwise it builds the Fixture with `serializeFixture`.
   */
  stop(nowMs: number): StopResult {
    if (this.phaseValue !== 'neutral' && this.phaseValue !== 'move') {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'No recording is running.' },
      };
    }
    this.tick(nowMs);
    this.phaseValue = 'stopped';

    if (nowMs - this.startMs < this.calibrationDurationMs) {
      return {
        ok: false,
        error: {
          kind: 'stopped-early',
          message: `Stopped before the ${this.calibrationDurationMs} ms neutral period ended. Nothing was saved.`,
        },
      };
    }
    if (this.neutralFrames.length === 0 || this.moveFrames.length === 0) {
      return {
        ok: false,
        error: {
          kind: 'no-frames',
          message: 'The neutral period or the move period has no frames. Nothing was saved.',
        },
      };
    }
    if (this.validated === undefined || this.labels === undefined) {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'No labels were set.' },
      };
    }

    const fixture = buildFixture({
      moveId: this.validated.moveId,
      playMode: this.validated.playMode,
      labels: this.labels,
      neutralFrames: this.neutralFrames,
      moveFrames: this.moveFrames,
    });
    const text = serializeFixture(fixture);
    const frames = [...this.neutralFrames, ...this.moveFrames];
    const first = frames[0];
    const last = frames[frames.length - 1];
    const durationMs = first !== undefined && last !== undefined ? last.timestampMs - first.timestampMs : 0;
    return {
      ok: true,
      fixture,
      text,
      frameCount: fixture.frames.length,
      durationMs,
      byteSize: textEncoder.encode(text).length,
    };
  }

  /** Returns to idle so a new recording can start. */
  reset(): void {
    this.phaseValue = 'idle';
    this.validated = undefined;
    this.labels = undefined;
    this.neutralFrames = [];
    this.moveFrames = [];
  }
}
