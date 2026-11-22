import fc from 'fast-check';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose, shoulderWidthFraction, imageSize } from './bodyPose';

/**
 * Hold sequence generator (Pranamasana, the only registered hold pose for now).
 *
 * A sequence is a run of spans at one constant frame interval `dtMs`. A valid
 * span is a pose the evaluator accepts. An invalid span is a pose it rejects.
 * The known timing comes from the span lengths alone, so the expected result
 * does not depend on running the tracker.
 *
 * Timing model, matching the HoldTracker (raw measurements, no smoothing):
 * - The hold starts on the first valid frame and earns nothing for it.
 * - Every later frame of the same valid span earns `min(dtMs, maxFrameGapMs)`.
 *   The first valid frame after an invalid span earns nothing.
 * - An invalid span of `k` frames lasts `k * dtMs` (first invalid frame to the
 *   next valid frame). The hold survives when `k * dtMs <= graceMs` and breaks
 *   otherwise. The break is reported on the first invalid frame whose time
 *   since the first invalid frame is above the grace, then the hold restarts
 *   from 0 at the next valid frame.
 * - The hold completes on the first credited frame where the total reaches the
 *   target. Frames after that are ignored.
 * - Invalid frames before the first valid frame have no effect.
 *
 * Sequences always end with a valid span, so a trailing invalid span never
 * leaves the break decision to a later tick. Replay the frames through the
 * HoldTracker (or the detector with a hold started) with `targetMs` and
 * `supportAid` from the result. Going through the Smoother would blur the
 * span edges, so the expected values are exact only for raw measurements.
 */

export type InvalidPoseKind = 'arms-down' | 'wrists-apart';

export interface HoldSpan {
  kind: 'valid' | 'invalid';
  /** Number of frames in the span. */
  frames: number;
  /** Timestamp of the first frame in the span. */
  startMs: number;
  /**
   * Valid span: time from its first to its last frame, `(frames - 1) * dtMs`.
   * Invalid span: time from its first frame to the next valid frame, `frames * dtMs`.
   */
  durationMs: number;
}

export interface ExpectedProgress {
  timestampMs: number;
  holdMs: number;
}

export interface ExpectedHold {
  /** Whether a `hold-complete` event is expected. */
  completes: boolean;
  /** Timestamp of the frame that completes the hold. */
  completeAtMs: number | undefined;
  /** Timestamps of the expected `hold-broken` events, in order. */
  brokenAtMs: readonly number[];
  /** Expected `hold-progress` events: one per credited frame. */
  progress: readonly ExpectedProgress[];
  /** `holdMs` at the end of the sequence (the completed total when it completes). */
  finalHoldMs: number;
  /** Largest `holdMs` any run reached, before a break reset it. */
  maxRunHoldMs: number;
}

export interface HoldSequence {
  moveId: 'pranamasana';
  frames: readonly PoseFrame[];
  /** One flag per frame: true for a valid pose. Same length as `frames`. */
  frameValid: readonly boolean[];
  spans: readonly HoldSpan[];
  /** Constant interval between frames. */
  dtMs: number;
  /** Hold_Target to pass to `startHold`. */
  targetMs: number;
  /** Declared Support_Aid, to pass to `startHold`. */
  supportAid: boolean;
  /** Grace in force for this sequence. */
  graceMs: number;
  /** Largest frame gap that still earns time, from the config. */
  maxFrameGapMs: number;
  invalidPoseKind: InvalidPoseKind;
  expected: ExpectedHold;
}

export type HoldOutcome = 'complete' | 'incomplete' | 'any';

export interface HoldSequenceOptions {
  /**
   * `complete`: the hold must complete. `incomplete`: it must not complete.
   * `any`: the target is independent of the spans. Default `any`.
   */
  outcome?: HoldOutcome;
  /** Declare a Support_Aid (longer grace). Default false. */
  supportAid?: boolean;
  /** Include at least one invalid span longer than the grace. Default false (any). */
  requireBreak?: boolean;
  /** Maximum number of invalid spans. Default 5. */
  maxInvalidSpans?: number;
}

const MIN_DT_MS = 20;
const MAX_DT_MS = 400;
const MAX_START_MS = 100_000;
const MAX_LEADING_INVALID = 3;
const MAX_VALID_FRAMES = 40;
const MAX_LONG_EXTRA_FRAMES = 3;
const SEED_MAX = 1000;
const MIN_TARGET_MS = 1000;
const MAX_TARGET_MS = 6000;
const MAX_EXTRA_MS = 5000;

