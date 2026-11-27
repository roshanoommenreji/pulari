/**
 * Recorder logic for the dev-only Fixture_Recorder (Requirement 20).
 *
 * Pure logic: no DOM, no camera, no audio, no clock of its own. The page passes
 * in frames and timestamps (the Pose_Adapter's clock) from outside, which makes
 * this testable with a fake adapter.
 *
 * State machine: idle -> countdown -> neutral -> move -> stopped. The final
 * `outcome` is `stopped` (a Fixture can be built), `failed` (calibration
 * failed) or `stopped-early` (Stop before the move period had a frame). Failed
 * and stopped-early save nothing.
 *
 * The Neutral_Segment is defined by the detector, not by a fixed duration: a
 * MoveDetector is fed the neutral frames exactly as tests/helpers/replayer.ts
 * does, and the frame that produces `calibration-complete` is the last neutral
 * frame (20.14, 20.24).
 */
import { FIXTURE_FORMAT_VERSION, MoveDetector, serializeFixture } from '../../src/detector';
import type {
  DetectorEvent,
  Fixture,
  FixtureExpected,
  FixtureFrame,
  Landmark,
  MoveId,
  PartialThresholdConfig,
  PlayMode,
  PoseFrame,
} from '../../src/detector';

export type RecorderPhase = 'idle' | 'countdown' | 'neutral' | 'move' | 'stopped';

/** How a recording ended. `undefined` while idle or running. */
export type RecorderOutcome = 'stopped' | 'failed' | 'stopped-early';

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

export const DEFAULT_COUNTDOWN_SECONDS = 10;
export const DEFAULT_MOVE_DURATION_MS = 30000;
const MS_PER_SECOND = 1000;

/** Message shown when calibration fails (20.18). */
export const CALIBRATION_FAILED_MESSAGE =
  'Stand still with your whole body in view, then try again.';

/** Message shown when Stop is pressed before the move period has a frame (20.16). */
export const STOPPED_EARLY_MESSAGE =
  'Stopped before the move period had any frames. Nothing was saved.';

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
  | { kind: 'calibration-failed'; message: string }
  | { kind: 'no-frames'; message: string };

export type LabelValidation =
  | { ok: true; moveId: MoveId; playMode: PlayMode }
  | { ok: false; error: RecorderError };

export type StartResult = { ok: true } | { ok: false; error: RecorderError };

export type StopResult =
  | { ok: true; fixture: Fixture; text: string; frameCount: number; durationMs: number; byteSize: number }
  | { ok: false; error: RecorderError };

/** Notifications for the page and the audio cues. */
export type RecorderEvent =
  | { type: 'phase-change'; from: RecorderPhase; to: RecorderPhase }
  | { type: 'neutral-started' }
  | { type: 'move-started' }
  | { type: 'stopped' }
  | { type: 'failed'; message: string }
  | { type: 'stopped-early'; message: string };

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
 * is the number of neutral frames (up to and including the calibration-complete
 * frame), so it is the index of the first move frame. The fixture has no name
 * and no image data.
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
  /** Countdown length in seconds. Default 10. */
  countdownSeconds?: number;
  /** Move period length in milliseconds, from the first move frame. Default 30000. */
  moveDurationMs?: number;
  /** Detector config overrides. Defaults to the default Threshold_Config, like the replayer. */
  detectorConfig?: PartialThresholdConfig;
}

const textEncoder = new TextEncoder();

export class RecorderState {
  private phaseValue: RecorderPhase = 'idle';
  private outcomeValue: RecorderOutcome | undefined;
  private messageValue: string | undefined;
  private countdownSeconds: number;
  private moveDurationMs: number;
  private readonly detectorConfig: PartialThresholdConfig | undefined;
  private detector: MoveDetector | undefined;
  private validated: { moveId: MoveId; playMode: PlayMode } | undefined;
  private labels: RecorderLabels | undefined;
  private countdownEndMs = 0;
  private lastNowMs = 0;
  private neutralFrames: PoseFrame[] = [];
  private moveFrames: PoseFrame[] = [];
  private listeners: Array<(event: RecorderEvent) => void> = [];

  constructor(options: RecorderOptions = {}) {
    this.countdownSeconds = options.countdownSeconds ?? DEFAULT_COUNTDOWN_SECONDS;
    this.moveDurationMs = options.moveDurationMs ?? DEFAULT_MOVE_DURATION_MS;
    this.detectorConfig = options.detectorConfig;
  }

  get phase(): RecorderPhase {
    return this.phaseValue;
  }

  /** How the last recording ended, or `undefined` while idle or running. */
  get outcome(): RecorderOutcome | undefined {
    return this.outcomeValue;
  }

