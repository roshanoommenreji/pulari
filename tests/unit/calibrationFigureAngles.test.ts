/**
 * Calibration figure angle test (haunted-ui-and-audio task 3.5, Requirement 11.2).
 *
 * The calibration Figure is turned into a PoseFrame (world landmarks from the
 * joints, image landmarks from a front projection, as the detector receives
 * them) and run through the detector's own `measureFrame` and `MoveDetector`
 * with `DEFAULT_THRESHOLDS`. Failure messages name the measure, value and
 * threshold. No threshold is copied here.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { MoveDetector } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import type { DetectorEvent, Landmark, PoseFrame } from '../../src/detector/types';
import { CALIBRATION_FIGURE } from '../../src/game/figures';
import type { FigureJointName, FigureJoints, Point } from '../../src/game/figures';

const CONFIG = DEFAULT_THRESHOLDS;

/** Shoulder abduction limit of Requirement 11.2, in degrees. */
const SHOULDER_LIMIT_DEG = 30;
/** Square image, so pixel space equals normalised space. */
const IMAGE_SIZE = { width: 1000, height: 1000 } as const;
const IMAGE_SCALE = 0.6;
const IMAGE_X0 = 0.5;
const IMAGE_Y0 = 0.12;
const METRES_PER_UNIT = 2;
const FRAME_MS = 1000 / 30;

const JOINT_LANDMARK: ReadonlyArray<readonly [FigureJointName, number]> = [
  ['shoulderL', LM.LEFT_SHOULDER],
  ['shoulderR', LM.RIGHT_SHOULDER],
  ['elbowL', LM.LEFT_ELBOW],
  ['elbowR', LM.RIGHT_ELBOW],
  ['wristL', LM.LEFT_WRIST],
  ['wristR', LM.RIGHT_WRIST],
  ['hipL', LM.LEFT_HIP],
  ['hipR', LM.RIGHT_HIP],
  ['kneeL', LM.LEFT_KNEE],
  ['kneeR', LM.RIGHT_KNEE],
  ['ankleL', LM.LEFT_ANKLE],
  ['ankleR', LM.RIGHT_ANKLE],
];

function landmarkPoints(joints: FigureJoints): Point[] {
  const points: Point[] = Array.from({ length: 33 }, () => joints.head);
  for (const [name, index] of JOINT_LANDMARK) points[index] = joints[name];
  points[LM.LEFT_EAR] = { ...joints.head, x: joints.head.x + 0.02 };
  points[LM.RIGHT_EAR] = { ...joints.head, x: joints.head.x - 0.02 };
  for (const index of [LM.LEFT_PINKY, LM.LEFT_INDEX, LM.LEFT_THUMB]) points[index] = joints.wristL;
  for (const index of [LM.RIGHT_PINKY, LM.RIGHT_INDEX, LM.RIGHT_THUMB]) points[index] = joints.wristR;
  const foot = (ankle: Point): { heel: Point; toe: Point } => ({
    heel: { x: ankle.x, y: ankle.y + 0.03, z: ankle.z },
    toe: { x: ankle.x, y: ankle.y + 0.05, z: ankle.z + 0.1 },
  });
  const left = foot(joints.ankleL);
  const right = foot(joints.ankleR);
  points[LM.LEFT_HEEL] = left.heel;
  points[LM.LEFT_FOOT_INDEX] = left.toe;
  points[LM.RIGHT_HEEL] = right.heel;
  points[LM.RIGHT_FOOT_INDEX] = right.toe;
  return points;
}

