/**
 * Figure threshold test (haunted-ui-and-audio task 3.2, Requirements 10.4, 10.5, 10.12).
 *
 * Each move's Figure is turned into a PoseFrame (world landmarks from the 3D
 * joints, image landmarks from a front projection, the way the detector
 * receives them) and run through the detector's own code: `measureFrame`,
 * `getRepMove` and `HOLD_EVALUATORS`, with `DEFAULT_THRESHOLDS`. No threshold is
 * copied here. Failure messages name the move, side, measure, value and
 * threshold.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, getConfigValue } from '../../src/detector/config';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';
import { HOLD_EVALUATORS } from '../../src/detector/moves/holdMoves';
import { getRepMove } from '../../src/detector/moves/repMoves';
import { isFootNearKnee } from '../../src/detector/moves/vrikshasana';
import type { CalibrationProfile, HoldMoveId, Landmark, MoveId, PoseFrame, RepMoveId, Side } from '../../src/detector/types';
import { FIGURES, NO_FIGURE_MOVES, mirror } from '../../src/game/figures';
import type { FigureJointName, FigureJoints, Point } from '../../src/game/figures';

const CONFIG = DEFAULT_THRESHOLDS;

// ---------------------------------------------------------------------------
// Figure joints -> PoseFrame
// ---------------------------------------------------------------------------

/** Square image, so pixel space equals normalised space. */
const IMAGE_SIZE = { width: 1000, height: 1000 } as const;
/** Image units per figure unit: a shoulder width (0.2) is 0.12 of the image height. */
const IMAGE_SCALE = 0.6;
const IMAGE_X0 = 0.5;
const IMAGE_Y0 = 0.12;
/** Metres per figure unit: a shoulder width (0.2) is 0.4 m. */
const METRES_PER_UNIT = 2;
const VISIBLE = 1;
/** Foot offsets (figure units) used for the heel and toe landmarks, which no move reads except the kickstand. */
const HEEL_DROP = 0.03;
const TOE_DROP = 0.05;
const TOE_FORWARD = 0.1;
const EAR_OFFSET = 0.02;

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

/** Positions of all 33 landmarks as figure-space points. Face and hands are fixed plausible spots. */
function landmarkPoints(joints: FigureJoints): Point[] {
  const points: Point[] = Array.from({ length: 33 }, () => joints.head);
  for (const [name, index] of JOINT_LANDMARK) points[index] = joints[name];
  const head = joints.head;
  points[LM.LEFT_EAR] = { ...head, x: head.x + EAR_OFFSET };
  points[LM.RIGHT_EAR] = { ...head, x: head.x - EAR_OFFSET };
  // Hands sit on the wrists.
  for (const index of [LM.LEFT_PINKY, LM.LEFT_INDEX, LM.LEFT_THUMB]) points[index] = joints.wristL;
  for (const index of [LM.RIGHT_PINKY, LM.RIGHT_INDEX, LM.RIGHT_THUMB]) points[index] = joints.wristR;
  // Heel just below the ankle, toe below and forward of it, so no kickstand shape appears by accident.
  const foot = (ankle: Point): { heel: Point; toe: Point } => ({
    heel: { x: ankle.x, y: ankle.y + HEEL_DROP, z: ankle.z },
    toe: { x: ankle.x, y: ankle.y + TOE_DROP, z: ankle.z + TOE_FORWARD },
  });
  const left = foot(joints.ankleL);
  const right = foot(joints.ankleR);
  points[LM.LEFT_HEEL] = left.heel;
  points[LM.LEFT_FOOT_INDEX] = left.toe;
  points[LM.RIGHT_HEEL] = right.heel;
  points[LM.RIGHT_FOOT_INDEX] = right.toe;
  return points;
}

/** A frame with world landmarks (3D, hip-centred, metres) and image landmarks (front projection, (x, y) only). */
function frameOf(joints: FigureJoints): PoseFrame {
  const points = landmarkPoints(joints);
  const hipMid = {
    x: (joints.hipL.x + joints.hipR.x) / 2,
    y: (joints.hipL.y + joints.hipR.y) / 2,
    z: (joints.hipL.z + joints.hipR.z) / 2,
  };
  const image: Landmark[] = points.map((p) => ({
    x: IMAGE_X0 + p.x * IMAGE_SCALE,
    y: IMAGE_Y0 + p.y * IMAGE_SCALE,
    z: 0,
    visibility: VISIBLE,
  }));
  // MediaPipe world z is smaller toward the camera; a figure faces the viewer, so forward is negative z.
  const world: Landmark[] = points.map((p) => ({
    x: (p.x - hipMid.x) * METRES_PER_UNIT,
    y: (p.y - hipMid.y) * METRES_PER_UNIT,
    z: -(p.z - hipMid.z) * METRES_PER_UNIT,
    visibility: VISIBLE,
  }));
  return { timestampMs: 0, imageSize: IMAGE_SIZE, image, world };
}