  /** Failure or stopped-early message, or `undefined`. */
  get message(): string | undefined {
    return this.messageValue;
  }

  /** Prompt to show now, or undefined when idle, counting down or stopped. */
  get prompt(): string | undefined {
    if (this.phaseValue === 'neutral' && this.validated !== undefined) {
      return neutralPrompt(this.validated.playMode);
    }
    if (this.phaseValue === 'move') return MOVE_PROMPT;
    return undefined;
  }

  /** Whole seconds left in the countdown (rounded up), or 0 outside the countdown. */
  get countdownRemainingSeconds(): number {
    if (this.phaseValue !== 'countdown') return 0;
    return Math.max(0, Math.ceil((this.countdownEndMs - this.lastNowMs) / MS_PER_SECOND));
  }

  /** Milliseconds since the first move frame, or 0 before the move period has a frame. */
  get moveElapsedMs(): number {
    const first = this.moveFrames[0];
    if (first === undefined) return 0;
    const last = this.moveFrames[this.moveFrames.length - 1] ?? first;
    const end = this.phaseValue === 'move' ? Math.max(this.lastNowMs, last.timestampMs) : last.timestampMs;
    return Math.max(0, end - first.timestampMs);
  }

  /** Recorded frames so far (neutral and move). Countdown frames are never included. */
  get frameCount(): number {
    return this.neutralFrames.length + this.moveFrames.length;
  }

  /** Recorded frames so far: neutral frames, then move frames. */
  get frames(): readonly PoseFrame[] {
    return [...this.neutralFrames, ...this.moveFrames];
  }

  /** Number of frames in the Neutral_Segment so far. */
  get neutralFrameCount(): number {
    return this.neutralFrames.length;
  }

  /** Sets the countdown length for the next recording. */
  setCountdownSeconds(seconds: number): void {
    this.countdownSeconds = seconds;
  }

  /** Sets the move period length for the next recording. */
  setMoveDurationMs(ms: number): void {
    this.moveDurationMs = ms;
  }

