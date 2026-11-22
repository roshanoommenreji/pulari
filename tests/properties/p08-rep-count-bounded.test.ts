// Feature: move-detector, Property 8: Rep count bounded by full cycles
// **Validates: Requirements 4.1, 4.2, 4.5, 4.7, 23.3**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { MoveDetector } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import type { CalibrationProfile, DetectorEvent, Landmark, PoseFrame } from '../../src/detector/types';
import { profile } from '../generators/profile';
import { repSequence, type RepSequence } from '../generators/repSequence';

const STRAIGHT_DEG = 180;
const CENTRE = { x: 0.5, y: 0.45 };
/** Generated shoulder width is 0.25 of the image height. 0.12 keeps the whole body in view. */
const SCALE = 0.12 / 0.25;
/**
 * Smoothing lags the raw angle, so a value just past a threshold may never
 * register. The "at least one rep" check only uses plans that clear both
 * squat thresholds by this much.
 */
const SETTLE_MARGIN_DEG = 5;

/**
 * Shrinks the generated body about the torso centre. At the generator's
 * default size it is taller than the image and the detector reports it as too
 * close. A uniform scale keeps every joint angle.
 */
function shrink(frame: PoseFrame): PoseFrame {
  const scale = (l: Landmark): Landmark => ({
    ...l,
    x: CENTRE.x + (l.x - CENTRE.x) * SCALE,
    y: CENTRE.y + (l.y - CENTRE.y) * SCALE,
  });
  return { ...frame, image: frame.image.map(scale) };
}

/**
 * Starts from a generated profile and replaces the geometry with the body in
 * the frames and the knee neutrals with straight legs. Calibration then keeps
 * the default squat thresholds the sequence was built against. The other
 * neutral angles stay as generated.
 */
function matchFrames(p: CalibrationProfile, frames: readonly PoseFrame[]): CalibrationProfile {
  const first = frames[0]!;
  const shoulderLeft = first.image[LM.LEFT_SHOULDER]!;
  const shoulderRight = first.image[LM.RIGHT_SHOULDER]!;
  const aspect = first.imageSize.width / first.imageSize.height;
  return {
    ...p,
    torsoCentre: CENTRE,
    shoulderMidpoint: { x: (shoulderLeft.x + shoulderRight.x) / 2, y: shoulderLeft.y },
    shoulderWidth: Math.abs(shoulderLeft.x - shoulderRight.x) * aspect,
    hipHeight: first.image[LM.LEFT_HIP]!.y,
    neutralAngles: { ...p.neutralAngles, kneeLeft: STRAIGHT_DEG, kneeRight: STRAIGHT_DEG },
  };
}

function repEvents(p: CalibrationProfile, seq: RepSequence): DetectorEvent[] {
  const frames = seq.frames.map(shrink);
  const det = new MoveDetector();
  det.setActiveMove('gaja-vadivu');
  expect(det.setCalibrationProfile(matchFrames(p, frames))).toEqual({ ok: true });
  return frames.flatMap((f) => det.processFrame(f)).filter((e) => e.type === 'rep-completed');
}

function clearsThresholds(seq: RepSequence): boolean {
  const { bentDeg, straightDeg } = DEFAULT_THRESHOLDS.squat;
  const { restDeg, jitterDeg, segments } = seq.plan;
  return (
    restDeg - jitterDeg >= straightDeg + SETTLE_MARGIN_DEG &&
    segments.every((s) => s.kind !== 'cycle' || s.depthDeg + jitterDeg <= bentDeg - SETTLE_MARGIN_DEG)
  );
}

describe('Property 8: Rep count bounded by full cycles', () => {
  it('never emits more rep-completed events than full cycles, and counts up by one', () => {
    let total = 0;
    fc.assert(
      fc.property(profile(), repSequence(), (p, seq) => {
        const reps = repEvents(p, seq);
        total += reps.length;
        expect(reps.length).toBeLessThanOrEqual(seq.expectedCycles);
        reps.forEach((e, i) => {
          expect(e.type === 'rep-completed' && e.count).toBe(i + 1);
        });
      }),
    );
    // Non-vacuous across the generated cases (23.3).
    expect(total).toBeGreaterThan(0);
  });

  it('emits at least one rep for clean cycles that clear both thresholds', () => {
    fc.assert(
      fc.property(profile(), repSequence({ gaps: false }), (p, seq) => {
        fc.pre(clearsThresholds(seq));
        const reps = repEvents(p, seq);
        expect(reps.length).toBeGreaterThanOrEqual(1);
        expect(reps.length).toBeLessThanOrEqual(seq.expectedCycles);
      }),
    );
  });

  it('never counts the first partial cycle of a sequence that starts in the move position', () => {
    fc.assert(
      fc.property(profile(), repSequence({ gaps: false, partials: false, jitter: false }), (p, seq) => {
        fc.pre(seq.plan.startInMove && clearsThresholds(seq));
        // Every planned cycle is full and clean, so the count equals the plan:
        // the leading bent stretch adds nothing.
        expect(repEvents(p, seq)).toHaveLength(seq.expectedCycles);
      }),
    );
  });
});