function frameOf(joints: FigureJoints, timestampMs: number): PoseFrame {
  const points = landmarkPoints(joints);
  const hipMid = {
    x: (joints.hipL.x + joints.hipR.x) / 2,
    y: (joints.hipL.y + joints.hipR.y) / 2,
    z: (joints.hipL.z + joints.hipR.z) / 2,
  };
  const image: Landmark[] = points.map((p) => ({ x: IMAGE_X0 + p.x * IMAGE_SCALE, y: IMAGE_Y0 + p.y * IMAGE_SCALE, z: 0, visibility: 1 }));
  const world: Landmark[] = points.map((p) => ({
    x: (p.x - hipMid.x) * METRES_PER_UNIT,
    y: (p.y - hipMid.y) * METRES_PER_UNIT,
    z: -(p.z - hipMid.z) * METRES_PER_UNIT,
    visibility: 1,
  }));
  return { timestampMs, imageSize: IMAGE_SIZE, image, world };
}

const FIGURE = CALIBRATION_FIGURE.target;
const M = measureFrame(frameOf(FIGURE, 0), CONFIG);

/** Asserts `ok` with a message naming the measure, value and threshold. */
function check(ok: boolean, measure: string, value: number | undefined, threshold: string): void {
  const shown = value === undefined ? 'unavailable' : value.toFixed(3);
  expect(ok, `calibration figure: ${measure} = ${shown}, needs ${threshold}`).toBe(true);
}

describe('calibration figure angle test (Requirement 11.2)', () => {
  const sides = [
    ['left', M.kneeLeft, M.elbowLeft, M.shoulderLeft],
    ['right', M.kneeRight, M.elbowRight, M.shoulderRight],
  ] as const;

  it.each(sides)('%s knee is at or above squat.straightDeg', (side, knee) => {
    check(knee !== undefined && knee >= CONFIG.squat.straightDeg, `${side} knee angle`, knee, `at least squat.straightDeg = ${CONFIG.squat.straightDeg}`);
  });

  it.each(sides)('%s shoulder angle is below 30 degrees', (side, _knee, _elbow, shoulder) => {
    check(shoulder !== undefined && shoulder < SHOULDER_LIMIT_DEG, `${side} shoulder angle`, shoulder, `below ${SHOULDER_LIMIT_DEG}`);
  });

  it.each(sides)('%s elbow is at or above arm.straightDeg', (side, _knee, elbow) => {
    check(elbow !== undefined && elbow >= CONFIG.arm.straightDeg, `${side} elbow angle`, elbow, `at least arm.straightDeg = ${CONFIG.arm.straightDeg}`);
  });

  it('arms hang at the sides: wrists below the shoulders and well apart', () => {
    for (const side of ['left', 'right'] as const) {
      const height = M.wristHeight[side];
      check(height !== undefined && height < 0, `${side} wrist height above shoulder (SWU)`, height, 'below 0');
    }
    const apart = CONFIG.pranamasana.palmsTogether.entry;
    check(M.wristDistance !== undefined && M.wristDistance > 2 * apart, 'wrist distance (SWU)', M.wristDistance, `above 2 x pranamasana.palmsTogether.entry = ${2 * apart}`);
  });

  it('hips and shoulders are level', () => {
    const f = frameOf(FIGURE, 0);
    const tilt = (a: number, b: number): number => Math.abs(f.image[a]!.y - f.image[b]!.y);
    expect(tilt(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER)).toBeLessThan(1e-9);
    expect(tilt(LM.LEFT_HIP, LM.RIGHT_HIP)).toBeLessThan(1e-9);
  });

  it('a detector calibration fed the figure for the calibration window completes with a profile', () => {
    const detector = new MoveDetector();
    detector.startCalibration();
    const events: DetectorEvent[] = [];
    const frames = Math.ceil((CONFIG.calibration.durationMs + 1000) / FRAME_MS);
    for (let i = 0; i < frames; i += 1) events.push(...detector.processFrame(frameOf(FIGURE, 1000 + i * FRAME_MS)));
    const failed = events.filter((e) => e.type === 'calibration-failed');
    const done = events.filter((e) => e.type === 'calibration-complete');
    expect(failed, 'calibration failed').toHaveLength(0);
    expect(done, 'calibration-complete events').toHaveLength(1);
    expect(detector.getCalibrationProfile()).toBeDefined();
  });
});
