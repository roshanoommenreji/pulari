/**
 * Move figures (haunted-ui-and-audio Requirement 10): pure data and small pure
 * functions. Nothing here draws. Task 3.3 draws a `FigureJoints` as bones and
 * dots. No DOM, Phaser, storage or clock.
 *
 * Figure space (3D): x runs left to right in the front view with 0 on the
 * body's vertical axis, y runs downward, and z runs FORWARD, the way the
 * figure faces (toward the viewer in the front view). One unit is five
 * shoulder widths (shoulder width = 0.2, so 1 SWU = 0.2). Standing, the head
 * is at about y 0.08 and the ankles at y 1.14. All axes use the same scale, so
 * angles between joints in figure space are the angles the detector measures
 * from world landmarks (3D), and (x, y) alone are what it sees in the image.
 *
 * Sides follow the detector. The player faces the camera and is not mirrored,
 * so the anatomical LEFT side is the larger x (the `...L` joints at +x). A
 * figure's `target` and `start` show the LEFT-sided version of a sided move
 * (left knee forward, left leg swinging, shift toward the left, left leg
 * standing). `mirror` makes the RIGHT-sided version: it flips x only (y and z
 * stay) and swaps the left and right names.
 *
 * Each figure stores the `view` the drawing projects it with (task 3.3). The
 * rule is that the figure must match the instruction text in
 * `src/session/texts.ts` and the detector, so a forward movement is drawn so
 * the forward motion shows: Gaja vadivu (reach forward, knees forward) and the
 * standing forward bend are `side`, Ashva vadivu (step forward into a lunge)
 * and the Kalari leg swing (swing forward) are `threeQuarter`, the other five
 * are `front` with z = 0. The reasons are in design.md, "Figure view per move".
 * Bone lengths match the proportions of the detector's own test body
 * (`tests/generators/bodyPose.ts`).
 *
 * Authored values and what they must meet (all from `DEFAULT_THRESHOLDS`,
 * measured in 3D like world landmarks):
 *  - gaja-vadivu (side): both knees 122 (below squat.bentDeg 135), arms
 *    straight (180, above arm.straightDeg 150) and pointing forward, wrists at
 *    the same point at shoulder height; start knees 180 (above
 *    squat.straightDeg 160).
 *  - ashva-vadivu (threeQuarter): front knee 118 (below lunge.bentDeg 130),
 *    back knee 180 (above lunge.straightDeg 160), the feet about 0.6 apart
 *    front to back; start knees 180.
 *  - kalari-leg-swing (threeQuarter): swinging leg straight and forward, hip
 *    flexion about 42 (above swing.forwardDeg 30), both knees 180 (above
 *    swing.straightLegDeg 160); start flexion 0 (below swing.restDeg 15).
 *  - side-dodge: torso centre 0.7 SWU toward the left (above dodge.shiftSwu
 *    0.5, hips and shoulders both move); start centred (below dodge.centreSwu
 *    0.2). Measured against a profile whose torso centre and hip height are
 *    those of the start pose.
 *  - pranamasana: wrists 0.1 SWU apart (within 0.6), wrists 0.38 of the way
 *    from the shoulders to the hips (band 0.1 to 0.5), elbows about 48 (band
 *    30 to 110).
 *  - hasta-uttanasana: shoulder angle about 140 (above 130), elbows 180, wrists
 *    above the shoulders.
 *  - standing-forward-bend (side): the torso folds forward 80 from upright, so
 *    hip flexion is about 80 (above 70); wrists below the hips.
 *  - virabhadrasana-ii: front knee 118 (100 to 135), back knee 180 (above 160),
 *    arms level with the shoulders at shoulder angle 90 (70 to 120).
 *  - vrikshasana: lifted ankle 0.15 SWU from the standing calf (within 0.55),
 *    0.6 SWU below the standing knee (above the 0.25 knee band), lifted knee
 *    about 90 (30 to 130).
 */
import type { MoveId } from '../detector/types';

/** A joint in 3D figure space: x left to right (front view), y down, z forward. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * How the drawing projects a figure. `front` looks at the figure's front
 * (yaw 0), `side` at its profile (yaw 90, forward points right on screen) and
 * `threeQuarter` between them (yaw 40). Screen x = x*cos(yaw) + z*sin(yaw),
 * screen y = y; a joint with a larger -x*sin(yaw) + z*cos(yaw) is nearer the
 * viewer and is drawn in front.
 */
