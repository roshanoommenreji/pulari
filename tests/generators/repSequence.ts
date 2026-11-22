import fc from 'fast-check';
import { DEFAULT_THRESHOLDS, type ThresholdConfig } from '../../src/detector/config';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose, THRESHOLD_EPSILON } from './bodyPose';

/**
 * Rep sequence generator for gaja-vadivu (squat).
 *
 * A sequence is a list of PoseFrames with strictly increasing timestamps,
 * built from a known number of full Rep_Cycles interleaved with partial
 * excursions, jitter and gaps. Both knees follow the same angle. Feed it to a
 * MoveDetector after calibration (or with a profile passed in directly).
 *
 * Counting rules the generator guarantees (and reports in `expectedCycles`):
 * - A full cycle goes rest (above `squat.straightDeg`) to depth (below
 *   `squat.bentDeg`) and back, and lasts at least `rep.minDurationMs`.
 * - With `tooFast`, every cycle lasts less than `rep.minDurationMs` and
 *   counts as 0.
 * - A partial excursion never reaches `squat.bentDeg` and counts as 0.
 * - A gap in the bottom position of `rep.graceMs` or more counts as 0 for that
 *   cycle (the counter resets). A shorter gap still counts.
 * - A gap at rest never changes the count.
 * - `startInMove` begins in the bent position. That first partial cycle never
 *   counts.
 * - Jitter is at most `jitterDeg`, which must be below `hysteresis.marginDeg`.
 *   Dwell values stay `jitterDeg` plus 1e-6 away from the thresholds, so
 *   jitter never changes which side of a threshold a dwell frame is on.
 *   Jitter during ramps may cross thresholds, which is the point.
 *
 * Smoothing lags the raw angles, so dwell times are long (hundreds of ms) to
 * let the filtered value settle. A depth within a few degrees of a threshold
 * may still not register after smoothing, so tests should treat `expectedCycles`
 * as an upper bound unless they use a margin.
 */

const FRAME_INTERVAL_MS = 33;
const REST_MS = 600;
const RAMP_MS = 400;
const BOTTOM_MS = 600;
const MIN_DEPTH_DEG = 80;
const MAX_ANGLE_DEG = 180;
const GAP_SAFETY_FRAMES = 2;
const LONG_GAP_EXTRA_MS = 2000;
const REST_GAP_MAX_MS = 3000;
const TOO_FAST_PHASES = 3;
const JITTER_FRACTION = 0.9;
const MAX_CYCLES = 4;
const MAX_EXTRA_SEGMENTS = 6;
const SEED_MAX = 0xffffffff;

/** A full cycle or a too-fast attempt. `bottomGapMs` inserts a measurement gap in the bottom position. */
export interface CycleSegment {
  kind: 'cycle';
  /** Knee angle at the bottom. Below `squat.bentDeg` by at least the jitter. */
  depthDeg: number;
  bottomGapMs?: number;
}

/** A dip that never reaches `squat.bentDeg`. */
export interface PartialSegment {
  kind: 'partial';
  /** Lowest knee angle. Above `squat.bentDeg` by at least the jitter. */
  peakDeg: number;
}

/** A gap in the frames while at rest. Followed by rest frames. */
export interface RestGapSegment {
  kind: 'restGap';
  gapMs: number;
}

export type RepSegment = CycleSegment | PartialSegment | RestGapSegment;

export interface RepPlan {
  segments: readonly RepSegment[];
  /** Rest knee angle. Above `squat.straightDeg` by at least the jitter. */
  restDeg: number;
  /** Largest jitter added to each knee angle, in degrees. Below `hysteresis.marginDeg`. */
  jitterDeg: number;
  /** Seed for the jitter. The same plan always gives the same frames. */
  seed: number;
  /** Begin in the bent position instead of at rest. */
  startInMove: boolean;
  /** Make every cycle shorter than `rep.minDurationMs`. */
  tooFast: boolean;
  /** Also produce world landmarks. */
  withWorld: boolean;
  startMs: number;
}

export interface RepSequence {
  frames: PoseFrame[];
  /** Number of cycles that must be allowed to count. The detector may emit fewer, never more. */
  expectedCycles: number;
  /** Number of cycle segments in the plan, whether or not they can count. */
  attemptedCycles: number;
  plan: RepPlan;
}

export interface RepSequenceConfig {
  readonly config?: ThresholdConfig;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / (SEED_MAX + 1);
  };
}

function framesFor(ms: number): number {
  return Math.max(1, Math.round(ms / FRAME_INTERVAL_MS));
}

function clampAngle(v: number): number {
  return Math.min(MAX_ANGLE_DEG, Math.max(0, v));
}

