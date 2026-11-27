/**
 * Per-frame measurements (Requirements 1, 2, 10, 26).
 *
 * Joint angles use World_Landmarks when present, else Image_Landmarks in
 * Aspect_Corrected_Space. Every position and distance uses Image_Landmarks only
 * and is expressed in Shoulder_Width_Units. A measure is `undefined` when a
 * landmark it needs is below the visibility threshold, or when the shoulder
 * width is below the minimum.
 *
 * Input frames are expected to be sanitized (see `validateFrame`).
 */
import type { ThresholdConfig } from './config';
import { angleAt, distance, distanceToSegment, dot, sub, toAspectCorrected, vec3 } from './geometry';
import type { Vec3 } from './geometry';
import { LM } from './landmarks';
import type { LandmarkIndex } from './landmarks';
import type { CalibrationProfile, Landmark, PoseFrame } from './types';

/** One value per Anatomical_Side. Both are `undefined` when unavailable. */
export interface SideValues {
  readonly left: number | undefined;
  readonly right: number | undefined;
}

/** Chest-height band position of each wrist, as a fraction of the shoulder-to-hip distance. */
export type ChestBand = SideValues;

/**
 * Where one foot (the lifted foot) is relative to the other leg (the standing
 * leg), in Shoulder_Width_Units. Each field is independent, so a missing heel
 * or toe landmark only removes the kickstand fields.
 */
export interface FootPlacement {
  /** Distance from the lifted ankle to the standing calf segment (ankle to knee). */
  readonly calfDistance: number | undefined;
  /** Distance from the lifted ankle to the standing inner-thigh segment (knee to hip). */
  readonly thighDistance: number | undefined;
  /** Absolute height difference between the lifted ankle and the standing knee. */
  readonly ankleKneeHeight: number | undefined;
  /** Distance from the lifted heel to the standing ankle. */
  readonly heelToAnkle: number | undefined;
  /** Absolute height difference between the lifted toe (foot index) and the standing toe. */
  readonly toeHeight: number | undefined;
  /** Height of the lifted heel above the standing heel, positive upward. */
  readonly heelLift: number | undefined;
}

/** Foot placement of the left foot (`left`, against the right leg) and of the right foot (`right`, against the left leg). */
export interface FootPlacements {
  readonly left: FootPlacement;
  readonly right: FootPlacement;
}

export interface Measurements {
  /** Knee angle in degrees, `undefined` when unavailable. */
  readonly kneeLeft: number | undefined;
  readonly kneeRight: number | undefined;
  /** Elbow angle in degrees, `undefined` when unavailable. */
  readonly elbowLeft: number | undefined;
  readonly elbowRight: number | undefined;
  /** Hip flexion in degrees: 180 minus the (shoulder, hip, knee) angle, so 0 when upright. */
  readonly hipFlexionLeft: number | undefined;
  readonly hipFlexionRight: number | undefined;
  /** Shoulder angle in degrees at (hip, shoulder, elbow). Arm abduction: about 0 hanging, 90 horizontal, 180 overhead. */
  readonly shoulderLeft: number | undefined;
  readonly shoulderRight: number | undefined;
  /** Shoulder width as a fraction of image height. `undefined` when a shoulder is not visible. */
  readonly shoulderWidth: number | undefined;
  /** False when the shoulder width is missing or below `geometry.minShoulderWidth`. */
  readonly positionsAvailable: boolean;
  /** Hip rise above the neutral hip height in Shoulder_Width_Units, positive upward. Needs a profile with `hipHeight`. */
  readonly hipRise: number | undefined;
  /**
   * Torso centre shift from the profile centre along the shoulder line, in Shoulder_Width_Units.
   * Positive means toward the player's left. Needs a profile and both shoulders and hips.
   */
  readonly torsoShift: number | undefined;
  /** Wrist-to-wrist distance in Shoulder_Width_Units. */
  readonly wristDistance: number | undefined;
  /** Chest-height band position of each wrist. */
  readonly chestBand: ChestBand;
  /** Height of each wrist above its own shoulder in Shoulder_Width_Units, negative below. */
  readonly wristHeight: SideValues;
  /** Depth of each wrist below its own hip in Shoulder_Width_Units, negative above. Needs the hips. */
  readonly wristBelowHip: SideValues;
  /** Foot placement for each lifted-foot assumption (Vrikshasana). */
  readonly footPlacement: FootPlacements;
}

