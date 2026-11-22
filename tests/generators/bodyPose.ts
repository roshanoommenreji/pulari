import fc from 'fast-check';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { LANDMARK_COUNT, LM } from '../../src/detector/landmarks';
import type { Landmark, PoseFrame } from '../../src/detector/types';

/**
 * Skeleton to PoseFrame generator.
 *
 * The skeleton is built in "height units": a 2D space where one unit is the
 * image height and x is already multiplied by the aspect ratio. That is the
 * Aspect_Corrected_Space, so the joint angles asked for are the angles the
 * detector measures from image landmarks. They are also the angles of the
 * optional world landmarks, which use the same shape scaled to metres.
 *
 * The body faces the camera and is not mirrored: the anatomical left side has
 * the larger x. Limbs are not clamped to the image, so callers that need a
 * body fully in view must choose a centre and shoulder width that fit.
 */

/** Smallest distance kept between a generated value and a threshold. */
export const THRESHOLD_EPSILON = 1e-6;

const STRAIGHT_DEG = 180;
const DEG_TO_RAD = Math.PI / STRAIGHT_DEG;
const DEFAULT_VISIBILITY = 0.99;
const DEFAULT_IMAGE_SIZE = { width: 640, height: 480 } as const;
/** The body is about 5.7 shoulder widths tall, so 0.12 spans 0.68 of the image height and fits at the default centre. */
const DEFAULT_SHOULDER_WIDTH = 0.12;

/**
 * Extent of the skeleton from the torso centre, in shoulder widths, over every
 * knee and elbow angle. Used to pick centres and sizes that keep the whole body
 * inside the image. Values are rounded up from the proportions below.
 */
const EXTENT_UP_SWU = 1.55;
const EXTENT_DOWN_SWU = 4.2;
const EXTENT_SIDE_SWU = 3.6;
const MAX_FIT_SHOULDER_WIDTH = 0.12;
const FIT_MARGIN = 0.4;
const MIN_FIT_ASPECT = 0.5;
const MAX_FIT_ASPECT = 3;
const MIN_FIT_HEIGHT = 240;
const MAX_FIT_HEIGHT = 2048;
const DEFAULT_CENTRE = { x: 0.5, y: 0.45 } as const;
const WORLD_SHOULDER_WIDTH_M = 0.4;

/** Body proportions, in shoulder widths. */
const HALF = 0.5;
const TORSO_LENGTH = 1.4;
const HIP_WIDTH = 0.7;
const THIGH = 1.6;
const SHIN = 1.6;
const UPPER_ARM = 0.9;
const FOREARM = 0.8;
const HEAD_RISE = 0.7;
const FACE_OFFSET = 0.12;
const EAR_OFFSET = 0.25;
const HAND_OFFSET = 0.15;
const FOOT_OFFSET = 0.25;
const SPLAY_DEG = 4.5;

type Vec = readonly [number, number];

const SIDE_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [LM.LEFT_EYE_INNER, LM.RIGHT_EYE_INNER],
  [LM.LEFT_EYE, LM.RIGHT_EYE],
  [LM.LEFT_EYE_OUTER, LM.RIGHT_EYE_OUTER],
  [LM.LEFT_EAR, LM.RIGHT_EAR],
  [LM.MOUTH_LEFT, LM.MOUTH_RIGHT],
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_ELBOW, LM.RIGHT_ELBOW],
  [LM.LEFT_WRIST, LM.RIGHT_WRIST],
  [LM.LEFT_PINKY, LM.RIGHT_PINKY],
  [LM.LEFT_INDEX, LM.RIGHT_INDEX],
  [LM.LEFT_THUMB, LM.RIGHT_THUMB],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  [LM.LEFT_KNEE, LM.RIGHT_KNEE],
  [LM.LEFT_ANKLE, LM.RIGHT_ANKLE],
  [LM.LEFT_HEEL, LM.RIGHT_HEEL],
  [LM.LEFT_FOOT_INDEX, LM.RIGHT_FOOT_INDEX],
];

export interface BodyPoseSpec {
  /** Interior angle at each knee, in degrees. 180 is straight. */
  kneeLeftDeg: number;
  kneeRightDeg: number;
  /** Interior angle at each elbow, in degrees. 180 is straight. */
  elbowLeftDeg: number;
  elbowRightDeg: number;
  /** Torso centre (midpoint of shoulders and hips) in normalised image coordinates. */
  centre: { x: number; y: number };
  /** Shoulder width as a fraction of image height. */
  shoulderWidth: number;
  imageSize: { width: number; height: number };
  /** One value for every landmark, or a function of the landmark index. */
  visibility: number | ((index: number) => number);
  /** Also produce world landmarks (metres, hip-centred). */
  withWorld: boolean;
  timestampMs: number;
  /**
   * Optional wrist placement. When set, both wrists are put at the same height
   * and the elbows are solved so the arm segments keep their lengths. The
   * elbow angle arguments are then ignored. Elbows bend down and outward.
   */
  wrists?: WristPlacement;
}

