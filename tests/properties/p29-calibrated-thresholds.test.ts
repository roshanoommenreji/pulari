// Feature: move-detector, Property 29: Calibrated thresholds are never deeper than defaults
// **Validates: Requirements 16.4, 16.5, 16.10, 16.11, 23.10**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyCalibration } from '../../src/detector/calibration';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { profile } from '../generators/profile';

const D = DEFAULT_THRESHOLDS;
const { minAngleDeg, maxAngleDeg } = D.calibration;

function withinClampOrDefault(value: number, dflt: number): boolean {
  return value === dflt || (value >= minAngleDeg && value <= maxAngleDeg);
}

describe('Property 29: Calibrated thresholds are never deeper than defaults', () => {
  it('straight thresholds never rise, and stay in the clamp or at the default', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        expect(out.squat.straightDeg).toBeLessThanOrEqual(D.squat.straightDeg);
        expect(out.arm.straightDeg).toBeLessThanOrEqual(D.arm.straightDeg);
        expect(withinClampOrDefault(out.squat.straightDeg, D.squat.straightDeg)).toBe(true);
        expect(withinClampOrDefault(out.arm.straightDeg, D.arm.straightDeg)).toBe(true);
      }),
    );
  });

  it('a squat pair closer than the hysteresis margin reverts to defaults', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        const gap = out.squat.straightDeg - out.squat.bentDeg;
        expect(gap >= D.hysteresis.marginDeg || out.squat.straightDeg === D.squat.straightDeg).toBe(true);
        expect(out.squat.bentDeg).toBe(D.squat.bentDeg);
      }),
    );
  });

  it('every other threshold, including distances, is unchanged and the input is not mutated', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        expect({ ...out, squat: undefined, arm: undefined }).toEqual({ ...D, squat: undefined, arm: undefined });
        expect(out.squat.bentDeg).toBe(D.squat.bentDeg);
        expect(D.squat.straightDeg).toBe(160);
        expect(D.arm.straightDeg).toBe(150);
      }),
    );
  });

  it('a profile with no neutral angles leaves the defaults', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        expect(applyCalibration({ ...p, neutralAngles: {} }, D)).toEqual(D);
      }),
    );
  });
});