const NO_SIDE: SideValues = Object.freeze({ left: undefined, right: undefined });

const NO_FOOT: FootPlacement = Object.freeze({
  calfDistance: undefined,
  thighDistance: undefined,
  ankleKneeHeight: undefined,
  heelToAnkle: undefined,
  toeHeight: undefined,
  heelLift: undefined,
});

/** A Measurements object with every measure unavailable. Useful as a base in tests. */
export function emptyMeasurements(): Measurements {
  return {
    kneeLeft: undefined,
    kneeRight: undefined,
    elbowLeft: undefined,
    elbowRight: undefined,
    hipFlexionLeft: undefined,
    hipFlexionRight: undefined,
    shoulderLeft: undefined,
    shoulderRight: undefined,
    shoulderWidth: undefined,
    positionsAvailable: false,
    hipRise: undefined,
    torsoShift: undefined,
    wristDistance: undefined,
    chestBand: NO_SIDE,
    wristHeight: NO_SIDE,
    wristBelowHip: NO_SIDE,
    footPlacement: { left: NO_FOOT, right: NO_FOOT },
  };
}

type Triple = readonly [LandmarkIndex, LandmarkIndex, LandmarkIndex];

const STRAIGHT_DEG = 180;

const KNEE_LEFT: Triple = [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE];
const KNEE_RIGHT: Triple = [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE];
const ELBOW_LEFT: Triple = [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST];
const ELBOW_RIGHT: Triple = [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST];
const HIP_LEFT: Triple = [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE];
const HIP_RIGHT: Triple = [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE];
const SHOULDER_LEFT: Triple = [LM.LEFT_HIP, LM.LEFT_SHOULDER, LM.LEFT_ELBOW];
const SHOULDER_RIGHT: Triple = [LM.RIGHT_HIP, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW];

/** Landmarks of one side, so the same code serves both sides. */
interface SideLandmarks {
  readonly shoulder: LandmarkIndex;
  readonly hip: LandmarkIndex;
  readonly knee: LandmarkIndex;
  readonly ankle: LandmarkIndex;
  readonly heel: LandmarkIndex;
  readonly toe: LandmarkIndex;
  readonly wrist: LandmarkIndex;
}

const LEFT: SideLandmarks = {
  shoulder: LM.LEFT_SHOULDER,
  hip: LM.LEFT_HIP,
  knee: LM.LEFT_KNEE,
  ankle: LM.LEFT_ANKLE,
  heel: LM.LEFT_HEEL,
  toe: LM.LEFT_FOOT_INDEX,
  wrist: LM.LEFT_WRIST,
};
const RIGHT: SideLandmarks = {
  shoulder: LM.RIGHT_SHOULDER,
  hip: LM.RIGHT_HIP,
  knee: LM.RIGHT_KNEE,
  ankle: LM.RIGHT_ANKLE,
  heel: LM.RIGHT_HEEL,
  toe: LM.RIGHT_FOOT_INDEX,
  wrist: LM.RIGHT_WRIST,
};

function isVisible(lm: Landmark | undefined, min: number): boolean {
  return lm !== undefined && lm.visibility >= min;
}

function allVisible(landmarks: readonly Landmark[], indices: readonly number[], min: number): boolean {
  return indices.every((i) => isVisible(landmarks[i], min));
}