export interface WristPlacement {
  /** Wrist height along the shoulder-to-hip axis: 0 at the shoulders, 1 at the hips. */
  bandFraction: number;
  /** Distance between the two wrists, in shoulder widths, centred on the body. */
  gapSwu: number;
}

export const DEFAULT_BODY_POSE_SPEC: BodyPoseSpec = {
  kneeLeftDeg: STRAIGHT_DEG,
  kneeRightDeg: STRAIGHT_DEG,
  elbowLeftDeg: STRAIGHT_DEG,
  elbowRightDeg: STRAIGHT_DEG,
  centre: DEFAULT_CENTRE,
  shoulderWidth: DEFAULT_SHOULDER_WIDTH,
  imageSize: DEFAULT_IMAGE_SIZE,
  visibility: DEFAULT_VISIBILITY,
  withWorld: false,
  timestampMs: 0,
};

function rotate(v: Vec, deg: number): Vec {
  const r = deg * DEG_TO_RAD;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

function scale(v: Vec, k: number): Vec {
  return [v[0] * k, v[1] * k];
}

/**
 * Lays out one limb: root, middle joint, end. The first segment points along
 * `dir`; the second turns by `180 - interiorDeg`, so the interior angle at the
 * middle joint equals `interiorDeg`. `turnSign` picks the bend direction.
 */
function limb(root: Vec, dir: Vec, first: number, second: number, interiorDeg: number, turnSign: 1 | -1): [Vec, Vec] {
  const mid = add(root, scale(dir, first));
  const turned = rotate(dir, turnSign * (STRAIGHT_DEG - interiorDeg));
  return [mid, add(mid, scale(turned, second))];
}

/**
 * Two-bone solve: the elbow that is `first` from the shoulder and `second` from
 * the wrist. Of the two solutions the lower one (larger y) is used. If the wrist
 * is out of reach the arm is stretched toward it.
 */
function solveElbow(shoulder: Vec, wrist: Vec, first: number, second: number): Vec {
  const dx = wrist[0] - shoulder[0];
  const dy = wrist[1] - shoulder[1];
  const d = Math.min(Math.hypot(dx, dy), first + second);
  const ux = d === 0 ? 0 : dx / Math.hypot(dx, dy);
  const uy = d === 0 ? 1 : dy / Math.hypot(dx, dy);
  const along = (first * first - second * second + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, first * first - along * along));
  const baseX = shoulder[0] + ux * along;
  const baseY = shoulder[1] + uy * along;
  const a: Vec = [baseX - uy * h, baseY + ux * h];
  const b: Vec = [baseX + uy * h, baseY - ux * h];
  return a[1] >= b[1] ? a : b;
}

