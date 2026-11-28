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
import {
  FIXTURE_FORMAT_VERSION,
  MAX_NOTES_LENGTH,
  MoveDetector,
  serializeFixture,
} from '../../src/detector';
import type {
  DetectorEvent,
  Fixture,
  FixtureExpected,
  FixtureFrame,
  FixtureReplay,
  GuidanceKind,
  Landmark,
  MoveId,
  PartialThresholdConfig,
  PlayMode,
  PoseFrame,
  Side,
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
  /** Expected hold-complete count. Defaults from the result (complete 1, broken 0). */
  completeCount?: number;
  /** Expected hold-broken count. Defaults from the result (complete 0, broken 1). */
  brokenCount?: number;
  /** Expected left and right rep counts. Both must be given to be used. */
  perSide?: { left?: number; right?: number };
  /** Ordered guidance kinds. When defined, the outcome is guidance and the list must not be empty. */
  expectedGuidance?: readonly GuidanceKind[];
  /** Side for sided holds in standing mode. */
  side?: Side | '';
  /** Support_Aid for sided holds in standing mode. */
  supportAid?: boolean;
  /** Optional Hold_Target in milliseconds, for hold moves. */
  targetMs?: number;
  /** Free text, trimmed, omitted when empty, at most 500 characters. */
  notes?: string;
}

/** Rep moves that can carry per-side counts. */
export const PER_SIDE_MOVE_IDS: readonly MoveId[] = ['ashva-vadivu', 'kalari-leg-swing', 'side-dodge'];

/** Holds that need a side and a Support_Aid value in standing mode. */
export const SIDED_HOLD_MOVE_IDS: readonly MoveId[] = ['virabhadrasana-ii', 'vrikshasana'];

/** Smallest Hold_Target the recorder accepts, in milliseconds. */
export const MIN_TARGET_MS = 1000;

/** Normalised copy of the labels taken when a recording starts. */
export interface RecordingLabelsSnapshot {
  moveId: MoveId;
  playMode: PlayMode;
  expected: FixtureExpected;
  /** Same text as the expected result shown on the page. */
  expectedText: string;
  replay?: FixtureReplay;
  notes?: string;
}

export type RecorderError =
  | { kind: 'missing-move-id'; message: string }
  | { kind: 'invalid-move-id'; message: string }
  | { kind: 'invalid-play-mode'; message: string }
  | { kind: 'invalid-expected'; message: string }
  | { kind: 'missing-side'; message: string }
  | { kind: 'invalid-target-ms'; message: string }
  | { kind: 'invalid-hold-counts'; message: string }
  | { kind: 'invalid-per-side'; message: string }
  | { kind: 'per-side-mismatch'; message: string }
  | { kind: 'missing-guidance'; message: string }
  | { kind: 'notes-too-long'; message: string }
  | { kind: 'invalid-state'; message: string }
  | { kind: 'stopped-early'; message: string }
  | { kind: 'calibration-failed'; message: string }
  | { kind: 'no-frames'; message: string };

export type LabelValidation =
  | { ok: true; moveId: MoveId; playMode: PlayMode; snapshot: RecordingLabelsSnapshot }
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
  const notes = (labels.notes ?? '').trim();
  if (notes.length > MAX_NOTES_LENGTH) {
    return fail('notes-too-long', `Notes must be at most ${MAX_NOTES_LENGTH} characters.`);
  }
  const expected = buildExpected(moveId, labels);
  if (!expected.ok) return expected;

  const replay = buildReplay(moveId, labels);
  if (!replay.ok) return replay;

  const snapshot: RecordingLabelsSnapshot = {
    moveId,
    playMode: labels.playMode,
    expected: expected.expected,
    expectedText: describeExpected(expected.expected),
  };
  if (replay.replay !== undefined) snapshot.replay = replay.replay;
  if (notes !== '') snapshot.notes = notes;
  return { ok: true, moveId, playMode: labels.playMode, snapshot };
}