export type FigureView = 'front' | 'side' | 'threeQuarter';

/** Yaw in degrees of each view, for the projection above. */
export const FIGURE_VIEW_YAW_DEG: Readonly<Record<FigureView, number>> = {
  front: 0,
  side: 90,
  threeQuarter: 40,
};

/** The 13 joints of a figure. `L` is the anatomical left (the larger x), `R` the right. */
export type FigureJointName =
  | 'head'
  | 'shoulderL'
  | 'shoulderR'
  | 'elbowL'
  | 'elbowR'
  | 'wristL'
  | 'wristR'
  | 'hipL'
  | 'hipR'
  | 'kneeL'
  | 'kneeR'
  | 'ankleL'
  | 'ankleR';

export type FigureJoints = Readonly<Record<FigureJointName, Point>>;

export interface Figure {
  readonly moveId: MoveId;
  /** The view the drawing projects the joints with. */
  readonly view: FigureView;
  readonly start: FigureJoints;
  /** The pose the detector counts. For a sided move, the left-sided version. */
  readonly target: FigureJoints;
  /** True when the move has a left and a right version. */
  readonly sided: boolean;
}

/** Bones to draw, as pairs of joints. The spine is drawn from the head to the hip midpoint. */
export const FIGURE_BONES: ReadonlyArray<readonly [FigureJointName, FigureJointName]> = [
  ['shoulderL', 'shoulderR'],
  ['hipL', 'hipR'],
  ['shoulderL', 'hipL'],
  ['shoulderR', 'hipR'],
  ['shoulderL', 'elbowL'],
  ['elbowL', 'wristL'],
  ['shoulderR', 'elbowR'],
  ['elbowR', 'wristR'],
  ['hipL', 'kneeL'],
  ['kneeL', 'ankleL'],
  ['hipR', 'kneeR'],
  ['kneeR', 'ankleR'],
];

export const FIGURE_JOINT_NAMES: readonly FigureJointName[] = [
  'head',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'wristL',
  'wristR',
  'hipL',
  'hipR',
  'kneeL',
  'kneeR',
  'ankleL',
  'ankleR',
];

// ---------------------------------------------------------------------------
// Body proportions (figure space)
// ---------------------------------------------------------------------------

/** Shoulder width in figure space: the detector's Shoulder_Width_Unit. */
export const SHOULDER_WIDTH = 0.2;
const SHOULDER_HALF = SHOULDER_WIDTH / 2;
const HIP_HALF = 0.07;
const TORSO = 0.28;
const HEAD_RISE = 0.14;
const THIGH = 0.32;
const SHIN = 0.32;
const UPPER_ARM = 0.18;
const FOREARM = 0.16;
const GROUND_Y = 1.14;

const DEG = Math.PI / 180;

function deg(rad: number): number {
  return rad / DEG;
}

// ---------------------------------------------------------------------------
// Mirror, ease and animation (pure functions)
// ---------------------------------------------------------------------------

const SWAP: Readonly<Record<FigureJointName, FigureJointName>> = {
  head: 'head',
  shoulderL: 'shoulderR',
  shoulderR: 'shoulderL',
  elbowL: 'elbowR',
  elbowR: 'elbowL',
  wristL: 'wristR',
  wristR: 'wristL',
  hipL: 'hipR',
  hipR: 'hipL',
  kneeL: 'kneeR',
  kneeR: 'kneeL',
  ankleL: 'ankleR',
  ankleR: 'ankleL',
};

/**
 * The anatomical mirror image: x flips about the body's vertical axis and left
 * and right swap names, so a left-sided pose becomes the right-sided pose and
 * the left joints are still the larger x of a front view. A symmetric pose
 * mirrors to itself. `mirror(mirror(j))` equals `j`.
 */
export function mirror(joints: FigureJoints): FigureJoints {
  const out = {} as Record<FigureJointName, Point>;
  for (const name of FIGURE_JOINT_NAMES) {
    const p = joints[SWAP[name]];
    out[name] = { x: -p.x, y: p.y, z: p.z };
  }
  return out;
}

/** Slow ease in and out: 0 at 0, 1 at 1, flat at both ends. The input is clamped to 0..1. */
export function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

/** Joint-by-joint lerp from `a` to `b` at the eased `t` (0 gives `a`, 1 gives `b`). */
export function interpolateFigure(a: FigureJoints, b: FigureJoints, t: number): FigureJoints {
  const k = easeInOut(t);
  const out = {} as Record<FigureJointName, Point>;
  for (const name of FIGURE_JOINT_NAMES) {
    const p = a[name];
    const q = b[name];
    out[name] = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k };
  }
  return out;
}