/** The calibration profile a player standing in `start` would have: torso centre and hip height. */
function profileOf(start: PoseFrame): CalibrationProfile {
  const at = (...indices: number[]): { x: number; y: number } => ({
    x: indices.reduce((sum, i) => sum + start.image[i]!.x, 0) / indices.length,
    y: indices.reduce((sum, i) => sum + start.image[i]!.y, 0) / indices.length,
  });
  return {
    torsoCentre: at(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP),
    shoulderMidpoint: at(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER),
    shoulderWidth: Math.abs(start.image[LM.LEFT_SHOULDER]!.x - start.image[LM.RIGHT_SHOULDER]!.x),
    hipHeight: at(LM.LEFT_HIP, LM.RIGHT_HIP).y,
    neutralAngles: {},
  };
}

interface SideCase {
  readonly side: Side | undefined;
  readonly start: FigureJoints;
  readonly target: FigureJoints;
}

/** The cases to check for a move: left and right for a sided move, one for the rest. */
function casesOf(moveId: MoveId): readonly SideCase[] {
  const figure = FIGURES[moveId];
  if (!figure.sided) return [{ side: undefined, start: figure.start, target: figure.target }];
  return [
    { side: 'left', start: figure.start, target: figure.target },
    { side: 'right', start: mirror(figure.start), target: mirror(figure.target) },
  ];
}

const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');

function label(moveId: MoveId, side: Side | undefined, what: string): string {
  return `${moveId}${side === undefined ? '' : ` (${side})`}: ${what}`;
}

/** Asserts `ok`, with a message that names the move, side, measure, value and threshold. */
function check(
  ok: boolean,
  moveId: MoveId,
  side: Side | undefined,
  measure: string,
  value: number | string | undefined,
  threshold: string,
): void {
  const shown = typeof value === 'number' ? value.toFixed(3) : String(value);
  expect(ok, label(moveId, side, `${measure} = ${shown}, needs ${threshold}`)).toBe(true);
}

const TO_CHECK = (Object.keys(FIGURES) as MoveId[]).filter((id) => !NO_FIGURE_MOVES.includes(id));
const REP_MOVES = TO_CHECK.filter((id): id is RepMoveId => getRepMove(id as RepMoveId, 'standing') !== undefined);
const HOLD_MOVES = TO_CHECK.filter((id): id is HoldMoveId => HOLD_EVALUATORS[id as HoldMoveId] !== undefined);

