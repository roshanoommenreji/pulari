/**
 * Per-player calibration (Requirement 16).
 *
 * `Calibrator` collects still, fully visible frames and builds a
 * `CalibrationProfile`. `validateProfile` checks a profile supplied by the
 * caller. `applyCalibration` relaxes the angle thresholds that have a binding
 * row. It never makes a threshold deeper than its default and never scales a
 * distance threshold (16.4, 16.10). The profile is plain data kept in memory.
 */
import { DEFAULT_THRESHOLDS, getConfigValue } from './config';
import type { ThresholdConfig } from './config';
import { FramingChecker, requiredLandmarks } from './framing';
import { distance, toAspectCorrected, vec3 } from './geometry';
import { HIPS, LM, SHOULDERS } from './landmarks';
import { measureFrame } from './measure';
import type {
  CalibrationProfile,
  DetectorEvent,
  JointName,
  Landmark,
  PlayMode,
  PoseFrame,
  ProfileResult,
} from './types';

const MAX_ANGLE_DEG = 180;

/** Joints the Calibrator can measure from `measureFrame`. */
const MEASURED_JOINTS = [
  'kneeLeft',
  'kneeRight',
  'elbowLeft',
  'elbowRight',
  'hipFlexionLeft',
  'hipFlexionRight',
] as const satisfies readonly JointName[];

const KNOWN_JOINTS: readonly JointName[] = [
  'kneeLeft',
  'kneeRight',
  'hipFlexionLeft',
  'hipFlexionRight',
  'elbowLeft',
  'elbowRight',
  'shoulderLeft',
  'shoulderRight',
];

// ---------------------------------------------------------------------------
// validateProfile
// ---------------------------------------------------------------------------

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bad(field: string, reason: string): ProfileResult {
  return { ok: false, field, reason };
}

function checkPoint(value: unknown, name: string): ProfileResult {
  if (!isRecord(value)) return bad(name, 'missing');
  for (const axis of ['x', 'y'] as const) {
    if (!isFiniteNumber(value[axis])) return bad(`${name}.${axis}`, 'missing or not a finite number');
  }
  return { ok: true };
}

/**
 * Checks a profile (16.14). Names the first invalid field as a dotted path,
 * for example `torsoCentre.x`, `shoulderWidth` or `neutralAngles.kneeLeft`.
 * `hipHeight` is optional so a seated profile without hips is valid.
 */