function checkPlan(plan: RepPlan, cfg: ThresholdConfig): void {
  const { bentDeg, straightDeg } = cfg.squat;
  const eps = THRESHOLD_EPSILON;
  if (!(plan.jitterDeg >= 0 && plan.jitterDeg < cfg.hysteresis.marginDeg)) {
    throw new RangeError('jitterDeg must be from 0 up to (not including) hysteresis.marginDeg');
  }
  if (plan.restDeg < straightDeg + plan.jitterDeg + eps || plan.restDeg > MAX_ANGLE_DEG) {
    throw new RangeError('restDeg must be above squat.straightDeg by more than the jitter');
  }
  for (const s of plan.segments) {
    if (s.kind === 'cycle' && (s.depthDeg > bentDeg - plan.jitterDeg - eps || s.depthDeg < 0)) {
      throw new RangeError('depthDeg must be below squat.bentDeg by more than the jitter');
    }
    if (s.kind === 'partial' && (s.peakDeg < bentDeg + plan.jitterDeg + eps || s.peakDeg > straightDeg - plan.jitterDeg - eps)) {
      throw new RangeError('peakDeg must stay between the thresholds by more than the jitter');
    }
  }
  if (plan.tooFast && cfg.rep.minDurationMs <= TOO_FAST_PHASES * FRAME_INTERVAL_MS) {
    throw new RangeError('rep.minDurationMs is too small to build a too-fast cycle');
  }
}

/** Builds the frames for a plan. Deterministic. Throws `RangeError` for a plan that breaks the rules above. */
export function buildRepSequence(plan: RepPlan, { config = DEFAULT_THRESHOLDS }: RepSequenceConfig = {}): RepSequence {
  checkPlan(plan, config);
  const random = mulberry32(plan.seed);
  const frames: PoseFrame[] = [];
  let t = plan.startMs;
  let last = plan.restDeg;

  const jitter = (): number => (random() * 2 - 1) * plan.jitterDeg;
  const emit = (angle: number): void => {
    frames.push(
      buildBodyPose({
        kneeLeftDeg: clampAngle(angle + jitter()),
        kneeRightDeg: clampAngle(angle + jitter()),
        timestampMs: t,
        withWorld: plan.withWorld,
      }),
    );
    t += FRAME_INTERVAL_MS;
    last = angle;
  };
  const dwell = (angle: number, count: number): void => {
    for (let i = 0; i < count; i++) emit(angle);
  };
  const ramp = (to: number, count: number): void => {
    const from = last;
    for (let i = 1; i <= count; i++) emit(from + ((to - from) * i) / count);
  };
  const gap = (ms: number): void => {
    t += ms;
  };

  const rampFrames = framesFor(RAMP_MS);
  const restFrames = framesFor(REST_MS);
  const bottomMs = Math.max(BOTTOM_MS, config.rep.minDurationMs);
  const bottomFrames = framesFor(bottomMs);
  const tooFastPhase = Math.floor((Math.ceil(config.rep.minDurationMs / FRAME_INTERVAL_MS) - 1) / TOO_FAST_PHASES);

  let expectedCycles = 0;
  let attemptedCycles = 0;

  if (plan.startInMove) {
    const firstDepth = plan.segments.find((s): s is CycleSegment => s.kind === 'cycle')?.depthDeg;
    const bent = firstDepth ?? config.squat.bentDeg - plan.jitterDeg - THRESHOLD_EPSILON - 1;
    last = bent;
    dwell(bent, bottomFrames);
    ramp(plan.restDeg, rampFrames);
  }
  dwell(plan.restDeg, restFrames);

  for (const seg of plan.segments) {
    if (seg.kind === 'restGap') {
      gap(seg.gapMs);
      dwell(plan.restDeg, restFrames);
      continue;
    }
    if (seg.kind === 'partial') {
      ramp(seg.peakDeg, rampFrames);
      dwell(seg.peakDeg, framesFor(RAMP_MS));
      ramp(plan.restDeg, rampFrames);
      dwell(plan.restDeg, restFrames);
      continue;
    }
    attemptedCycles++;
    if (plan.tooFast) {
      ramp(seg.depthDeg, tooFastPhase);
      dwell(seg.depthDeg, tooFastPhase);
      ramp(plan.restDeg, tooFastPhase);
    } else {
      const bottomGap = seg.bottomGapMs;
      ramp(seg.depthDeg, rampFrames);
      if (bottomGap === undefined) {
        dwell(seg.depthDeg, bottomFrames);
      } else {
        dwell(seg.depthDeg, Math.ceil(bottomFrames / 2));
        gap(bottomGap);
        dwell(seg.depthDeg, Math.floor(bottomFrames / 2));
      }
      ramp(plan.restDeg, rampFrames);
      if (bottomGap === undefined || bottomGap < config.rep.graceMs) expectedCycles++;
    }
    dwell(plan.restDeg, restFrames);
  }

  return { frames, expectedCycles, attemptedCycles, plan };
}

export interface RepSequenceOptions extends RepSequenceConfig {
  /** Full cycles always present. Default 1 to 4 (at least 1 so a sequence can count). */
  cycles?: { min?: number; max?: number };
  /** Add partial excursions between cycles. Default true. */
  partials?: boolean;
  /** Add gaps at rest and in the bottom position. Default true. */
  gaps?: boolean;
  /** Add jitter below the hysteresis margin. Default true. */
  jitter?: boolean;
  /** Make every cycle shorter than `rep.minDurationMs`. Default false. */
  tooFast?: boolean;
  /** Allow `startInMove`. Default true. */
  startInMove?: boolean;
  /** Fix world landmarks on or off. Omit to vary. */
  withWorld?: boolean;
}