/** Wrist placements that sit well inside the Pranamasana entry tolerances. */
const VALID_BAND = { min: 0.2, max: 0.4 } as const;
const VALID_GAP_SWU = { min: 0, max: 0.2 } as const;
const APART_GAP_SWU = 2;

interface PoseShape {
  shoulderWidth: number;
  imageSize: { width: number; height: number };
  centre: { x: number; y: number };
  band: number;
  gap: number;
}

interface RawSequence {
  dtMs: number;
  startMs: number;
  leadingInvalid: number;
  firstValid: number;
  rest: ReadonlyArray<{ long: boolean; seed: number; valid: number }>;
  target: number;
  extra: number;
  invalidKind: InvalidPoseKind;
  pose: PoseShape;
}

function validFrame(shape: PoseShape, timestampMs: number): PoseFrame {
  return buildBodyPose({
    shoulderWidth: shape.shoulderWidth,
    imageSize: shape.imageSize,
    centre: shape.centre,
    timestampMs,
    wrists: { bandFraction: shape.band, gapSwu: shape.gap },
  });
}

function invalidFrame(shape: PoseShape, kind: InvalidPoseKind, timestampMs: number): PoseFrame {
  const base = {
    shoulderWidth: shape.shoulderWidth,
    imageSize: shape.imageSize,
    centre: shape.centre,
    timestampMs,
  };
  if (kind === 'arms-down') return buildBodyPose(base);
  return buildBodyPose({ ...base, wrists: { bandFraction: shape.band, gapSwu: APART_GAP_SWU } });
}

interface SpanShape {
  kind: 'valid' | 'invalid';
  frames: number;
}

/** Walks the spans with the timing model. Pure arithmetic on span lengths. */
function simulate(
  spans: readonly SpanShape[],
  dtMs: number,
  startMs: number,
  targetMs: number,
  graceMs: number,
  maxFrameGapMs: number,
): ExpectedHold & { holdAtValidSpanStart: number[] } {
  const credit = Math.min(dtMs, maxFrameGapMs);
  const graceFrames = Math.floor(graceMs / dtMs) + 1;
  const progress: ExpectedProgress[] = [];
  const brokenAtMs: number[] = [];
  const holdAtValidSpanStart: number[] = [];
  let hold = 0;
  let maxRunHoldMs = 0;
  let entered = false;
  let completeAtMs: number | undefined;
  let t = startMs;

  for (const span of spans) {
    if (completeAtMs !== undefined) break;
    if (span.kind === 'valid') {
      entered = true;
      holdAtValidSpanStart.push(hold);
      for (let j = 1; j < span.frames; j++) {
        hold += credit;
        const ts = t + j * dtMs;
        progress.push({ timestampMs: ts, holdMs: hold });
        if (hold >= targetMs) {
          completeAtMs = ts;
          break;
        }
      }
      maxRunHoldMs = Math.max(maxRunHoldMs, hold);
    } else if (entered && span.frames * dtMs > graceMs) {
      brokenAtMs.push(t + graceFrames * dtMs);
      hold = 0;
    }
    t += span.frames * dtMs;
  }

  return {
    completes: completeAtMs !== undefined,
    completeAtMs,
    brokenAtMs,
    progress,
    finalHoldMs: hold,
    maxRunHoldMs,
    holdAtValidSpanStart,
  };
}