/** One full animation cycle: rest at the start, ease to the target, rest, ease back. */
export const FIGURE_CYCLE_MS = 5000;
const REST_START_MS = 500;
const REACH_END_MS = 2250;
const REST_TARGET_END_MS = 2750;

/** Where a cycle is at `elapsedMs`: the position `t` from 0 (start pose) to 1 (target pose), before easing, and the cycle number from 0. */
export function figurePhase(elapsedMs: number): { readonly t: number; readonly cycle: number } {
  const ms = Math.max(0, elapsedMs);
  const cycle = Math.floor(ms / FIGURE_CYCLE_MS);
  const m = ms - cycle * FIGURE_CYCLE_MS;
  let t: number;
  if (m < REST_START_MS) t = 0;
  else if (m < REACH_END_MS) t = (m - REST_START_MS) / (REACH_END_MS - REST_START_MS);
  else if (m < REST_TARGET_END_MS) t = 1;
  else t = 1 - (m - REST_TARGET_END_MS) / (FIGURE_CYCLE_MS - REST_TARGET_END_MS);
  return { t, cycle };
}

/**
 * The pose to draw at `elapsedMs`. A sided move is mirrored on every second
 * cycle (cycle 1, 3, ...), so the left side comes first. With `reducedMotion`
 * the target pose of the left side is returned and `elapsedMs` is ignored.
 */
export function figureAt(figure: Figure, elapsedMs: number, reducedMotion = false): FigureJoints {
  if (reducedMotion) return figure.target;
  const { t, cycle } = figurePhase(elapsedMs);
  const pose = interpolateFigure(figure.start, figure.target, t);
  return figure.sided && cycle % 2 === 1 ? mirror(pose) : pose;
}

// ---------------------------------------------------------------------------
// Authoring helpers (used once, at module load, to build the data below)
// ---------------------------------------------------------------------------

/**
 * Bone directions as angles from straight down, in degrees. 0 points down, 90
 * points sideways away from the body, 180 points straight up. A negative angle
 * points back toward the body. The same number serves both sides (`polar`
 * takes +1 for the left, which is +x, and -1 for the right).
 */
interface Segments {
  readonly upper: number;
  readonly lower: number;
  /**
   * Forward swing of each bone in degrees, toward +z (0 when omitted). A bone
   * with side angle `a` and forward angle `f` points along
   * (side * sin a, cos a * cos f, cos a * sin f).
   */
  readonly fwdUpper?: number;
  readonly fwdLower?: number;
}

interface BodySpec {
  readonly legL: Segments;
  readonly legR: Segments;
  readonly armL: Segments;
  readonly armR: Segments;
  /** Sideways lean of the shoulders and head, toward +x. */
  readonly shoulderDx?: number;
  readonly hipDx?: number;
  readonly headDx?: number;
  /** Degrees the torso is pitched forward from upright, toward +z. Defaults to 0. */
  readonly torsoPitch?: number;
  /** Where the hips are on the forward axis. Defaults to 0. */
  readonly hipZ?: number;
}

function polar(origin: Point, side: 1 | -1, angleDeg: number, forwardDeg: number, length: number): Point {
  const a = angleDeg * DEG;
  const f = forwardDeg * DEG;
  return {
    x: origin.x + side * length * Math.sin(a),
    y: origin.y + length * Math.cos(a) * Math.cos(f),
    z: origin.z + length * Math.cos(a) * Math.sin(f),
  };
}

function drop(seg: Segments): number {
  return (
    THIGH * Math.cos(seg.upper * DEG) * Math.cos((seg.fwdUpper ?? 0) * DEG) +
    SHIN * Math.cos(seg.lower * DEG) * Math.cos((seg.fwdLower ?? 0) * DEG)
  );
}

/** Angle from straight down of a straight leg whose ankle is `dx` further out than its hip. */
function straightLegAngle(dx: number): number {
  return deg(Math.asin(dx / (THIGH + SHIN)));
}

/** Angle from straight down of a straight leg whose vertical extent is `extent`. */
function plantedLegAngle(extent: number): number {
  return deg(Math.acos(extent / (THIGH + SHIN)));
}

/** A straight arm or leg: both bones point the same way. */
function straight(angle: number): Segments {
  return { upper: angle, lower: angle };
}