export function validateProfile(
  profile: unknown,
  config: ThresholdConfig = DEFAULT_THRESHOLDS,
): ProfileResult {
  if (!isRecord(profile)) return bad('profile', 'missing');
  for (const name of ['torsoCentre', 'shoulderMidpoint']) {
    const result = checkPoint(profile[name], name);
    if (!result.ok) return result;
  }
  const width = profile['shoulderWidth'];
  if (!isFiniteNumber(width)) return bad('shoulderWidth', 'missing or not a finite number');
  if (width < config.geometry.minShoulderWidth) {
    return bad('shoulderWidth', `below the minimum ${config.geometry.minShoulderWidth}`);
  }
  const hip = profile['hipHeight'];
  if (hip !== undefined && !isFiniteNumber(hip)) return bad('hipHeight', 'not a finite number');
  const angles = profile['neutralAngles'];
  if (!isRecord(angles)) return bad('neutralAngles', 'missing');
  for (const joint of KNOWN_JOINTS) {
    const value = angles[joint];
    if (value === undefined) continue;
    if (!isFiniteNumber(value) || value < 0 || value > MAX_ANGLE_DEG) {
      return bad(`neutralAngles.${joint}`, `not a finite number from 0 to ${MAX_ANGLE_DEG}`);
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// applyCalibration
// ---------------------------------------------------------------------------

type BindingKind = 'straight' | 'resting';

interface Binding {
  /** Dotted threshold key. */
  readonly key: string;
  readonly joints: readonly [JointName, JointName];
  readonly kind: BindingKind;
  /**
   * Key of the paired threshold. A straight value must stay at least the hysteresis margin above it,
   * a resting value at least the margin below it. Otherwise the binding reverts to the value in `config`.
   */
  readonly pair?: string;
}

const KNEES = ['kneeLeft', 'kneeRight'] as const;
const ELBOWS = ['elbowLeft', 'elbowRight'] as const;
const HIPS_FLEXION = ['hipFlexionLeft', 'hipFlexionRight'] as const;

/** Binding table (design: CalibrationApplier). */
const BINDINGS: readonly Binding[] = [
  { key: 'squat.straightDeg', joints: KNEES, kind: 'straight', pair: 'squat.bentDeg' },
  { key: 'lunge.straightDeg', joints: KNEES, kind: 'straight', pair: 'lunge.bentDeg' },
  { key: 'swing.straightLegDeg', joints: KNEES, kind: 'straight' },
  {
    key: 'virabhadra.backLegStraightDeg',
    joints: KNEES,
    kind: 'straight',
    pair: 'virabhadra.frontKneeMax.keep',
  },
  {
    key: 'virabhadra.supported.backLegStraightDeg',
    joints: KNEES,
    kind: 'straight',
    pair: 'virabhadra.supported.frontKneeMax.keep',
  },
  { key: 'arm.straightDeg', joints: ELBOWS, kind: 'straight' },
  { key: 'swing.restDeg', joints: HIPS_FLEXION, kind: 'resting', pair: 'swing.forwardDeg' },
];

/** Returns a copy of `root` with the number at the dotted `path` replaced. Objects on the path are copied. */
function withValue<T>(root: T, path: string, value: number): T {
  const [head, ...rest] = path.split('.');
  const node = root as Record<string, unknown>;
  const child = rest.length === 0 ? value : withValue(node[head!], rest.join('.'), value);
  return { ...node, [head!]: child } as T;
}

/** Neutral angle used for a binding: the less favourable side, so both sides can reach it. */
function neutralFor(profile: CalibrationProfile, binding: Binding): number | undefined {
  const values = binding.joints
    .map((j) => profile.neutralAngles[j])
    .filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (values.length === 0) return undefined;
  return binding.kind === 'straight' ? Math.min(...values) : Math.max(...values);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Relaxes thresholds relative to the player's neutral angles. Straight values
 * only go down and resting values only go up (16.5, 16.10). A pair that ends
 * up closer than the hysteresis margin reverts to the values in `config`
 * (16.11). Distance thresholds are untouched (16.4). Returns a new config and
 * leaves `config` unchanged.
 */
export function applyCalibration(
  profile: CalibrationProfile,
  config: ThresholdConfig = DEFAULT_THRESHOLDS,
): ThresholdConfig {
  const { angleMarginDeg, minAngleDeg, maxAngleDeg } = config.calibration;
  let out = config;
  for (const binding of BINDINGS) {
    const neutral = neutralFor(profile, binding);
    if (neutral === undefined) continue;
    const base = getConfigValue(config, binding.key);
    // A resting value is a hip flexion near 0, so only the upper clamp applies to it.
    const value =
      binding.kind === 'straight'
        ? Math.min(base, clamp(neutral - angleMarginDeg, minAngleDeg, maxAngleDeg))
        : Math.max(base, Math.min(neutral + angleMarginDeg, maxAngleDeg));
    out = withValue(out, binding.key, keepsMargin(config, binding, value) ? value : base);
  }
  return out;
}

/** True when `value` stays a hysteresis margin away from the paired threshold (16.11). */
function keepsMargin(config: ThresholdConfig, binding: Binding, value: number): boolean {
  if (binding.pair === undefined) return true;
  const other = getConfigValue(config, binding.pair);
  const gap = binding.kind === 'straight' ? value - other : other - value;
  return gap >= config.hysteresis.marginDeg;
}

// ---------------------------------------------------------------------------
// Calibrator
// ---------------------------------------------------------------------------

interface Sample {
  readonly timestampMs: number;
  readonly imageSize: { readonly width: number; readonly height: number };
  readonly shoulderMid: { readonly x: number; readonly y: number };
  readonly torsoCentre: { readonly x: number; readonly y: number };
  readonly shoulderWidth: number;
  readonly hipY: number | undefined;
  readonly angles: Partial<Record<JointName, number>>;
}

type CalibratorState =
  | { readonly status: 'idle' }
  | { readonly status: 'collecting'; readonly startMs: number }
  | { readonly status: 'done' };

function isVisible(lm: Landmark | undefined, min: number): boolean {
  return lm !== undefined && Number.isFinite(lm.visibility) && lm.visibility >= min;
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Collects frames while the player is still and fully in view, then builds a
 * profile. Pure and synchronous: time comes only from frame and tick
 * timestamps. Emits `calibration-complete` or a single `calibration-failed`.
 * It never restarts on its own (16.6).
 */
export class Calibrator {
  private readonly config: ThresholdConfig;
  private readonly framing: FramingChecker;
  private mode: PlayMode;
  private state: CalibratorState = { status: 'idle' };
  private samples: Sample[] = [];

  constructor(
    config: ThresholdConfig = DEFAULT_THRESHOLDS,
    framing: FramingChecker = new FramingChecker(config),
    mode: PlayMode = 'standing',
  ) {
    this.config = config;
    this.framing = framing;
    this.mode = mode;
  }

  /** True between `start` and completion or failure. */
  get active(): boolean {
    return this.state.status === 'collecting';
  }

  /** Number of frames collected in the current window. */
  get frameCount(): number {
    return this.samples.length;
  }

  /** Begins a new window. Discards anything collected before. */
  start(timestampMs: number, mode: PlayMode = this.mode): void {
    this.mode = mode;
    this.samples = [];
    this.state = { status: 'collecting', startMs: timestampMs };
  }

  /** Stops without emitting anything. */
  cancel(): void {
    this.samples = [];
    this.state = { status: 'idle' };
  }

  /** Offers a sanitized frame. Returns the events it caused, at most one. */
  accept(frame: PoseFrame): DetectorEvent[] {
    if (this.state.status !== 'collecting') return [];
    const sample = this.sampleOf(frame);
    if (sample !== undefined) {
      this.collect(sample);
      if (this.isComplete(frame.timestampMs)) return this.complete(frame.timestampMs);
    }
    return this.checkTimeout(frame.timestampMs);
  }

  /** Lets time pass without a frame, so the timeout still fires when no frames arrive. */
  tick(timestampMs: number): DetectorEvent[] {
    if (this.state.status !== 'collecting') return [];
    return this.checkTimeout(timestampMs);
  }

  private checkTimeout(now: number): DetectorEvent[] {
    if (this.state.status !== 'collecting') return [];
    if (now - this.state.startMs < this.config.calibration.timeoutMs) return [];
    this.samples = [];
    this.state = { status: 'done' };
    return [{ type: 'calibration-failed', timestampMs: now }];
  }

  /** Window length and frame count both reached (16.1, 16.6). */
  private isComplete(now: number): boolean {
    const first = this.samples[0];
    if (first === undefined) return false;
    const { durationMs, minFrames } = this.config.calibration;
    return this.samples.length >= minFrames && now - first.timestampMs >= durationMs;
  }

  private complete(now: number): DetectorEvent[] {
    const profile = this.buildProfile();
    this.samples = [];
    this.state = { status: 'done' };
    if (!validateProfile(profile, this.config).ok) {
      return [{ type: 'calibration-failed', timestampMs: now }];
    }
    return [{ type: 'calibration-complete', profile, timestampMs: now }];
  }

  /** Adds a sample, restarting the window first when the player moved (16.7). */
  private collect(sample: Sample): void {
    const anchor = this.samples[0];
    if (anchor !== undefined) {
      if (this.movement(anchor, sample) > this.config.calibration.stillnessSwu) this.samples = [];
    }
    this.samples.push(sample);
  }

  /** Shoulder-midpoint movement from the anchor, in Shoulder_Width_Units of the current frame. */
  private movement(anchor: Sample, current: Sample): number {
    const size = current.imageSize;
    const a = toAspectCorrected(anchor.shoulderMid, size);
    const b = toAspectCorrected(current.shoulderMid, size);
    const widthPx = current.shoulderWidth * size.height;
    return distance(vec3(a.x, a.y, 0), vec3(b.x, b.y, 0)) / widthPx;
  }

  /** Returns a sample when the frame is acceptable (16.2), else `undefined`. */
  private sampleOf(frame: PoseFrame): Sample | undefined {
    if (this.framing.anyActive) return undefined;
    const min = this.config.visibility.min;
    const required = requiredLandmarks(this.mode, 'calibration', frame.image, min);
    if (!required.every((i) => isVisible(frame.image[i], min))) return undefined;
    const m = measureFrame(frame, this.config);
    if (!m.positionsAvailable || m.shoulderWidth === undefined) return undefined;

    const [ls, rs] = SHOULDERS.map((i) => frame.image[i]!) as [Landmark, Landmark];
    const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const hipsVisible = HIPS.every((i) => isVisible(frame.image[i], min));
    let hipY: number | undefined;
    let torsoCentre = shoulderMid;
    if (hipsVisible) {
      const lh = frame.image[LM.LEFT_HIP]!;
      const rh = frame.image[LM.RIGHT_HIP]!;
      hipY = (lh.y + rh.y) / 2;
      torsoCentre = { x: (shoulderMid.x + (lh.x + rh.x) / 2) / 2, y: (shoulderMid.y + hipY) / 2 };
    }
    const angles: Partial<Record<JointName, number>> = {};
    for (const joint of MEASURED_JOINTS) {
      const value = m[joint];
      if (value !== undefined) angles[joint] = value;
    }
    return { timestampMs: frame.timestampMs, imageSize: frame.imageSize, shoulderMid, torsoCentre, shoulderWidth: m.shoulderWidth, hipY, angles };
  }

  /** Profile as the mean of the collected frames (16.3, 16.12). */
  private buildProfile(): CalibrationProfile {
    const s = this.samples;
    const neutralAngles: Partial<Record<JointName, number>> = {};
    for (const joint of MEASURED_JOINTS) {
      const values = s.map((x) => x.angles[joint]).filter((v): v is number => v !== undefined);
      if (values.length > 0) neutralAngles[joint] = clamp(mean(values), 0, MAX_ANGLE_DEG);
    }
    const hips = s.map((x) => x.hipY);
    const base: CalibrationProfile = {
      torsoCentre: { x: mean(s.map((x) => x.torsoCentre.x)), y: mean(s.map((x) => x.torsoCentre.y)) },
      shoulderMidpoint: { x: mean(s.map((x) => x.shoulderMid.x)), y: mean(s.map((x) => x.shoulderMid.y)) },
      shoulderWidth: mean(s.map((x) => x.shoulderWidth)),
      neutralAngles,
    };
    if (hips.every((h): h is number => h !== undefined)) return { ...base, hipHeight: mean(hips) };
    return base;
  }
}