type Failure = { ok: false; error: RecorderError };

function fail(kind: RecorderError['kind'], message: string): Failure {
  return { ok: false, error: { kind, message } };
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function buildExpected(
  moveId: MoveId,
  labels: RecorderLabels,
): { ok: true; expected: FixtureExpected } | Failure {
  if (labels.expectedGuidance !== undefined) {
    if (labels.expectedGuidance.length === 0) {
      return fail('missing-guidance', 'Choose at least one expected guidance kind.');
    }
    return {
      ok: true,
      expected: { kind: 'guidance', events: labels.expectedGuidance.map((kind) => ({ kind })) },
    };
  }
  if (isHoldMove(moveId)) {
    const result = labels.expectedHoldResult;
    if (result !== 'complete' && result !== 'broken') {
      return fail('invalid-expected', 'Choose an expected hold result: complete or broken.');
    }
    const defaults = defaultHoldCounts(result);
    const completeCount = labels.completeCount ?? defaults.completeCount;
    const brokenCount = labels.brokenCount ?? defaults.brokenCount;
    if (!isCount(completeCount) || !isCount(brokenCount)) {
      return fail(
        'invalid-hold-counts',
        'Expected hold-complete and hold-broken counts must be whole numbers of 0 or more.',
      );
    }
    return { ok: true, expected: { kind: 'hold', result, completeCount, brokenCount } };
  }
  const count = labels.expectedReps;
  if (count === undefined || !isCount(count)) {
    return fail('invalid-expected', 'Enter an expected rep count as a whole number of 0 or more.');
  }
  const perSide = labels.perSide;
  if (PER_SIDE_MOVE_IDS.includes(moveId) && perSide !== undefined) {
    const { left, right } = perSide;
    if (left === undefined && right === undefined) return { ok: true, expected: { kind: 'reps', count } };
    if (!isCount(left) || !isCount(right)) {
      return fail(
        'invalid-per-side',
        'Give both the left and the right rep count, as whole numbers of 0 or more.',
      );
    }
    if (left + right !== count) {
      return fail(
        'per-side-mismatch',
        `Per-side counts add up to ${left + right}, but the expected rep count is ${count}.`,
      );
    }
    return { ok: true, expected: { kind: 'reps', count, perSide: { left, right } } };
  }
  return { ok: true, expected: { kind: 'reps', count } };
}

/** `replay` is written for hold moves only, and only with the values that are present. */
function buildReplay(
  moveId: MoveId,
  labels: RecorderLabels,
): { ok: true; replay: FixtureReplay | undefined } | Failure {
  if (!isHoldMove(moveId) || labels.expectedGuidance !== undefined) {
    return { ok: true, replay: undefined };
  }
  const replay: FixtureReplay = {};
  if (labels.playMode === 'standing' && SIDED_HOLD_MOVE_IDS.includes(moveId)) {
    if (labels.side !== 'left' && labels.side !== 'right') {
      return fail('missing-side', 'Select the side before recording.');
    }
    replay.side = labels.side;
    if (labels.supportAid !== undefined) replay.supportAid = labels.supportAid;
  }
  if (labels.targetMs !== undefined) {
    if (!Number.isInteger(labels.targetMs) || labels.targetMs < MIN_TARGET_MS) {
      return fail(
        'invalid-target-ms',
        `Hold_Target must be a whole number of at least ${MIN_TARGET_MS} ms.`,
      );
    }
    replay.targetMs = labels.targetMs;
  }
  return { ok: true, replay: Object.keys(replay).length === 0 ? undefined : replay };
}

/** Text for the label panel: the expected result of the recording. */
export function describeExpected(expected: FixtureExpected): string {
  switch (expected.kind) {
    case 'reps': {
      const base = `${expected.count} ${expected.count === 1 ? 'rep' : 'reps'}`;
      return expected.perSide === undefined
        ? base
        : `${base} (left ${expected.perSide.left}, right ${expected.perSide.right})`;
    }
    case 'hold':
      return `hold ${expected.result}`;
    case 'guidance':
      return `guidance: ${expected.events.map((e) => e.kind).join(', ')}`;
  }
}

/** Labels with nothing chosen and Play_Mode standing (20.28). */
export function blankLabels(): RecorderLabels {
  return { moveId: '', playMode: 'standing' };
}

function copyLabels(labels: RecorderLabels): RecorderLabels {
  const copy: RecorderLabels = { ...labels };
  if (labels.perSide !== undefined) copy.perSide = { ...labels.perSide };
  if (labels.expectedGuidance !== undefined) copy.expectedGuidance = [...labels.expectedGuidance];
  return copy;
}

function copySnapshot(s: RecordingLabelsSnapshot): RecordingLabelsSnapshot {
  const out: RecordingLabelsSnapshot = {
    moveId: s.moveId,
    playMode: s.playMode,
    expected: JSON.parse(JSON.stringify(s.expected)) as FixtureExpected,
    expectedText: s.expectedText,
  };
  if (s.replay !== undefined) out.replay = { ...s.replay };
  if (s.notes !== undefined) out.notes = s.notes;
  return out;
}

function toExpected(moveId: MoveId, labels: RecorderLabels): FixtureExpected {
  const result = buildExpected(moveId, labels);
  if (!result.ok) throw new Error(result.error.message);
  return result.expected;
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
  const replay = buildReplay(input.moveId, input.labels);
  if (!replay.ok) throw new Error(replay.error.message);
  const notes = (input.labels.notes ?? '').trim();
  const fixture: Fixture = {
    formatVersion: FIXTURE_FORMAT_VERSION,
    moveId: input.moveId,
    playMode: input.playMode,
    expected: toExpected(input.moveId, input.labels),
    neutralSegmentEnd: input.neutralFrames.length,
    frames: [...input.neutralFrames, ...input.moveFrames].map(toFixtureFrame),
  };
  if (replay.replay !== undefined) fixture.replay = replay.replay;
  if (notes !== '') fixture.notes = notes;
  return fixture;
}

export interface RecorderOptions {
  /** Countdown length in seconds. Default 10. */
  countdownSeconds?: number;
  /** Move period length in milliseconds, from the first move frame. Default 30000. */
  moveDurationMs?: number;
  /** Detector config overrides. Defaults to the default Threshold_Config, like the replayer. */
  detectorConfig?: PartialThresholdConfig;
}

/**
 * Options for `start()`. The camera source is the default. In file mode (20.34 to
 * 20.42) there is no countdown, the first `heldFrameCount` frames are the held
 * frames (the Neutral_Segment) and every later frame is a clip frame.
 */
export type RecorderStartOptions =
  | { source?: 'camera' }
  | { source: 'file'; heldFrameCount: number };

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
  private snapshot: RecordingLabelsSnapshot | undefined;
  private countdownEndMs = 0;
  private lastNowMs = 0;
  private neutralFrames: PoseFrame[] = [];
  private moveFrames: PoseFrame[] = [];
  private listeners: Array<(event: RecorderEvent) => void> = [];
  /** File mode: number of held frames H, or undefined in camera mode. */
  private fileHeldCount: number | undefined;
  /** File mode: true once the detector has produced the calibration profile. */
  private fileProfileReady = false;

  constructor(options: RecorderOptions = {}) {
    this.countdownSeconds = options.countdownSeconds ?? DEFAULT_COUNTDOWN_SECONDS;
    this.moveDurationMs = options.moveDurationMs ?? DEFAULT_MOVE_DURATION_MS;
    this.detectorConfig = options.detectorConfig;
  }

  get phase(): RecorderPhase {
    return this.phaseValue;
  }

  /**
   * Labels taken when the recording started (Move_Id, Play_Mode, expected
   * result text, replay, notes), or `undefined` before the first start. Stays
   * available after a stop so the page can show it next to the download.
   * Returns a copy.
   */
  get savedLabels(): RecordingLabelsSnapshot | undefined {
    return this.snapshot === undefined ? undefined : copySnapshot(this.snapshot);
  }

  /**
   * Labels the page puts back into its inputs after a save: nothing chosen,
   * Play_Mode standing (20.28). Does not touch the snapshot, which the page
   * shows first.
   */
  resetLabels(): RecorderLabels {
    return blankLabels();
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
    // File mode has no cues (20.34).
    if (to === 'move' && this.fileHeldCount === undefined) this.emit({ type: 'move-started' });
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
  start(labels: RecorderLabels, nowMs: number, options: RecorderStartOptions = {}): StartResult {
    if (this.running) {
      return {
        ok: false,
        error: { kind: 'invalid-state', message: 'A recording is already running.' },
      };
    }
    const check = validateLabels(labels);
    if (!check.ok) return check;
    let heldCount: number | undefined;
    if (options.source === 'file') {
      heldCount = options.heldFrameCount;
      if (!Number.isInteger(heldCount) || heldCount < 0) {
        return fail('invalid-state', 'The number of held frames must be a whole number of 0 or more.');
      }
    }
    this.fileHeldCount = heldCount;
    this.fileProfileReady = false;
    this.validated = { moveId: check.moveId, playMode: check.playMode };
    // Deep copy: later changes to the caller's labels cannot reach the recording (20.26).
    this.labels = copyLabels(labels);
    this.snapshot = copySnapshot(check.snapshot);
    this.outcomeValue = undefined;
    this.messageValue = undefined;
    this.detector = undefined;
    this.neutralFrames = [];
    this.moveFrames = [];
    this.lastNowMs = nowMs;
    this.countdownEndMs = nowMs + this.countdownSeconds * MS_PER_SECOND;
    this.phaseValue = 'idle';
    if (heldCount !== undefined) {
      // File mode: straight to neutral, no countdown phase.
      this.beginNeutral();
      // No held frames means no profile can ever appear.
      if (heldCount === 0) this.fail();
      return { ok: true };
    }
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
    if (this.fileHeldCount === undefined) this.emit({ type: 'neutral-started' });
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
      if (this.fileHeldCount !== undefined) {
        // File mode: the held frames after the profile frame stay in the Neutral_Segment.
        this.fileProfileReady = true;
        return;
      }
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
    if (this.fileHeldCount !== undefined) {
      // File mode: the clock is the frame timestamps, and processFrame already applies
      // calibration.timeoutMs to them. Wall time must not reach the detector.
      return;
    }
    if (this.phaseValue === 'neutral' && this.detector !== undefined) {
      this.handleCalibrationEvents(this.detector.tick(nowMs));
    }
    if (this.phaseValue === 'move') this.checkAutoStop(nowMs);
  }

  private checkAutoStop(timestampMs: number): void {
    // File mode: the end time bounds the recording, not "Record for (s)".
    if (this.fileHeldCount !== undefined) return;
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
      if (this.fileHeldCount !== undefined) {
        // After the profile, the remaining held frames are only recorded, as the replayer skips them.
        if (!this.fileProfileReady) this.handleCalibrationEvents(this.detector.processFrame(frame));
        if (this.phaseValue === 'neutral' && this.neutralFrames.length >= this.fileHeldCount) {
          if (this.fileProfileReady) this.setPhase('move');
          else this.fail();
        }
        return;
      }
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

  /**
   * File mode: the stepper reached the end time or the end of the clip. Auto-stops
   * with outcome `stopped` when the move period has a frame, else `stopped-early`
   * (nothing saved). Same result as `stop()`; after a stop it returns the saved result.
   */
  finishInput(): StopResult {
    return this.stop(this.lastNowMs);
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
    this.snapshot = undefined;
    this.detector = undefined;
    this.neutralFrames = [];
    this.moveFrames = [];
    this.fileHeldCount = undefined;
    this.fileProfileReady = false;
  }
}