/**
 * Builds a figure from bone directions. The hips are placed so the lowest
 * ankle stands on the ground.
 */
function body(spec: BodySpec): FigureJoints {
  const hipY = GROUND_Y - Math.max(drop(spec.legL), drop(spec.legR));
  const hipDx = spec.hipDx ?? 0;
  const shoulderDx = spec.shoulderDx ?? 0;
  const hipZ = spec.hipZ ?? 0;
  const pitch = (spec.torsoPitch ?? 0) * DEG;
  const shoulderY = hipY - TORSO * Math.cos(pitch);
  const shoulderZ = hipZ + TORSO * Math.sin(pitch);
  const hipL: Point = { x: HIP_HALF + hipDx, y: hipY, z: hipZ };
  const hipR: Point = { x: -HIP_HALF + hipDx, y: hipY, z: hipZ };
  const shoulderL: Point = { x: SHOULDER_HALF + shoulderDx, y: shoulderY, z: shoulderZ };
  const shoulderR: Point = { x: -SHOULDER_HALF + shoulderDx, y: shoulderY, z: shoulderZ };

  const leg = (hip: Point, side: 1 | -1, s: Segments): readonly [Point, Point] => {
    const knee = polar(hip, side, s.upper, s.fwdUpper ?? 0, THIGH);
    return [knee, polar(knee, side, s.lower, s.fwdLower ?? 0, SHIN)];
  };
  const arm = (shoulder: Point, side: 1 | -1, s: Segments): readonly [Point, Point] => {
    const elbow = polar(shoulder, side, s.upper, s.fwdUpper ?? 0, UPPER_ARM);
    return [elbow, polar(elbow, side, s.lower, s.fwdLower ?? 0, FOREARM)];
  };
  const [kneeL, ankleL] = leg(hipL, 1, spec.legL);
  const [kneeR, ankleR] = leg(hipR, -1, spec.legR);
  const [elbowL, wristL] = arm(shoulderL, 1, spec.armL);
  const [elbowR, wristR] = arm(shoulderR, -1, spec.armR);
  // The head sits on the end of the spine, so it follows the torso's pitch.
  const head: Point = {
    x: spec.headDx ?? shoulderDx,
    y: shoulderY - HEAD_RISE * Math.cos(pitch),
    z: shoulderZ + HEAD_RISE * Math.sin(pitch),
  };
  return { head, shoulderL, shoulderR, elbowL, elbowR, wristL, wristR, hipL, hipR, kneeL, kneeR, ankleL, ankleR };
}

/**
 * The joint of a two-bone limb between `root` and `end`, on the side of the
 * line chosen by `prefer` (the candidate with the larger score wins). The end
 * is pulled in when it is out of reach. Works in the (x, y) plane only: the
 * joint takes the root's z, so use it for front-view poses.
 */
function twoBone(root: Point, end: Point, first: number, second: number, prefer: (p: Point) => number): Point {
  const dx = end.x - root.x;
  const dy = end.y - root.y;
  const dist = Math.hypot(dx, dy);
  const d = Math.min(Math.max(dist, Math.abs(first - second) + 1e-9), first + second - 1e-9);
  const ux = dx / dist;
  const uy = dy / dist;
  const along = (first * first - second * second + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, first * first - along * along));
  const bx = root.x + ux * along;
  const by = root.y + uy * along;
  const a: Point = { x: bx - uy * h, y: by + ux * h, z: root.z };
  const b: Point = { x: bx + uy * h, y: by - ux * h, z: root.z };
  return prefer(a) >= prefer(b) ? a : b;
}

function replace(joints: FigureJoints, changes: Partial<Record<FigureJointName, Point>>): FigureJoints {
  return { ...joints, ...changes };
}

/** Both wrists put at `wristX` (mirrored for the right arm) and `dy` below the shoulder line, elbows bending down and out. */
function armsReaching(joints: FigureJoints, wristX: number, dy: number): FigureJoints {
  const y = joints.shoulderL.y + dy;
  const wristL: Point = { x: wristX, y, z: joints.shoulderL.z };
  const wristR: Point = { x: -wristX, y, z: joints.shoulderR.z };
  return replace(joints, {
    wristL,
    wristR,
    elbowL: twoBone(joints.shoulderL, wristL, UPPER_ARM, FOREARM, (p) => p.y),
    elbowR: twoBone(joints.shoulderR, wristR, UPPER_ARM, FOREARM, (p) => p.y),
  });
}