/** A plan with a chosen mix of cycles, partial excursions, jitter and gaps. */
export function repPlan(opts: RepSequenceOptions = {}): fc.Arbitrary<RepPlan> {
  const cfg = opts.config ?? DEFAULT_THRESHOLDS;
  const { bentDeg, straightDeg } = cfg.squat;
  const eps = THRESHOLD_EPSILON;
  const minCycles = opts.cycles?.min ?? 1;
  const maxCycles = Math.max(minCycles, opts.cycles?.max ?? MAX_CYCLES);
  const withJitter = opts.jitter ?? true;
  const withGaps = opts.gaps ?? true;
  const jitterMax = cfg.hysteresis.marginDeg * JITTER_FRACTION;

  return fc
    .record({
      jitterDeg: withJitter ? fc.double({ min: 0, max: jitterMax, noNaN: true }) : fc.constant(0),
      seed: fc.integer({ min: 0, max: SEED_MAX }),
      startInMove: opts.startInMove === false ? fc.constant(false) : fc.boolean(),
      withWorld: opts.withWorld === undefined ? fc.boolean() : fc.constant(opts.withWorld),
      startMs: fc.integer({ min: 0, max: 100000 }),
    })
    .chain(({ jitterDeg, ...rest }) => {
      const depth = fc.double({ min: MIN_DEPTH_DEG, max: bentDeg - jitterDeg - eps, noNaN: true });
      const bottomGap = withGaps
        ? fc.oneof(
            { weight: 3, arbitrary: fc.constant(undefined) },
            {
              weight: 1,
              arbitrary: fc.integer({
                min: FRAME_INTERVAL_MS + 1,
                max: cfg.rep.graceMs - GAP_SAFETY_FRAMES * FRAME_INTERVAL_MS,
              }),
            },
            {
              weight: 1,
              arbitrary: fc.integer({
                min: cfg.rep.graceMs + GAP_SAFETY_FRAMES * FRAME_INTERVAL_MS,
                max: cfg.rep.graceMs + LONG_GAP_EXTRA_MS,
              }),
            },
          )
        : fc.constant(undefined);
      const cycle: fc.Arbitrary<CycleSegment> = fc
        .record({ depthDeg: depth, bottomGapMs: bottomGap })
        .map(({ depthDeg, bottomGapMs }) =>
          bottomGapMs === undefined ? { kind: 'cycle', depthDeg } : { kind: 'cycle', depthDeg, bottomGapMs },
        );
      const partial: fc.Arbitrary<PartialSegment> = fc
        .double({ min: bentDeg + jitterDeg + eps, max: straightDeg - jitterDeg - eps, noNaN: true })
        .map((peakDeg) => ({ kind: 'partial', peakDeg }));
      const restGap: fc.Arbitrary<RestGapSegment> = fc
        .integer({ min: FRAME_INTERVAL_MS + 1, max: REST_GAP_MAX_MS })
        .map((gapMs) => ({ kind: 'restGap', gapMs }));
      const others: Array<fc.Arbitrary<RepSegment>> = [];
      if (opts.partials ?? true) others.push(partial);
      if (withGaps) others.push(restGap);
      const segments =
        others.length === 0
          ? fc.array(cycle, { minLength: minCycles, maxLength: maxCycles })
          : fc
              .tuple(
                fc.array(cycle, { minLength: minCycles, maxLength: maxCycles }),
                fc.array(fc.oneof(...others), { maxLength: MAX_EXTRA_SEGMENTS }),
                fc.infiniteStream(fc.nat()),
              )
              .map(([cycles, extras, picks]) => {
                // Interleave: each extra goes to a random position among the cycles.
                const out: RepSegment[] = [...cycles];
                const it = picks[Symbol.iterator]();
                for (const extra of extras) {
                  const at = (it.next().value as number) % (out.length + 1);
                  out.splice(at, 0, extra);
                }
                return out;
              });
      return fc.record({
        segments,
        restDeg: fc.double({ min: straightDeg + jitterDeg + eps, max: MAX_ANGLE_DEG, noNaN: true }),
        jitterDeg: fc.constant(jitterDeg),
        seed: fc.constant(rest.seed),
        startInMove: fc.constant(rest.startInMove),
        tooFast: fc.constant(opts.tooFast ?? false),
        withWorld: fc.constant(rest.withWorld),
        startMs: fc.constant(rest.startMs),
      });
    });
}

/**
 * Frame sequences with a known number of full cycles, partial excursions,
 * jitter and gaps. `expectedCycles` is the most `rep-completed` events a
 * correct detector may emit.
 */
export function repSequence(opts: RepSequenceOptions = {}): fc.Arbitrary<RepSequence> {
  return repPlan(opts).map((plan) => buildRepSequence(plan, opts.config === undefined ? {} : { config: opts.config }));
}