  /** Subscribes to notifications. Returns an unsubscribe function. */
  onEvent(listener: (event: RecorderEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(event: RecorderEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  private setPhase(to: RecorderPhase): void {
    const from = this.phaseValue;
    if (from === to) return;
    this.phaseValue = to;
    this.emit({ type: 'phase-change', from, to });
    if (to === 'move') this.emit({ type: 'move-started' });
  }

  private get running(): boolean {
    return (
      this.phaseValue === 'countdown' || this.phaseValue === 'neutral' || this.phaseValue === 'move'
    );
  }

  /**
   * Starts a recording with a countdown. Refuses without a Move_Id (20.9).
   * `nowMs` is on the frame clock.
   */
  start(labels: RecorderLabels, nowMs: number): StartResult {
    if (this.running) {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'A recording is already running.' },
      };
    }
    const check = validateLabels(labels);
    if (!check.ok) return check;
    this.validated = { moveId: check.moveId, playMode: check.playMode };
    this.labels = labels;
    this.outcomeValue = undefined;
    this.messageValue = undefined;
    this.detector = undefined;
    this.neutralFrames = [];
    this.moveFrames = [];
    this.lastNowMs = nowMs;
    this.countdownEndMs = nowMs + this.countdownSeconds * MS_PER_SECOND;
    this.phaseValue = 'idle';
    this.setPhase('countdown');
    if (this.countdownSeconds <= 0) this.beginNeutral();
    return { ok: true };
  }

  /** Creates a fresh detector and starts calibration, as the replayer does (20.13). */
  private beginNeutral(): void {
    if (this.validated === undefined) return;
    const detector = new MoveDetector(this.detectorConfig);
    detector.setPlayMode(this.validated.playMode);
    detector.startCalibration();
    this.detector = detector;
    this.setPhase('neutral');
    this.emit({ type: 'neutral-started' });
  }

  private fail(): void {
    this.neutralFrames = [];
    this.moveFrames = [];
    this.outcomeValue = 'failed';
    this.messageValue = CALIBRATION_FAILED_MESSAGE;
    this.detector = undefined;
    this.setPhase('stopped');
    this.emit({ type: 'failed', message: CALIBRATION_FAILED_MESSAGE });
  }

  private finish(): void {
    this.outcomeValue = 'stopped';
    this.detector = undefined;
    this.setPhase('stopped');
    this.emit({ type: 'stopped' });
  }

  private handleCalibrationEvents(events: readonly DetectorEvent[]): void {
    if (events.some((e) => e.type === 'calibration-failed')) {
      this.fail();
    } else if (events.some((e) => e.type === 'calibration-complete')) {
      // The frame that produced the profile is already the last neutral frame.
      this.setPhase('move');
    }
  }

  /**
   * Advances time. Ends the countdown, forwards the clock to the detector during
   * the neutral period (calibration timeout gives `failed`), and auto-stops the
   * move period once `moveDurationMs` has passed since the first move frame.
   */
  tick(nowMs: number): void {
    if (!this.running) return;
    this.lastNowMs = Math.max(this.lastNowMs, nowMs);
    if (this.phaseValue === 'countdown' && nowMs >= this.countdownEndMs) {
      this.beginNeutral();
    }
    if (this.phaseValue === 'neutral' && this.detector !== undefined) {
      this.handleCalibrationEvents(this.detector.tick(nowMs));
    }
    if (this.phaseValue === 'move') this.checkAutoStop(nowMs);
  }

  private checkAutoStop(timestampMs: number): void {
    const first = this.moveFrames[0];
    if (first !== undefined && timestampMs - first.timestampMs >= this.moveDurationMs) {
      this.finish();
    }
  }

  /**
   * Handles one Pose_Frame. Countdown frames are ignored (not recorded, not fed
   * to the detector, 20.17). Neutral frames are recorded and fed to the
   * detector. Move frames are recorded only. Ignored when not recording.
   */
  onFrame(frame: PoseFrame): void {
    if (!this.running) return;
    this.lastNowMs = Math.max(this.lastNowMs, frame.timestampMs);
    if (this.phaseValue === 'countdown') {
      if (frame.timestampMs < this.countdownEndMs) return;
      this.beginNeutral();
    }
    if (this.phaseValue === 'neutral' && this.detector !== undefined) {
      this.neutralFrames.push(frame);
      this.handleCalibrationEvents(this.detector.processFrame(frame));
      return;
    }
    if (this.phaseValue === 'move') {
      this.moveFrames.push(frame);
      this.checkAutoStop(frame.timestampMs);
    }
  }

  /**
   * Stops the recording and returns the result. Before the move period has a
   * frame it saves nothing (`stopped-early`, 20.16). After an automatic stop it
   * returns the saved result again. After a failure it returns the failure.
   */
  stop(nowMs: number): StopResult {
    if (this.phaseValue === 'stopped') return this.buildResult();
    if (!this.running) {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'No recording is running.' },
      };
    }
    this.lastNowMs = Math.max(this.lastNowMs, nowMs);
    if (this.phaseValue !== 'move' || this.moveFrames.length === 0) {
      this.neutralFrames = [];
      this.moveFrames = [];
      this.outcomeValue = 'stopped-early';
      this.messageValue = STOPPED_EARLY_MESSAGE;
      this.detector = undefined;
      this.setPhase('stopped');
      this.emit({ type: 'stopped-early', message: STOPPED_EARLY_MESSAGE });
    } else {
      this.finish();
    }
    return this.buildResult();
  }

  private buildResult(): StopResult {
    if (this.outcomeValue === 'failed') {
      return { ok: false, error: { kind: 'calibration-failed', message: CALIBRATION_FAILED_MESSAGE } };
    }
    if (this.outcomeValue === 'stopped-early') {
      return { ok: false, error: { kind: 'stopped-early', message: STOPPED_EARLY_MESSAGE } };
    }
    if (this.outcomeValue !== 'stopped' || this.validated === undefined || this.labels === undefined) {
      return { ok: false, error: { kind: 'invalid-state', message: 'No recording is available.' } };
    }
    const fixture = this.toFixture();
    const text = serializeFixture(fixture);
    const first = this.neutralFrames[0];
    const last = this.moveFrames[this.moveFrames.length - 1];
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

  /** Builds the Fixture from neutral and move frames. Throws unless the outcome is `stopped`. */
  toFixture(): Fixture {
    if (this.outcomeValue !== 'stopped' || this.validated === undefined || this.labels === undefined) {
      throw new Error('No saved recording: the outcome is not "stopped".');
    }
    return buildFixture({
      moveId: this.validated.moveId,
      playMode: this.validated.playMode,
      labels: this.labels,
      neutralFrames: this.neutralFrames,
      moveFrames: this.moveFrames,
    });
  }

  /** Returns to idle so a new recording can start. */
  reset(): void {
    this.phaseValue = 'idle';
    this.outcomeValue = undefined;
    this.messageValue = undefined;
    this.validated = undefined;
    this.labels = undefined;
    this.detector = undefined;
    this.neutralFrames = [];
    this.moveFrames = [];
  }
}