/**
 * Both wrists put at one point (`x`, `dy` below the shoulder line) straight in
 * front of the body, with both arms straight (full length) toward it: a
 * forward reach with clasped hands. The wrist is as far forward as the arm
 * length allows, so the elbow angle is 180 and the arm length is kept.
 */
function armsClasped(joints: FigureJoints, x: number, dy: number): FigureJoints {
  const y = joints.shoulderL.y + dy;
  const arm = UPPER_ARM + FOREARM;
  const reach = Math.sqrt(arm * arm - (joints.shoulderL.x - x) ** 2);
  const wrist: Point = { x, y, z: joints.shoulderL.z + reach };
  const mid = (s: Point): Point => ({ x: (s.x + x) / 2, y: (s.y + y) / 2, z: (s.z + wrist.z) / 2 });
  return replace(joints, {
    wristL: wrist,
    wristR: wrist,
    elbowL: mid(joints.shoulderL),
    elbowR: mid(joints.shoulderR),
  });
}

// ---------------------------------------------------------------------------
// The nine figures
// ---------------------------------------------------------------------------

const REST_LEG = straight(0);
const REST_ARM = straight(8);

/** Standing at ease, legs a little apart, arms by the sides. */
function standing(): FigureJoints {
  return body({ legL: REST_LEG, legR: REST_LEG, armL: REST_ARM, armR: REST_ARM });
}

/** A straight leg or arm swung `fwd` degrees forward (toward +z) with no sideways angle. */
function straightForward(fwd: number): Segments {
  return { upper: 0, lower: 0, fwdUpper: fwd, fwdLower: fwd };
}

// Gaja vadivu (side view): the thighs swing forward 48 and the shins come
// back 10, so the knee angle is 180 - (48 + 10) = 122. The hips sit back so the
// feet stay where they were. The clasped arms reach straight forward.
const GAJA_THIGH = 48;
const GAJA_SHIN = -10;
const GAJA_ANKLE_Z = THIGH * Math.sin(GAJA_THIGH * DEG) + SHIN * Math.sin(GAJA_SHIN * DEG);
const GAJA_ARMS_X = 0;
const GAJA_ARMS_DY = 0;

const GAJA_START = armsClasped(
  body({ legL: REST_LEG, legR: REST_LEG, armL: REST_ARM, armR: REST_ARM }),
  GAJA_ARMS_X,
  GAJA_ARMS_DY,
);
const GAJA_TARGET = armsClasped(
  body({
    legL: { upper: 0, lower: 0, fwdUpper: GAJA_THIGH, fwdLower: GAJA_SHIN },
    legR: { upper: 0, lower: 0, fwdUpper: GAJA_THIGH, fwdLower: GAJA_SHIN },
    armL: REST_ARM,
    armR: REST_ARM,
    hipZ: -GAJA_ANKLE_Z,
  }),
  GAJA_ARMS_X,
  GAJA_ARMS_DY,
);

// Ashva vadivu (three-quarter view): a short lunge forward. The left (front)
// thigh swings forward 55 and the shin back 7, so the front knee is
// 180 - (55 + 7) = 118. The right (back) leg is straight and reaches back just
// far enough that both feet are on the ground, about 0.6 behind the front
// foot. The hips sit between the feet.
const LUNGE_THIGH = 55;
const LUNGE_SHIN = -7;
const LUNGE_FRONT: Segments = { upper: 0, lower: 0, fwdUpper: LUNGE_THIGH, fwdLower: LUNGE_SHIN };
const LUNGE_BACK_FWD = -plantedLegAngle(drop(LUNGE_FRONT));
const LUNGE_FRONT_ANKLE_Z = THIGH * Math.sin(LUNGE_THIGH * DEG) + SHIN * Math.sin(LUNGE_SHIN * DEG);
const LUNGE_BACK_ANKLE_Z = (THIGH + SHIN) * Math.sin(LUNGE_BACK_FWD * DEG);
const ASHVA_TARGET = body({
  legL: LUNGE_FRONT,
  legR: straightForward(LUNGE_BACK_FWD),
  armL: straight(12),
  armR: straight(12),
  hipZ: -(LUNGE_FRONT_ANKLE_Z + LUNGE_BACK_ANKLE_Z) / 2,
});

// A wide stance with the left (front) knee bent and the right leg long. The
// right leg is as long as the bent left leg is tall, so both feet are planted.
function stanceWithBentLeft(thigh: number, shin: number, arms: Segments): FigureJoints {
  const extent = drop({ upper: thigh, lower: shin });
  return body({
    legL: { upper: thigh, lower: shin },
    legR: straight(plantedLegAngle(extent)),
    armL: arms,
    armR: arms,
  });
}

