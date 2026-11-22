// Feature: move-detector, Property 10: Jitter smaller than hysteresis adds no events
// **Validates: Requirements 4.3, 23.5**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MoveDetector } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import type { CalibrationProfile, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { buildRepSequence, repPlan } from '../generators/repSequence';

const STRAIGHT_DEG = 180;
const CENTRE = { x: 0.5, y: 0.45 };

/** Profile for the neutral standing body the sequences are built from, passed in directly (Requirement 16.13). */
function neutralProfile(): CalibrationProfile {
  const f = buildBodyPose({ timestampMs: 0, kneeLeftDeg: STRAIGHT_DEG, kneeRightDeg: STRAIGHT_DEG });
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
    for (const e of det.processFrame(f)) if (e.type === 'rep-completed') reps++;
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