/** Skeleton in height units, centred on the torso centre at (0, 0). */
function skeleton(spec: BodyPoseSpec): Vec[] {
  const s = spec.shoulderWidth;
  const pts: Vec[] = Array.from({ length: LANDMARK_COUNT }, () => [0, 0] as Vec);
  const set = (i: number, p: Vec): void => {
    pts[i] = p;
  };

  const shoulderY = -TORSO_LENGTH * HALF * s;
  const hipY = TORSO_LENGTH * HALF * s;
  const ls: Vec = [s * HALF, shoulderY];
  const rs: Vec = [-s * HALF, shoulderY];
  const lh: Vec = [HIP_WIDTH * HALF * s, hipY];
  const rh: Vec = [-HIP_WIDTH * HALF * s, hipY];
  set(LM.LEFT_SHOULDER, ls);
  set(LM.RIGHT_SHOULDER, rs);
  set(LM.LEFT_HIP, lh);
  set(LM.RIGHT_HIP, rh);

  // Legs hang down and splay slightly outward. Knees bend toward the outside.
  const [lk, la] = limb(lh, rotate([0, 1], -SPLAY_DEG), THIGH * s, SHIN * s, spec.kneeLeftDeg, 1);
  const [rk, ra] = limb(rh, rotate([0, 1], SPLAY_DEG), THIGH * s, SHIN * s, spec.kneeRightDeg, -1);
  set(LM.LEFT_KNEE, lk);
  set(LM.LEFT_ANKLE, la);
  set(LM.RIGHT_KNEE, rk);
  set(LM.RIGHT_ANKLE, ra);

  // Arms hang down. Elbows bend toward the body centre.
  let [le, lw] = limb(ls, [0, 1], UPPER_ARM * s, FOREARM * s, spec.elbowLeftDeg, -1);
  let [re, rw] = limb(rs, [0, 1], UPPER_ARM * s, FOREARM * s, spec.elbowRightDeg, 1);
  if (spec.wrists !== undefined) {
    const wristY = shoulderY + spec.wrists.bandFraction * TORSO_LENGTH * s;
    const halfGap = spec.wrists.gapSwu * HALF * s;
    lw = [halfGap, wristY];
    rw = [-halfGap, wristY];
    le = solveElbow(ls, lw, UPPER_ARM * s, FOREARM * s);
    re = solveElbow(rs, rw, UPPER_ARM * s, FOREARM * s);
  }
  set(LM.LEFT_ELBOW, le);
  set(LM.LEFT_WRIST, lw);
  set(LM.RIGHT_ELBOW, re);
  set(LM.RIGHT_WRIST, rw);

  // Face, hands and feet are placed near their parent joint.
  const nose: Vec = [0, shoulderY - HEAD_RISE * s];
  set(LM.NOSE, nose);
  const faceMap: ReadonlyArray<readonly [number, number, number]> = [
    [LM.LEFT_EYE_INNER, FACE_OFFSET, -FACE_OFFSET],
    [LM.LEFT_EYE, FACE_OFFSET * 2, -FACE_OFFSET],
    [LM.LEFT_EYE_OUTER, FACE_OFFSET * 3, -FACE_OFFSET],
    [LM.RIGHT_EYE_INNER, -FACE_OFFSET, -FACE_OFFSET],
    [LM.RIGHT_EYE, -FACE_OFFSET * 2, -FACE_OFFSET],
    [LM.RIGHT_EYE_OUTER, -FACE_OFFSET * 3, -FACE_OFFSET],
    [LM.LEFT_EAR, EAR_OFFSET, 0],
    [LM.RIGHT_EAR, -EAR_OFFSET, 0],
    [LM.MOUTH_LEFT, FACE_OFFSET, FACE_OFFSET],
    [LM.MOUTH_RIGHT, -FACE_OFFSET, FACE_OFFSET],
  ];
  for (const [i, dx, dy] of faceMap) set(i, add(nose, [dx * s, dy * s]));

  const hand = (wrist: Vec, thumb: number, index: number, pinky: number, [t, ix, p]: [number, number, number]): void => {
    set(t, add(wrist, [thumb * HAND_OFFSET * s, HAND_OFFSET * s]));
    set(ix, add(wrist, [index * HAND_OFFSET * s, HAND_OFFSET * s]));
    set(p, add(wrist, [pinky * HAND_OFFSET * s, HAND_OFFSET * s]));
  };
  hand(lw, -1, 0, 1, [LM.LEFT_THUMB, LM.LEFT_INDEX, LM.LEFT_PINKY]);
  hand(rw, 1, 0, -1, [LM.RIGHT_THUMB, LM.RIGHT_INDEX, LM.RIGHT_PINKY]);

  const foot = (ankle: Vec, heelIndex: number, toeIndex: number): void => {
    set(heelIndex, add(ankle, [0, FOOT_OFFSET * HALF * s]));
    set(toeIndex, add(ankle, [0, FOOT_OFFSET * s]));
  };
  foot(la, LM.LEFT_HEEL, LM.LEFT_FOOT_INDEX);
  foot(ra, LM.RIGHT_HEEL, LM.RIGHT_FOOT_INDEX);

  return pts;
}

function visibilityOf(spec: BodyPoseSpec, index: number): number {
  return typeof spec.visibility === 'number' ? spec.visibility : spec.visibility(index);
}

/** Builds a 33-landmark PoseFrame from a skeleton spec. Missing fields use defaults. */
export function buildBodyPose(overrides: Partial<BodyPoseSpec> = {}): PoseFrame {
  const spec: BodyPoseSpec = { ...DEFAULT_BODY_POSE_SPEC, ...overrides };
  const { width, height } = spec.imageSize;
  const aspect = width / height;
  const pts = skeleton(spec);

  const image: Landmark[] = pts.map(([u, v], i) => ({
    x: spec.centre.x + u / aspect,
    y: spec.centre.y + v,
    z: 0,
    visibility: visibilityOf(spec, i),
  }));

  const frame: PoseFrame = { timestampMs: spec.timestampMs, imageSize: { width, height }, image };
  if (spec.withWorld) {
    const metres = WORLD_SHOULDER_WIDTH_M / spec.shoulderWidth;
    // World space is hip-centred, so subtract the hip midpoint (the torso centre plus half the torso).
    const hipY = TORSO_LENGTH * HALF * spec.shoulderWidth;
    return {
      ...frame,
      world: pts.map(([u, v], i) => ({ x: u * metres, y: (v - hipY) * metres, z: 0, visibility: visibilityOf(spec, i) })),
    };
  }
  return frame;
}

