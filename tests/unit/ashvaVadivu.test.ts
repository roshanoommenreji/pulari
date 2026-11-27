import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { measureFrame } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';
import { getRepMove } from '../../src/detector/moves/repMoves';
import { RepCounter } from '../../src/detector/repCounter';
import type { CalibrationProfile, DetectorEvent, MoveId } from '../../src/detector/types';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { buildBodyPose } from '../generators/bodyPose';

const STEP_MS = 100;
const STRAIGHT = 175;
const BENT = 100;
const MID = 148;
const JUMP_TOLERANCE_EXTRA = 1;
const SHOULDER_WIDTH = 0.12;
const HIP_OFFSET_SWU = 0.7;
const PROFILE: CalibrationProfile = {
  torsoCentre: { x: 0.5, y: 0.45 },
  shoulderMidpoint: { x: 0.5, y: 0.45 - HIP_OFFSET_SWU * SHOULDER_WIDTH },
  shoulderWidth: SHOULDER_WIDTH,
  hipHeight: 0.45 + HIP_OFFSET_SWU * SHOULDER_WIDTH,
  neutralAngles: {},
};

function pose(left: number, right: number, hipShiftY = 0): Measurements {
  const frame = buildBodyPose({
    kneeLeftDeg: left,
    kneeRightDeg: right,
    centre: { x: 0.5, y: 0.45 - hipShiftY },
  });
  return measureFrame(frame, DEFAULT_THRESHOLDS, PROFILE);
}

function counter(): RepCounter {
  const def = getRepMove('ashva-vadivu', 'standing');
  if (def === undefined) throw new Error('ashva-vadivu is not registered');
  return new RepCounter(def, DEFAULT_THRESHOLDS);
}

function run(c: RepCounter, knees: ReadonlyArray<readonly [number, number]>, hipShiftY = 0): DetectorEvent[] {
  return knees.flatMap(([l, r], i) => c.processFrame(pose(l, r, hipShiftY), i * STEP_MS, false));
}

describe('ashva-vadivu (standing)', () => {
  it('is registered and supported', () => {
    expect(getRepMove('ashva-vadivu', 'standing')?.checksJump).toBe(true);
    expect(SUPPORTED_MOVES).toContain('ashva-vadivu' satisfies MoveId);
  });

  it('counts a left lunge with side left and a right lunge with side right, tracking per-side counts', () => {
    const c = counter();
    const L: [number, number] = [BENT, STRAIGHT];
    const R: [number, number] = [STRAIGHT, BENT];
    const S: [number, number] = [STRAIGHT, STRAIGHT];
    const events = run(c, [S, L, L, L, L, S, R, R, R, R, S, L, L, L, L, S]);
    expect(events).toEqual([
      { type: 'rep-completed', moveId: 'ashva-vadivu', count: 1, side: 'left', sideCount: 1, timestampMs: 5 * STEP_MS },
      { type: 'rep-completed', moveId: 'ashva-vadivu', count: 2, side: 'right', sideCount: 1, timestampMs: 10 * STEP_MS },
      { type: 'rep-completed', moveId: 'ashva-vadivu', count: 3, side: 'left', sideCount: 2, timestampMs: 15 * STEP_MS },
    ]);
    expect(events.every((e) => !('alternated' in e))).toBe(true);
  });

  it('does not count when both knees are bent in the same cycle', () => {
    const c = counter();
    const L: [number, number] = [BENT, STRAIGHT];
    const B: [number, number] = [BENT, BENT];
    const S: [number, number] = [STRAIGHT, STRAIGHT];
    expect(run(c, [S, L, L, B, L, L, S, S])).toEqual([]);
  });

  it('does not count a partial bend or a start while already bent', () => {
    const c = counter();
    const S: [number, number] = [STRAIGHT, STRAIGHT];
    const M: [number, number] = [MID, STRAIGHT];
    const L: [number, number] = [BENT, STRAIGHT];
    expect(run(c, [S, M, M, M, S])).toEqual([]);
    expect(run(counter(), [L, L, L, S])).toEqual([]);
  });

  it('does not count when a jump happens during the cycle', () => {
    const c = counter();
    const L: [number, number] = [BENT, STRAIGHT];
    const S: [number, number] = [STRAIGHT, STRAIGHT];
    const jump = DEFAULT_THRESHOLDS.safety.noJumpTolerance + JUMP_TOLERANCE_EXTRA;
    const events = [
      ...run(c, [S, L, L]),
      ...c.processFrame(pose(BENT, STRAIGHT, jump * SHOULDER_WIDTH), 3 * STEP_MS, false),
      ...[L, L, S].flatMap((k, i) => c.processFrame(pose(k[0], k[1]), (4 + i) * STEP_MS, false)),
    ];
    expect(events).toEqual([]);
  });

  it('emits nothing without a hip height profile', () => {
    const c = counter();
    const frame = measureFrame(buildBodyPose({ kneeLeftDeg: BENT }), DEFAULT_THRESHOLDS);
    expect(c.processFrame(frame, 0, false)).toEqual([]);
    expect(c.count).toBe(0);
  });
});