describe('figure threshold test (Requirements 10.4, 10.5, 10.12)', () => {
  it('covers every move: each is a rep move, a hold move, or on the "no figure" list', () => {
    const all = Object.keys(FIGURES) as MoveId[];
    expect([...REP_MOVES, ...HOLD_MOVES].sort()).toEqual(TO_CHECK.slice().sort());
    expect(all).toHaveLength(9);
    // Moves on the explicit "no figure" list are named here and skipped below.
    for (const id of NO_FIGURE_MOVES) expect(all, `no-figure move ${id} is not a move`).toContain(id);
  });

  describe.each(REP_MOVES)('rep move %s', (moveId) => {
    const def = getRepMove(moveId, 'standing')!;
    for (const { side, start, target } of casesOf(moveId)) {
      const sideName = side ?? 'both';
      const profile = profileOf(frameOf(start));

      it(`target enters the move state (${sideName})`, () => {
        const m = measureFrame(frameOf(target), CONFIG, profile);
        const samples = def.sample(m, CONFIG);
        expect(samples).toHaveLength(def.channels.length);
        def.channels.forEach((channel, i) => {
          const sample = samples[i];
          const threshold = getConfigValue(CONFIG, channel.enter.threshold);
          const should = side === undefined || channel.side === side;
          check(sample !== undefined, moveId, channel.side, `${channel.id} sample`, sample === undefined ? 'unavailable' : 'present', 'a sample');
          if (sample?.enterValue === undefined) return;
          const crossed = channel.enter.dir === 'below' ? sample.enterValue < threshold : sample.enterValue > threshold;
          if (should) {
            check(sample.enterAllowed, moveId, channel.side, `${channel.id} enterAllowed`, String(sample.enterAllowed), 'true');
            check(sample.qualifies === true, moveId, channel.side, `${channel.id} qualifies`, String(sample.qualifies), 'true');
            check(crossed, moveId, channel.side, `${channel.id} enterValue`, sample.enterValue, `${channel.enter.dir} ${channel.enter.threshold} = ${threshold}`);
          } else {
            // The other side's channel must stay out, so the figure shows the right side.
            check(!crossed, moveId, channel.side, `${channel.id} enterValue (wrong side)`, sample.enterValue, `not ${channel.enter.dir} ${channel.enter.threshold} = ${threshold}`);
          }
        });
      });

      it(`start pose is in the rest state (${sideName})`, () => {
        const m = measureFrame(frameOf(start), CONFIG, profile);
        const samples = def.sample(m, CONFIG);
        def.channels.forEach((channel, i) => {
          const sample = samples[i];
          const threshold = getConfigValue(CONFIG, channel.exit.threshold);
          check(sample?.exitValue !== undefined, moveId, channel.side, `${channel.id} exit sample`, sample === undefined ? 'unavailable' : 'present', 'a value');
          const value = sample?.exitValue ?? Number.NaN;
          const crossed = channel.exit.dir === 'below' ? value < threshold : value > threshold;
          check(crossed, moveId, channel.side, `${channel.id} exitValue`, value, `${channel.exit.dir} ${channel.exit.threshold} = ${threshold}`);
        });
      });
    }
  });

  describe.each(HOLD_MOVES)('hold move %s', (moveId) => {
    const evaluate = HOLD_EVALUATORS[moveId]!;
    for (const { side, start, target } of casesOf(moveId)) {
      const sideName = side ?? 'both';

      it(`target is valid at the entry tolerance (${sideName})`, () => {
        const m = measureFrame(frameOf(target), CONFIG);
        const result = evaluate(m, CONFIG, 'entry', false);
        check(result.valid, moveId, side, 'entry evaluation', String(result.valid), 'valid');
        if (side !== undefined) {
          check(result.side === side, moveId, side, 'detected side', result.side, `side ${side}`);
          // With the side locked to the right one it stays valid, locked to the other it is not.
          check(evaluate(m, CONFIG, 'entry', false, side).valid, moveId, side, `evaluation locked to ${side}`, 'invalid', 'valid');
          check(!evaluate(m, CONFIG, 'entry', false, other(side)).valid, moveId, side, `evaluation locked to ${other(side)}`, 'valid', 'invalid');
        }
      });

      it(`start pose is not valid (${sideName})`, () => {
        const m = measureFrame(frameOf(start), CONFIG);
        const result = evaluate(m, CONFIG, 'entry', false);
        check(!result.valid, moveId, side, 'entry evaluation of the start pose', String(result.valid), 'not valid');
      });
    }
  });

  describe('gaja-vadivu clasped hands', () => {
    const wristTol = CONFIG.virabhadra.armHorizontalTolSwu.entry;
    const together = CONFIG.pranamasana.palmsTogether.entry;
    const elbowMin = CONFIG.arm.straightDeg;
    for (const frameName of ['start', 'target'] as const) {
      it(`${frameName}: arms straight forward at shoulder height, wrists together`, () => {
        const m: Measurements = measureFrame(frameOf(FIGURES['gaja-vadivu'][frameName]), CONFIG);
        const id = 'gaja-vadivu';
        for (const side of ['left', 'right'] as const) {
          const elbow = side === 'left' ? m.elbowLeft : m.elbowRight;
          const height = m.wristHeight[side];
          check(elbow !== undefined && elbow >= elbowMin, id, side, `${frameName} elbow angle`, elbow, `at least arm.straightDeg = ${elbowMin}`);
          check(height !== undefined && Math.abs(height) <= wristTol, id, side, `${frameName} wrist height above shoulder (SWU)`, height, `within ${wristTol} (virabhadra.armHorizontalTolSwu.entry)`);
        }
        check(m.wristDistance !== undefined && m.wristDistance <= together, id, undefined, `${frameName} wrist distance (SWU)`, m.wristDistance, `at most ${together} (pranamasana.palmsTogether.entry)`);
      });
    }
  });

  describe('vrikshasana lifted foot', () => {
    for (const { side, target } of casesOf('vrikshasana')) {
      it(`foot is on the calf or inner thigh, outside the knee band (${side})`, () => {
        const m = measureFrame(frameOf(target), CONFIG);
        const id = 'vrikshasana';
        const lifted = other(side!);
        const foot = m.footPlacement[lifted];
        const near = Math.min(foot.calfDistance ?? Number.POSITIVE_INFINITY, foot.thighDistance ?? Number.POSITIVE_INFINITY);
        const reach = CONFIG.vrikshasana.footTolSwu.entry;
        const band = CONFIG.vrikshasana.kneeBandSwu.entry;
        const knee = lifted === 'left' ? m.kneeLeft : m.kneeRight;
        check(near <= reach, id, side, 'distance to the standing calf or inner thigh (SWU)', near, `at most ${reach} (footTolSwu.entry)`);
        check(foot.ankleKneeHeight !== undefined && foot.ankleKneeHeight > band, id, side, 'lifted ankle height below the standing knee (SWU)', foot.ankleKneeHeight, `above ${band} (kneeBandSwu.entry)`);
        check(
          knee !== undefined && knee >= CONFIG.vrikshasana.liftedKneeMin.entry && knee <= CONFIG.vrikshasana.liftedKneeMax.entry,
          id,
          side,
          'lifted knee angle',
          knee,
          `${CONFIG.vrikshasana.liftedKneeMin.entry} to ${CONFIG.vrikshasana.liftedKneeMax.entry}`,
        );
        check(!isFootNearKnee(m, CONFIG, false), id, side, 'isFootNearKnee', 'true', 'false');
      });
    }
  });
});