function build(raw: RawSequence, opts: Required<HoldSequenceOptions>): HoldSequence {
  const { dtMs } = raw;
  const maxFrameGapMs = DEFAULT_THRESHOLDS.hold.maxFrameGapMs;
  const graceMs = opts.supportAid ? DEFAULT_THRESHOLDS.hold.supportedGraceMs : DEFAULT_THRESHOLDS.hold.graceMs;
  const credit = Math.min(dtMs, maxFrameGapMs);
  const shortMax = Math.floor(graceMs / dtMs);

  const shapes: SpanShape[] = [];
  if (raw.leadingInvalid > 0) shapes.push({ kind: 'invalid', frames: raw.leadingInvalid });
  shapes.push({ kind: 'valid', frames: raw.firstValid });
  raw.rest.forEach((r, i) => {
    const long = opts.requireBreak && i === 0 ? true : r.long;
    const frames = long ? shortMax + 1 + (r.seed % (MAX_LONG_EXTRA_FRAMES + 1)) : 1 + (r.seed % shortMax);
    shapes.push({ kind: 'invalid', frames }, { kind: 'valid', frames: r.valid });
  });
  if (opts.requireBreak && raw.rest.length === 0) {
    shapes.push({ kind: 'invalid', frames: shortMax + 1 }, { kind: 'valid', frames: 1 });
  }

  // Pick the target from the spans, so the outcome is known by construction.
  const probe = simulate(shapes, dtMs, raw.startMs, Number.POSITIVE_INFINITY, graceMs, maxFrameGapMs);
  let targetMs = raw.target;
  if (opts.outcome === 'incomplete') {
    targetMs = Math.max(MIN_TARGET_MS, probe.maxRunHoldMs + raw.extra);
  } else if (opts.outcome === 'complete') {
    // Lengthen the last valid span until the run that ends the sequence reaches the target.
    const last = shapes[shapes.length - 1] as SpanShape;
    const holdBefore = probe.holdAtValidSpanStart[probe.holdAtValidSpanStart.length - 1] as number;
    const needed = Math.ceil((targetMs - holdBefore) / credit) + 1;
    last.frames = Math.max(last.frames, needed);
  }

  const expected = simulate(shapes, dtMs, raw.startMs, targetMs, graceMs, maxFrameGapMs);

  const frames: PoseFrame[] = [];
  const frameValid: boolean[] = [];
  const spans: HoldSpan[] = [];
  let t = raw.startMs;
  for (const s of shapes) {
    const isValid = s.kind === 'valid';
    spans.push({
      kind: s.kind,
      frames: s.frames,
      startMs: t,
      durationMs: isValid ? (s.frames - 1) * dtMs : s.frames * dtMs,
    });
    for (let j = 0; j < s.frames; j++) {
      const ts = t + j * dtMs;
      frames.push(isValid ? validFrame(raw.pose, ts) : invalidFrame(raw.pose, raw.invalidKind, ts));
      frameValid.push(isValid);
    }
    t += s.frames * dtMs;
  }

  return {
    moveId: 'pranamasana',
    frames,
    frameValid,
    spans,
    dtMs,
    targetMs,
    supportAid: opts.supportAid,
    graceMs,
    maxFrameGapMs,
    invalidPoseKind: raw.invalidKind,
    expected: {
      completes: expected.completes,
      completeAtMs: expected.completeAtMs,
      brokenAtMs: expected.brokenAtMs,
      progress: expected.progress,
      finalHoldMs: expected.finalHoldMs,
      maxRunHoldMs: expected.maxRunHoldMs,
    },
  };
}

function poseShape(): fc.Arbitrary<PoseShape> {
  return fc.record({
    shoulderWidth: shoulderWidthFraction({ max: 0.15 }),
    imageSize: imageSize(),
    centre: fc.record({
      x: fc.double({ min: 0.3, max: 0.7, noNaN: true }),
      y: fc.double({ min: 0.3, max: 0.6, noNaN: true }),
    }),
    band: fc.double({ min: VALID_BAND.min, max: VALID_BAND.max, noNaN: true }),
    gap: fc.double({ min: VALID_GAP_SWU.min, max: VALID_GAP_SWU.max, noNaN: true }),
  });
}

/**
 * Pranamasana hold sequences with known timing. Frames have strictly
 * increasing integer timestamps at a constant interval of 20 to 400 ms.
 */
export function holdSequence(options: HoldSequenceOptions = {}): fc.Arbitrary<HoldSequence> {
  const opts: Required<HoldSequenceOptions> = {
    outcome: options.outcome ?? 'any',
    supportAid: options.supportAid ?? false,
    requireBreak: options.requireBreak ?? false,
    maxInvalidSpans: options.maxInvalidSpans ?? 5,
  };
  const raw = fc.record({
    dtMs: fc.integer({ min: MIN_DT_MS, max: MAX_DT_MS }),
    startMs: fc.integer({ min: 0, max: MAX_START_MS }),
    leadingInvalid: fc.integer({ min: 0, max: MAX_LEADING_INVALID }),
    firstValid: fc.integer({ min: 1, max: MAX_VALID_FRAMES }),
    rest: fc.array(
      fc.record({
        long: fc.boolean(),
        seed: fc.integer({ min: 0, max: SEED_MAX }),
        valid: fc.integer({ min: 1, max: MAX_VALID_FRAMES }),
      }),
      { maxLength: opts.maxInvalidSpans },
    ),
    target: fc.integer({ min: MIN_TARGET_MS, max: MAX_TARGET_MS }),
    extra: fc.integer({ min: 1, max: MAX_EXTRA_MS }),
    invalidKind: fc.constantFrom<InvalidPoseKind>('arms-down', 'wrists-apart'),
    pose: poseShape(),
  });
  return raw.map((r) => build(r, opts));
}
