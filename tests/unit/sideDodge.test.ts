import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { measureFrame } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';
import { getRepMove } from '../../src/detector/moves/repMoves';
import { RepCounter } from '../../src/detector/repCounter';
import type { CalibrationProfile, DetectorEvent, MoveId, Side } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const STEP_MS = 100;
const SHOULDER_WIDTH = 0.12;
const HIP_OFFSET_SWU = 0.7;
const ASPECT = 640 / 480;
const CENTRE = { x: 0.5, y: 0.45 };
const PROFILE: CalibrationProfile = {
  torsoCentre: CENTRE,
  shoulderMidpoint: { x: 0.5, y: 0.45 - HIP_OFFSET_SWU * SHOULDER_WIDTH },
  shoulderWidth: SHOULDER_WIDTH,
  hipHeight: 0.45 + HIP_OFFSET_SWU * SHOULDER_WIDTH,
  neutralAngles: {},
};
const { shiftSwu, centreSwu, limitSwu } = DEFAULT_THRESHOLDS.dodge;
const MIDDLE = (shiftSwu + centreSwu) / 2;
const JUMP_SWU = DEFAULT_THRESHOLDS.safety.noJumpTolerance + 1;

/** Torso centre moved by `shiftSwu` toward the player's left (positive) or right (negative), and `rise` up. */
function pose(shiftSwuValue: number, riseSwu = 0): Measurements {
  const frame = buildBodyPose({
    centre: { x: CENTRE.x + (shiftSwuValue * SHOULDER_WIDTH) / ASPECT, y: CENTRE.y - riseSwu * SHOULDER_WIDTH },
  });
  return measureFrame(frame, DEFAULT_THRESHOLDS, PROFILE);
}

function counter(): RepCounter {
  const def = getRepMove('side-dodge', 'standing');
  if (def === undefined) throw new Error('side-dodge is not registered');
  return new RepCounter(def, DEFAULT_THRESHOLDS);
}

function run(c: RepCounter, shifts: readonly number[]): DetectorEvent[] {
  return shifts.flatMap((s, i) => c.processFrame(pose(s), i * STEP_MS, false));
}

const rep = (count: number, side: Side, sideCount: number, at: number): DetectorEvent => ({
  type: 'rep-completed',
  moveId: 'side-dodge',
  count,
  side,
  sideCount,
  timestampMs: at * STEP_MS,
});

describe('side-dodge (standing)', () => {
  it('is registered and supported', () => {
    expect(getRepMove('side-dodge', 'standing')?.checksJump).toBe(true);
    expect(SUPPORTED_MOVES).toContain('side-dodge' satisfies MoveId);
  });

  it('measures a leftward shift as positive torsoShift', () => {
    expect(pose(0.8).torsoShift).toBeCloseTo(0.8, 5);
    expect(pose(-0.8).torsoShift).toBeCloseTo(-0.8, 5);
  });

  it('reports the player\'s anatomical side and counts each direction separately', () => {
    const events = run(counter(), [0, 0.8, 0.8, 0.8, 0.8, 0, -0.8, -0.8, -0.8, -0.8, 0, 0.8, 0.8, 0.8, 0.8, 0]);
    expect(events).toEqual([rep(1, 'left', 1, 5), rep(2, 'right', 1, 10), rep(3, 'left', 2, 15)]);
  });

  it('counts a shift beyond the limit the same as one just past the threshold', () => {
    const near = shiftSwu + 0.05;
    const beyond = limitSwu + 1;
    const reached = run(counter(), [0, near, near, near, near, 0]);
    const far = run(counter(), [0, beyond, beyond, beyond, beyond, 0]);
    expect(reached).toHaveLength(1);
    expect(far).toEqual(reached);
  });

  it('does not count a shift that stays under the threshold', () => {
    expect(run(counter(), [0, MIDDLE, MIDDLE, MIDDLE, 0])).toEqual([]);
  });

  it('needs a return inside the centre band before the next rep', () => {
    const events = run(counter(), [0, 0.8, 0.8, 0.8, 0.8, MIDDLE, 0.8, 0.8, 0.8, 0.8, 0]);
    expect(events).toEqual([rep(1, 'left', 1, 10)]);
  });

  it('does not count when a jump happens during the cycle', () => {
    const c = counter();
    const events = [
      ...run(c, [0, 0.8, 0.8]),
      ...c.processFrame(pose(0.8, JUMP_SWU), 3 * STEP_MS, false),
      ...[0.8, 0.8, 0].flatMap((s, i) => c.processFrame(pose(s), (4 + i) * STEP_MS, false)),
    ];
    expect(events).toEqual([]);
  });

  it('emits nothing without a profile', () => {
    const c = counter();
    const frame = measureFrame(buildBodyPose({}), DEFAULT_THRESHOLDS);
    expect(c.processFrame(frame, 0, false)).toEqual([]);
    expect(c.count).toBe(0);
  });
});