/**
 * Mirrors a frame left to right by flipping x (x to 1 - x) in the image
 * landmarks and negating x in the world landmarks. Landmark indices keep
 * their anatomical names, so the result is the same pose seen in a mirror
 * (left and right swap sides on screen). Set `swapSides` to also swap each
 * left and right landmark, which gives the anatomical mirror image.
 */
export function mirrorFrame(frame: PoseFrame, swapSides = false): PoseFrame {
  const flipImage = (l: Landmark): Landmark => ({ ...l, x: 1 - l.x });
  const flipWorld = (l: Landmark): Landmark => ({ ...l, x: -l.x });
  const swap = <T>(list: readonly T[]): T[] => {
    const out = [...list];
    for (const [l, r] of SIDE_PAIRS) {
      out[l] = list[r] as T;
      out[r] = list[l] as T;
    }
    return out;
  };
  const image = frame.image.map(flipImage);
  const out: PoseFrame = { ...frame, image: swapSides ? swap(image) : image };
  if (frame.world) {
    const world = frame.world.map(flipWorld);
    return { ...out, world: swapSides ? swap(world) : world };
  }
  return out;
}

/** Moves `value` out of the `epsilon` band around each threshold. */
export function awayFromThresholds(value: number, thresholds: readonly number[], epsilon = THRESHOLD_EPSILON): number {
  let v = value;
  // Repeat because a nudge away from one threshold may land near another.
  for (let pass = 0; pass <= thresholds.length; pass++) {
    const near = thresholds.find((t) => Math.abs(v - t) < epsilon);
    if (near === undefined) return v;
    v = v >= near ? near + epsilon : near - epsilon;
  }
  return v;
}

export interface AngleOptions {
  min?: number;
  max?: number;
  /** Thresholds the angle must stay at least `THRESHOLD_EPSILON` away from. */
  avoid?: readonly number[];
}

/** A joint angle in degrees, kept at least 1e-6 from the given thresholds. */
export function angleDeg({ min = 0, max = STRAIGHT_DEG, avoid = [] }: AngleOptions = {}): fc.Arbitrary<number> {
  return fc
    .double({ min, max, noNaN: true, noDefaultInfinity: true })
    .map((v) => Math.min(max, Math.max(min, awayFromThresholds(v, avoid))));
}

/** A shoulder width (fraction of image height) at least 1e-6 from `minShoulderWidth`. */
export function shoulderWidthFraction(
  opts: { min?: number; max?: number } = {},
): fc.Arbitrary<number> {
  const { min = DEFAULT_THRESHOLDS.geometry.minShoulderWidth + THRESHOLD_EPSILON, max = 0.4 } = opts;
  return fc
    .double({ min, max, noNaN: true, noDefaultInfinity: true })
    .map((v) => awayFromThresholds(v, [DEFAULT_THRESHOLDS.geometry.minShoulderWidth]));
}

/** Image sizes with varied aspect ratios, from portrait to wide. */
export function imageSize(): fc.Arbitrary<{ width: number; height: number }> {
  return fc.record({ width: fc.integer({ min: 120, max: 4096 }), height: fc.integer({ min: 120, max: 4096 }) });
}

/** A visibility at least 1e-6 from `visibility.min`, on the requested side or anywhere. */
export function visibilityValue(side: 'visible' | 'invisible' | 'any' = 'any'): fc.Arbitrary<number> {
  const t = DEFAULT_THRESHOLDS.visibility.min;
  const hi = fc.double({ min: t + THRESHOLD_EPSILON, max: 1, noNaN: true });
  const lo = fc.double({ min: 0, max: t - THRESHOLD_EPSILON, noNaN: true });
  if (side === 'visible') return hi;
  if (side === 'invisible') return lo;
  return fc.oneof(hi, lo);
}