// Kalari leg swing (three-quarter view): the left leg swings forward, straight,
// 42 degrees from vertical, which the detector measures as a hip flexion of
// about 42 (30 + 12, inside Requirement 10.10's 15 degrees over the threshold).
// The right leg stands straight. The arms hang a little out for balance.
const SWING_TARGET = body({
  legL: straightForward(42),
  legR: REST_LEG,
  armL: straight(30),
  armR: straight(30),
});

// Side dodge: the shoulders move 0.2 and the hips 0.08 toward the left, so the
// torso centre moves 0.14, which is 0.7 of a shoulder width. The feet stay put.
const DODGE_SHOULDER_DX = 0.2;
const DODGE_HIP_DX = 0.08;
const DODGE_FOOT_X = 0.1;
const DODGE_LEG_L = straightLegAngle(DODGE_FOOT_X - (HIP_HALF + DODGE_HIP_DX));
const DODGE_LEG_R = straightLegAngle(DODGE_FOOT_X - (HIP_HALF - DODGE_HIP_DX));
const DODGE_START = body({
  legL: straight(straightLegAngle(DODGE_FOOT_X - HIP_HALF)),
  legR: straight(straightLegAngle(DODGE_FOOT_X - HIP_HALF)),
  armL: REST_ARM,
  armR: REST_ARM,
});
const DODGE_TARGET = body({
  legL: straight(DODGE_LEG_L),
  legR: straight(DODGE_LEG_R),
  armL: straight(15),
  armR: straight(15),
  shoulderDx: DODGE_SHOULDER_DX,
  hipDx: DODGE_HIP_DX,
  headDx: DODGE_SHOULDER_DX + 0.02,
});

// Pranamasana: palms together at the chest. The wrists are 0.1 SWU apart and
// 0.38 of the way down the torso, so the elbows come out at about 48.
const PRAYER_WRIST_X = 0.01;
const PRAYER_BAND = 0.38;
const PRAYER_TARGET = armsReaching(standing(), PRAYER_WRIST_X, PRAYER_BAND * TORSO);

// Hasta Uttanasana: both arms straight, 134 from straight down. The shoulder
// line sits 6 degrees off the hip line, so the detector measures about 140.
const HASTA_TARGET = body({ legL: REST_LEG, legR: REST_LEG, armL: straight(134), armR: straight(134) });

// Standing forward bend (side view): the torso folds forward 80 degrees from
// upright at the hips (hip flexion about 80), legs straight, the arms hang
// down to the knees and the head follows the spine.
const BEND_TARGET = body({
  legL: REST_LEG,
  legR: REST_LEG,
  armL: straight(0),
  armR: straight(0),
  torsoPitch: 80,
});

// Virabhadrasana II: front (left) knee 180 - 62 = 118 with the shin upright,
// back leg straight, arms level with the shoulders.
const WARRIOR_TARGET = stanceWithBentLeft(62, 0, straight(90));

// Vrikshasana: standing on the left leg, the right ankle on the inner left
// calf, 0.03 from its line and 0.12 below the knee. The hands are at the chest.
const TREE_BASE = body({ legL: straight(0), legR: straight(0), armL: REST_ARM, armR: REST_ARM });
const TREE_ANKLE: Point = { x: TREE_BASE.kneeL.x - 0.03, y: TREE_BASE.kneeL.y + 0.12, z: TREE_BASE.kneeL.z };
const TREE_TARGET = armsReaching(
  replace(TREE_BASE, {
    ankleR: TREE_ANKLE,
    kneeR: twoBone(TREE_BASE.hipR, TREE_ANKLE, THIGH, SHIN, (p) => -p.x),
  }),
  PRAYER_WRIST_X,
  PRAYER_BAND * TORSO,
);

