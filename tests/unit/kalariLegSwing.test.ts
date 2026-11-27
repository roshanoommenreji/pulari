import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';
import { getRepMove } from '../../src/detector/moves/repMoves';
import { RepCounter } from '../../src/detector/repCounter';
import type { CalibrationProfile, DetectorEvent, MoveId, PoseFrame, Side } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const STEP_MS = 100;
const SHOULDER_WIDTH = 0.12;
const HIP_OFFSET_SWU = 0.7;
const THIGH_SWU = 1.6;
const SHIN_SWU = 1.6;
const STRAIGHT = 175;
const BENT = 100;
const REST = 0;
const FORWARD = 45;
const HIGH = 80;
const BETWEEN = (DEFAULT_THRESHOLDS.swing.restDeg + DEFAULT_THRESHOLDS.swing.forwardDeg) / 2;
const JUMP_TOLERANCE_EXTRA = 1;
const ASPECT = 640 / 480;
const DEG_TO_RAD = Math.PI / 180;
const PROFILE: CalibrationProfile = {
  torsoCentre: { x: 0.5, y: 0.45 },
  shoulderMidpoint: { x: 0.5, y: 0.45 - HIP_OFFSET_SWU * SHOULDER_WIDTH },
  shoulderWidth: SHOULDER_WIDTH,
  hipHeight: 0.45 + HIP_OFFSET_SWU * SHOULDER_WIDTH,
  neutralAngles: {},
};

/** One leg's state: hip flexion and knee angle in degrees. */
interface Leg {
  readonly flexion: number;
  readonly knee: number;
}
type Legs = readonly [Leg, Leg];

const leg = (flexion: number, knee = STRAIGHT): Leg => ({ flexion, knee });
const STAND: Legs = [leg(REST), leg(REST)];

/**
 * Standing body whose swinging leg is raised sideways in the image plane: the
 * thigh is rotated away from the torso by `flexion` and the shin follows at
 * the requested knee angle. Both legs are rebuilt, so the support leg is placed
 * the same way with zero flexion.
 */
function pose(legs: Legs, hipShiftY = 0): Measurements {
  const base: PoseFrame = buildBodyPose({ centre: { x: 0.5, y: 0.45 - hipShiftY } });
  const image = [...base.image];
  const place = (hip: number, knee: number, ankle: number, l: Leg, outward: 1 | -1): void => {
    const h = image[hip]!;
    const a = l.flexion * DEG_TO_RAD;
    const thigh = { x: Math.sin(a) * outward, y: Math.cos(a) };
    const bend = (180 - l.knee) * DEG_TO_RAD * outward;
    const shinAngle = a + bend;
    const shin = { x: Math.sin(shinAngle) * outward, y: Math.cos(shinAngle) };
    const k = { x: h.x + (thigh.x * THIGH_SWU * SHOULDER_WIDTH) / ASPECT, y: h.y + thigh.y * THIGH_SWU * SHOULDER_WIDTH };
    image[knee] = { ...image[knee]!, ...k };
    image[ankle] = {
      ...image[ankle]!,
      x: k.x + (shin.x * SHIN_SWU * SHOULDER_WIDTH) / ASPECT,
      y: k.y + shin.y * SHIN_SWU * SHOULDER_WIDTH,
    };
  };
  place(LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE, legs[0], 1);
  place(LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE, legs[1], -1);
  return measureFrame({ ...base, image }, DEFAULT_THRESHOLDS, PROFILE);
}

function counter(): RepCounter {
  const def = getRepMove('kalari-leg-swing', 'standing');
  if (def === undefined) throw new Error('kalari-leg-swing is not registered');
  return new RepCounter(def, DEFAULT_THRESHOLDS);
}

function run(c: RepCounter, frames: readonly Legs[], hipShiftY = 0): DetectorEvent[] {
  return frames.flatMap((legs, i) => c.processFrame(pose(legs, hipShiftY), i * STEP_MS, false));
}