export interface BodyPoseOptions {
  /** Arbitraries replacing the defaults. Each is optional. */
  kneeLeftDeg?: fc.Arbitrary<number>;
  kneeRightDeg?: fc.Arbitrary<number>;
  elbowLeftDeg?: fc.Arbitrary<number>;
  elbowRightDeg?: fc.Arbitrary<number>;
  /** Angles to stay 1e-6 away from when using the default angle arbitraries. */
  avoid?: readonly number[];
  centre?: fc.Arbitrary<{ x: number; y: number }>;
  shoulderWidth?: fc.Arbitrary<number>;
  imageSize?: fc.Arbitrary<{ width: number; height: number }>;
  visibility?: fc.Arbitrary<number>;
  /** `true` or `false` fixes it; omit to vary it. */
  withWorld?: boolean;
}

interface FittedBody {
  imageSize: { width: number; height: number };
  shoulderWidth: number;
  centre: { x: number; y: number };
}

/**
 * Image size, shoulder width and centre that keep every landmark inside 0..1
 * for any knee and elbow angle. Aspect ratios run from 0.5 (portrait) to 3.
 * The size and centre are derived from unit fractions in a `.map`, so shrinking
 * cannot produce a body outside the frame.
 */
function fittedBody(): fc.Arbitrary<FittedBody> {
  const unit = fc.double({ min: 0, max: 1, noNaN: true });
  return fc
    .tuple(fc.integer({ min: MIN_FIT_HEIGHT, max: MAX_FIT_HEIGHT }), unit, unit, unit, unit)
    .map(([height, aspectUnit, widthUnit, xUnit, yUnit]) => {
      const width = Math.round(height * (MIN_FIT_ASPECT + aspectUnit * (MAX_FIT_ASPECT - MIN_FIT_ASPECT)));
      const aspect = width / height;
      const minWidth = DEFAULT_THRESHOLDS.geometry.minShoulderWidth + THRESHOLD_EPSILON;
      const maxWidth = Math.min(MAX_FIT_SHOULDER_WIDTH, (FIT_MARGIN * aspect) / EXTENT_SIDE_SWU, 1 / (EXTENT_UP_SWU + EXTENT_DOWN_SWU));
      const shoulderWidth = Math.max(minWidth, awayFromThresholds(minWidth + widthUnit * (maxWidth - minWidth), [DEFAULT_THRESHOLDS.geometry.minShoulderWidth]));
      const halfX = (EXTENT_SIDE_SWU * shoulderWidth) / aspect;
      const yLo = EXTENT_UP_SWU * shoulderWidth;
      const yHi = 1 - EXTENT_DOWN_SWU * shoulderWidth;
      return {
        imageSize: { width, height },
        shoulderWidth,
        centre: { x: halfX + xUnit * (1 - 2 * halfX), y: yLo + yUnit * (yHi - yLo) },
      };
    });
}

/**
 * Generates a spec for `buildBodyPose` with every control overridable. When
 * `imageSize`, `shoulderWidth` and `centre` are all left at their defaults, the
 * body fits inside the frame. If you override any of them you also choose
 * whether the body fits.
 */
export function bodyPoseSpec(opts: BodyPoseOptions = {}): fc.Arbitrary<BodyPoseSpec> {
  const angle = angleDeg({ avoid: opts.avoid ?? [] });
  const fitted =
    opts.imageSize === undefined && opts.shoulderWidth === undefined && opts.centre === undefined ? fittedBody() : undefined;
  const placement: fc.Arbitrary<FittedBody> =
    fitted ??
    fc.record({
      imageSize: opts.imageSize ?? imageSize(),
      shoulderWidth: opts.shoulderWidth ?? shoulderWidthFraction({ max: MAX_FIT_SHOULDER_WIDTH }),
      centre:
        opts.centre ??
        fc.record({ x: fc.double({ min: 0.3, max: 0.7, noNaN: true }), y: fc.double({ min: 0.3, max: 0.6, noNaN: true }) }),
    });
  return fc
    .record({
      kneeLeftDeg: opts.kneeLeftDeg ?? angle,
      kneeRightDeg: opts.kneeRightDeg ?? angle,
      elbowLeftDeg: opts.elbowLeftDeg ?? angle,
      elbowRightDeg: opts.elbowRightDeg ?? angle,
      placement,
      visibility: opts.visibility ?? visibilityValue('visible'),
      withWorld: opts.withWorld === undefined ? fc.boolean() : fc.constant(opts.withWorld),
      timestampMs: fc.constant(0),
    })
    .map(({ placement: p, ...rest }) => ({ ...rest, ...p }));
}

/** Generates a 33-landmark PoseFrame. */
export function bodyPose(opts: BodyPoseOptions = {}): fc.Arbitrary<PoseFrame> {
  return bodyPoseSpec(opts).map((spec) => buildBodyPose(spec));
}
