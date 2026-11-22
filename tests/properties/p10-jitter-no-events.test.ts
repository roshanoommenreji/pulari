// Feature: move-detector, Property 10: Jitter smaller than hysteresis adds no events
// **Validates: Requirements 4.3, 23.5**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MoveDetector } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import type { CalibrationProfile, Landmark, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { buildRepSequence, repPlan } from '../generators/repSequence';

const STRAIGHT_DEG = 180;
const CENTRE = { x: 0.5, y: 0.45 };
/** Generated shoulder width is 0.25 of the height. 0.12 fits the whole body in view. */
const SCALE = 0.12 / 0.25;

/**
 * The generated body is taller than the image at its default size, which the
 * detector reports as too close. Shrink it about the torso centre. A uniform
 * scale keeps every joint angle.
 */
function shrink(frame: PoseFrame): PoseFrame {
  const scale = (l: Landmark): Landmark => ({
    ...l,
    x: CENTRE.x + (l.x - CENTRE.x) * SCALE,
    y: CENTRE.y + (l.y - CENTRE.y) * SCALE,
  });
  return { ...frame, image: frame.image.map(scale) };
}

/** Profile for the shrunk neutral standing body, passed in directly (Requirement 16.13). */
function neutralProfile(): CalibrationProfile {
  const f = shrink(buildBodyPose({ timestampMs: 0, kneeLeftDeg: STRAIGHT_DEG, kneeRightDeg: STRAIGHT_DEG }));
  const l = f.image[LM.LEFT_SHOULDER]!;
  const r = f.image[LM.RIGHT_SHOULDER]!;
  const hip = f.image[LM.LEFT_HIP]!;
  const aspect = f.imageSize.width / f.imageSize.height;
  return {
    torsoCentre: CENTRE,
    shoulderMidpoint: { x: (l.x + r.x) / 2, y: l.y },
    shoulderWidth: Math.abs(l.x - r.x) * aspect,
    hipHeight: hip.y,
    neutralAngles: { kneeLeft: STRAIGHT_DEG, kneeRight: STRAIGHT_DEG },
  };
}

/** Number of rep-completed events for a frame sequence. */
function repsFor(frames: readonly PoseFrame[]): number {
  const det = new MoveDetector();
  det.setActiveMove('gaja-vadivu');
  expect(det.setCalibrationProfile(neutralProfile())).toEqual({ ok: true });
  let reps = 0;
  for (const f of frames) {
    for (const e of det.processFrame(shrink(f))) if (e.type === 'rep-completed') reps++;
  }
  return reps;
}

describe('Property 10: Jitter smaller than hysteresis adds no events', () => {
  it('emits no more rep events with jitter than for the same sequence without it', () => {
    let cleanTotal = 0;
    fc.assert(
      fc.property(repPlan({ jitter: true }), (plan) => {
        const jittery = repsFor(buildRepSequence(plan).frames);
        const clean = repsFor(buildRepSequence({ ...plan, jitterDeg: 0 }).frames);
        cleanTotal += clean;
        return jittery <= clean;
      }),
      { numRuns: 100 },
    );
    // Guard against a vacuous pass: the clean sequences must count some reps.
    expect(cleanTotal).toBeGreaterThan(0);
  });
});