/** Joint angle at the middle landmark of `triple`, or `undefined` when unavailable. */
function jointAngle(frame: PoseFrame, triple: Triple, config: ThresholdConfig): number | undefined {
  const min = config.visibility.min;
  if (!allVisible(frame.image, triple, min)) return undefined;
  const [a, b, c] = triple;
  if (frame.world !== undefined) {
    const world = frame.world;
    if (!allVisible(world, triple, min)) return undefined;
    const pt = (i: number): Vec3 => vec3(world[i]!.x, world[i]!.y, world[i]!.z);
    return angleAt(pt(a), pt(b), pt(c), config.geometry.minArmLength);
  }
  const { imageSize, image } = frame;
  const px = (i: number): Vec3 => {
    const p = toAspectCorrected(image[i]!, imageSize);
    return vec3(p.x, p.y, 0);
  };
  return angleAt(px(a), px(b), px(c), config.geometry.minArmLength * imageSize.height);
}

/** Hip flexion from the hip angle: 0 when upright. */
function flexionOf(hipAngle: number | undefined): number | undefined {
  return hipAngle === undefined ? undefined : STRAIGHT_DEG - hipAngle;
}

/** Computes all measurements for one sanitized frame. `profile` is optional. */
export function measureFrame(
  frame: PoseFrame,
  config: ThresholdConfig,
  profile?: CalibrationProfile,
): Measurements {
  const min = config.visibility.min;
  const { imageSize, image } = frame;
  const px = (i: number): Vec3 => {
    const p = toAspectCorrected(image[i]!, imageSize);
    return vec3(p.x, p.y, 0);
  };
  /** Pixel position of a landmark, or `undefined` when it is not visible. */
  const seen = (i: LandmarkIndex): Vec3 | undefined => (isVisible(image[i], min) ? px(i) : undefined);

  const shouldersVisible = allVisible(image, [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER], min);
  const shoulderWidthPx = shouldersVisible
    ? distance(px(LM.LEFT_SHOULDER), px(LM.RIGHT_SHOULDER))
    : undefined;
  const shoulderWidth = shoulderWidthPx === undefined ? undefined : shoulderWidthPx / imageSize.height;
  const positionsAvailable =
    shoulderWidth !== undefined &&
    shoulderWidthPx !== undefined &&
    shoulderWidthPx > 0 &&
    shoulderWidth >= config.geometry.minShoulderWidth;

  const angles = {
    kneeLeft: jointAngle(frame, KNEE_LEFT, config),
    kneeRight: jointAngle(frame, KNEE_RIGHT, config),
    elbowLeft: jointAngle(frame, ELBOW_LEFT, config),
    elbowRight: jointAngle(frame, ELBOW_RIGHT, config),
    hipFlexionLeft: flexionOf(jointAngle(frame, HIP_LEFT, config)),
    hipFlexionRight: flexionOf(jointAngle(frame, HIP_RIGHT, config)),
    shoulderLeft: jointAngle(frame, SHOULDER_LEFT, config),
    shoulderRight: jointAngle(frame, SHOULDER_RIGHT, config),
  };
  const base = { ...emptyMeasurements(), ...angles, shoulderWidth, positionsAvailable };
  if (!positionsAvailable || shoulderWidthPx === undefined) return base;

  const swu = (pxValue: number): number => pxValue / shoulderWidthPx;
  const hipsVisible = allVisible(image, [LM.LEFT_HIP, LM.RIGHT_HIP], min);

  let hipRise: number | undefined;
  if (hipsVisible && profile?.hipHeight !== undefined) {
    const hipMidY = (px(LM.LEFT_HIP).y + px(LM.RIGHT_HIP).y) / 2;
    const neutralHipY = profile.hipHeight * imageSize.height;
    hipRise = swu(neutralHipY - hipMidY);
  }

  let torsoShift: number | undefined;
  if (hipsVisible && profile !== undefined) {
    const ls = px(LM.LEFT_SHOULDER);
    const rs = px(LM.RIGHT_SHOULDER);
    // The mean of the two shoulders and two hips is the midpoint of the shoulder and hip midpoints.
    const centre = midpoint(midpoint(ls, rs), midpoint(px(LM.LEFT_HIP), px(LM.RIGHT_HIP)));
    const neutral = toAspectCorrected(profile.torsoCentre, imageSize);
    const shoulderLine = sub(ls, rs);
    const along = dot(sub(centre, vec3(neutral.x, neutral.y)), shoulderLine) / shoulderWidthPx;
    torsoShift = swu(along);
  }

  const wristsVisible = allVisible(image, [LM.LEFT_WRIST, LM.RIGHT_WRIST], min);
  const wristDistance = wristsVisible ? swu(distance(px(LM.LEFT_WRIST), px(LM.RIGHT_WRIST))) : undefined;

  let chestBand: ChestBand = NO_SIDE;
  if (hipsVisible) {
    const shoulderMid = midpoint(px(LM.LEFT_SHOULDER), px(LM.RIGHT_SHOULDER));
    const hipMid = midpoint(px(LM.LEFT_HIP), px(LM.RIGHT_HIP));
    const torso = sub(hipMid, shoulderMid);
    const torsoLenSq = dot(torso, torso);
    const minTorso = config.geometry.minArmLength * imageSize.height;
    if (torsoLenSq > minTorso * minTorso) {
      const band = (wrist: LandmarkIndex): number | undefined =>
        isVisible(image[wrist], min) ? dot(sub(px(wrist), shoulderMid), torso) / torsoLenSq : undefined;
      chestBand = { left: band(LM.LEFT_WRIST), right: band(LM.RIGHT_WRIST) };
    }
  }

  const sideValue = (f: (s: SideLandmarks) => number | undefined): SideValues => ({ left: f(LEFT), right: f(RIGHT) });
  const wristHeight = sideValue((s) => {
    const wrist = seen(s.wrist);
    return wrist === undefined ? undefined : swu(px(s.shoulder).y - wrist.y);
  });
  const wristBelowHip = sideValue((s) => {
    const wrist = seen(s.wrist);
    const hip = seen(s.hip);
    return wrist === undefined || hip === undefined ? undefined : swu(wrist.y - hip.y);
  });

  const placement = (lifted: SideLandmarks, standing: SideLandmarks): FootPlacement => {
    const liftedAnkle = seen(lifted.ankle);
    const standingKnee = seen(standing.knee);
    const standingAnkle = seen(standing.ankle);
    const standingHip = seen(standing.hip);
    const liftedHeel = seen(lifted.heel);
    const liftedToe = seen(lifted.toe);
    const standingHeel = seen(standing.heel);
    const standingToe = seen(standing.toe);
    return {
      calfDistance:
        liftedAnkle && standingKnee && standingAnkle
          ? swu(distanceToSegment(liftedAnkle, standingAnkle, standingKnee))
          : undefined,
      thighDistance:
        liftedAnkle && standingKnee && standingHip
          ? swu(distanceToSegment(liftedAnkle, standingKnee, standingHip))
          : undefined,
      ankleKneeHeight: liftedAnkle && standingKnee ? swu(Math.abs(liftedAnkle.y - standingKnee.y)) : undefined,
      heelToAnkle: liftedHeel && standingAnkle ? swu(distance(liftedHeel, standingAnkle)) : undefined,
      toeHeight: liftedToe && standingToe ? swu(Math.abs(liftedToe.y - standingToe.y)) : undefined,
      heelLift: liftedHeel && standingHeel ? swu(standingHeel.y - liftedHeel.y) : undefined,
    };
  };

  return {
    ...base,
    hipRise,
    torsoShift,
    wristDistance,
    chestBand,
    wristHeight,
    wristBelowHip,
    footPlacement: { left: placement(LEFT, RIGHT), right: placement(RIGHT, LEFT) },
  };
}

function midpoint(a: Vec3, b: Vec3): Vec3 {
  return vec3((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
}