/** The nine figures, one per move. */
export const FIGURES: Readonly<Record<MoveId, Figure>> = {
  'gaja-vadivu': { moveId: 'gaja-vadivu', view: 'side', start: GAJA_START, target: GAJA_TARGET, sided: false },
  'ashva-vadivu': { moveId: 'ashva-vadivu', view: 'threeQuarter', start: standing(), target: ASHVA_TARGET, sided: true },
  'kalari-leg-swing': { moveId: 'kalari-leg-swing', view: 'threeQuarter', start: standing(), target: SWING_TARGET, sided: true },
  'side-dodge': { moveId: 'side-dodge', view: 'front', start: DODGE_START, target: DODGE_TARGET, sided: true },
  pranamasana: { moveId: 'pranamasana', view: 'front', start: standing(), target: PRAYER_TARGET, sided: false },
  'hasta-uttanasana': { moveId: 'hasta-uttanasana', view: 'front', start: standing(), target: HASTA_TARGET, sided: false },
  'standing-forward-bend': { moveId: 'standing-forward-bend', view: 'side', start: standing(), target: BEND_TARGET, sided: false },
  'virabhadrasana-ii': { moveId: 'virabhadrasana-ii', view: 'front', start: standing(), target: WARRIOR_TARGET, sided: true },
  vrikshasana: { moveId: 'vrikshasana', view: 'front', start: standing(), target: TREE_TARGET, sided: true },
};

/**
 * Moves drawn without a Figure because it could not meet the detector's
 * thresholds (Requirement 10.12). Empty: all nine have a Figure.
 */
export const NO_FIGURE_MOVES: readonly MoveId[] = [];

/** The figure of a move, or `undefined` when the move is on the "no figure" list. */
export function figureFor(moveId: MoveId): Figure | undefined {
  return NO_FIGURE_MOVES.includes(moveId) ? undefined : FIGURES[moveId];
}

// ---------------------------------------------------------------------------
// Calibration figure (haunted-ui-and-audio Requirement 11)
// ---------------------------------------------------------------------------

/**
 * The still figure shown beside the calibration line: standing at ease, front
 * view, z = 0, legs straight (knees 180), arms hanging by the sides (about 8
 * degrees out, so the shoulder angle is far below 30) and straight (elbows
 * 180). It has one pose and no animation, so it also serves reduced motion
 * as it is. Task 3.5 tests its angles against the detector's thresholds.
 */
export const CALIBRATION_FIGURE: { readonly view: FigureView; readonly target: FigureJoints } = {
  view: 'front',
  target: standing(),
};