const swingLeft = (flexion: number, knee = STRAIGHT): Legs => [leg(flexion, knee), leg(REST)];
const swingRight = (flexion: number, knee = STRAIGHT): Legs => [leg(REST), leg(flexion, knee)];

describe('kalari-leg-swing (standing)', () => {
  it('is registered and supported', () => {
    expect(getRepMove('kalari-leg-swing', 'standing')?.checksJump).toBe(true);
    expect(SUPPORTED_MOVES).toContain('kalari-leg-swing' satisfies MoveId);
  });

  it('measures the synthetic swing as intended', () => {
    const m = pose(swingLeft(FORWARD));
    expect(m.hipFlexionLeft).toBeGreaterThan(DEFAULT_THRESHOLDS.swing.forwardDeg);
    expect(m.hipFlexionRight).toBeLessThan(DEFAULT_THRESHOLDS.swing.restDeg);
    expect(m.kneeLeft).toBeGreaterThan(DEFAULT_THRESHOLDS.swing.straightLegDeg);
  });

  it('counts left and right swings with the swinging side and per-side counts, and no alternation field', () => {
    const c = counter();
    const L = swingLeft(FORWARD);
    const R = swingRight(FORWARD);
    const events = run(c, [STAND, L, L, L, L, STAND, R, R, R, R, STAND, L, L, L, L, STAND]);
    const rep = (count: number, side: Side, sideCount: number, at: number): DetectorEvent => ({
      type: 'rep-completed',
      moveId: 'kalari-leg-swing',
      count,
      side,
      sideCount,
      timestampMs: at * STEP_MS,
    });
    expect(events).toEqual([rep(1, 'left', 1, 5), rep(2, 'right', 1, 10), rep(3, 'left', 2, 15)]);
    expect(events.every((e) => !('alternated' in e))).toBe(true);
  });

  it('counts a higher swing the same as one that only reaches the threshold', () => {
    const reached = run(counter(), [STAND, swingLeft(FORWARD), swingLeft(FORWARD), swingLeft(FORWARD), swingLeft(FORWARD), STAND]);
    const higher = run(counter(), [STAND, swingLeft(HIGH), swingLeft(HIGH), swingLeft(HIGH), swingLeft(HIGH), STAND]);
    expect(reached).toHaveLength(1);
    expect(higher).toEqual(reached);
  });

  it('does not count a swing that stays under the forward threshold', () => {
    const M = swingLeft(BETWEEN);
    expect(run(counter(), [STAND, M, M, M, M, STAND])).toEqual([]);
  });

  it('does not count when the swinging knee bends during the swing', () => {
    const L = swingLeft(FORWARD);
    const bent = swingLeft(FORWARD, BENT);
    expect(run(counter(), [STAND, L, bent, L, L, STAND])).toEqual([]);
  });

  it('ignores swings while the support knee is bent', () => {
    const support: Leg = leg(REST, BENT);
    const frames: Legs[] = [
      [leg(REST), support],
      [leg(FORWARD), support],
      [leg(FORWARD), support],
      [leg(FORWARD), support],
      [leg(REST), support],
    ];
    expect(run(counter(), frames)).toEqual([]);
  });

  it('does not count when a jump happens during the cycle', () => {
    const c = counter();
    const L = swingLeft(FORWARD);
    const jump = DEFAULT_THRESHOLDS.safety.noJumpTolerance + JUMP_TOLERANCE_EXTRA;
    const events = [
      ...run(c, [STAND, L, L]),
      ...c.processFrame(pose(L, jump * SHOULDER_WIDTH), 3 * STEP_MS, false),
      ...[L, L, STAND].flatMap((legs, i) => c.processFrame(pose(legs), (4 + i) * STEP_MS, false)),
    ];
    expect(events).toEqual([]);
  });

  it('emits nothing without a hip height profile', () => {
    const c = counter();
    const frame = measureFrame(buildBodyPose({}), DEFAULT_THRESHOLDS);
    expect(c.processFrame(frame, 0, false)).toEqual([]);
    expect(c.count).toBe(0);
  });
});