/** One line of a drawn figure, in the shape's own units. */
export interface ShapeBone {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * A figure projected to 2D, as plain numbers for the overlay to draw. The
 * origin is the top left of a `width` by `height` box that holds every bone,
 * joint and the head circle with a margin. `src/ui` declares a structurally
 * identical type, so nothing in `src/ui` imports from `src/game`.
 */
export interface FigureShape {
  readonly width: number;
  readonly height: number;
  readonly bones: ReadonlyArray<ShapeBone>;
  readonly joints: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly head: { readonly x: number; readonly y: number; readonly r: number };
}

const HEAD_RADIUS = 0.06;
const SHAPE_MARGIN = 0.08;

/**
 * Projects joints with the view's yaw (screen x = x*cos(yaw) + z*sin(yaw),
 * screen y = y) into a `FigureShape`: the bones of `FIGURE_BONES`, a spine
 * from the head to the middle of the hips, a dot on each of the other joints,
 * and the head as a circle.
 */
export function projectFigure(joints: FigureJoints, view: FigureView): FigureShape {
  return projectFigureInFrame(joints, view, frameOfPoses([joints], view));
}

/** A fixed box in projected figure units (before the margin is applied: it already holds it). */
export interface FigureFrame {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

interface Flat {
  readonly x: number;
  readonly y: number;
}

function flatten(joints: FigureJoints, view: FigureView): Record<FigureJointName, Flat> {
  const yaw = FIGURE_VIEW_YAW_DEG[view] * DEG;
  const out = {} as Record<FigureJointName, Flat>;
  for (const name of FIGURE_JOINT_NAMES) {
    const p = joints[name];
    out[name] = { x: p.x * Math.cos(yaw) + p.z * Math.sin(yaw), y: p.y };
  }
  return out;
}

/** The smallest frame (with the margin) that holds every pose in `poses` when projected with `view`. */
function frameOfPoses(poses: ReadonlyArray<FigureJoints>, view: FigureView): FigureFrame {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const pose of poses) {
    const flat = flatten(pose, view);
    for (const name of FIGURE_JOINT_NAMES) {
      const r = name === 'head' ? HEAD_RADIUS : 0;
      xs.push(flat[name].x - r, flat[name].x + r);
      ys.push(flat[name].y - r, flat[name].y + r);
    }
  }
  const minX = Math.min(...xs) - SHAPE_MARGIN;
  const minY = Math.min(...ys) - SHAPE_MARGIN;
  return { minX, minY, width: Math.max(...xs) + SHAPE_MARGIN - minX, height: Math.max(...ys) + SHAPE_MARGIN - minY };
}

/**
 * The one frame a move's animation is drawn in: it holds the start and target
 * poses and their mirror images, so the box (and the size of the drawing)
 * stays the same through the whole animation and on both sides.
 */
export function figureFrame(figure: Figure): FigureFrame {
  return frameOfPoses([figure.start, figure.target, mirror(figure.start), mirror(figure.target)], figure.view);
}

/** Like `projectFigure`, but into a given frame instead of the pose's own bounding box. */
export function projectFigureInFrame(joints: FigureJoints, view: FigureView, frame: FigureFrame): FigureShape {
  const at = flatten(joints, view);
  const hipMid = { x: (at.hipL.x + at.hipR.x) / 2, y: (at.hipL.y + at.hipR.y) / 2 };
  const head = at.head;
  const lines = [
    ...FIGURE_BONES.map(([a, b]) => ({ a: at[a], b: at[b] })),
    { a: head, b: hipMid },
  ];
  const dots = FIGURE_JOINT_NAMES.filter((n) => n !== 'head').map((n) => at[n]);
  const shift = (p: Flat): Flat => ({ x: p.x - frame.minX, y: p.y - frame.minY });
  return {
    width: frame.width,
    height: frame.height,
    bones: lines.map(({ a, b }) => {
      const p = shift(a);
      const q = shift(b);
      return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
    }),
    joints: dots.map(shift),
    head: { ...shift(head), r: HEAD_RADIUS },
  };
}

const frames = new Map<MoveId, FigureFrame>();

/**
 * The drawn figure of a move at `elapsedMs` (the overlay's own render-loop
 * time since the figure appeared), or `undefined` for a move on the "no
 * figure" list. `side` is the prompted side from the RenderState. The figure
 * is drawn in the Intro_Card only: a sided move starts on the prompted side and
 * flips every second cycle (`figureAt`), so both sides are seen.
 * With `reducedMotion` the target pose of the prompted side is returned.
 */
export function moveFigureShape(
  moveId: MoveId,
  side: 'left' | 'right' | undefined,
  elapsedMs: number,
  reducedMotion: boolean,
): FigureShape | undefined {
  const figure = figureFor(moveId);
  if (figure === undefined) return undefined;
  const right = figure.sided && side === 'right';
  let pose: FigureJoints = figureAt(figure, elapsedMs + (right ? FIGURE_CYCLE_MS : 0), reducedMotion);
  if (reducedMotion && right) pose = mirror(pose);
  let frame = frames.get(moveId);
  if (frame === undefined) {
    frame = figureFrame(figure);
    frames.set(moveId, frame);
  }
  return projectFigureInFrame(pose, figure.view, frame);
}

/** The calibration figure as a drawable shape (front view). */
export function calibrationFigureShape(): FigureShape {
  return projectFigure(CALIBRATION_FIGURE.target, CALIBRATION_FIGURE.view);
}

// ---------------------------------------------------------------------------
// Intro_Card figure size (haunted-ui-and-audio Requirement 10.13, polish pass)
// ---------------------------------------------------------------------------

/** The share of the Figure_Reserve's height the Intro_Card figure's box takes (80%; the layout test allows 75% to 85%). */
export const INTRO_FIGURE_FILL = 0.8;

/** A drawn box in pixels. */
export interface IntroFigureBox {
  readonly width: number;
  readonly height: number;
}

/**
 * The box the Intro_Card figure is drawn in, inside a Figure_Reserve slot of
 * `slotW` by `slotH` pixels, for a frame of `frameAspect` (width over height).
 * The height is `INTRO_FIGURE_FILL` of the slot. The box is narrowed (width =
 * slot width, height = width over aspect) only when that width would not fit.
 * The box is for the fixed frame of the move, so it does not change while the
 * figure moves or flips. Bad input (a size or aspect that is not above 0)
 * gives an empty box.
 */
export function introFigureBox(slotW: number, slotH: number, frameAspect: number): IntroFigureBox {
  if (!(slotW > 0) || !(slotH > 0) || !(frameAspect > 0)) return { width: 0, height: 0 };
  const height = INTRO_FIGURE_FILL * slotH;
  const width = height * frameAspect;
  if (width <= slotW) return { width, height };
  return { width: slotW, height: slotW / frameAspect };
}
