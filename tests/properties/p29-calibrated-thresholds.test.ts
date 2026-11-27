// Feature: move-detector, Property 29: Calibrated thresholds are never deeper than defaults
// **Validates: Requirements 16.4, 16.5, 16.10, 16.11, 23.10**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyCalibration } from '../../src/detector/calibration';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { profile } from '../generators/profile';

const D = DEFAULT_THRESHOLDS;
const { minAngleDeg, maxAngleDeg } = D.calibration;

/** Groups that hold a bound key. Everything outside them must stay equal to the defaults. */
const BOUND = {
  squat: undefined,
  arm: undefined,
  lunge: undefined,
  swing: undefined,
  virabhadra: undefined,
};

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

  it('Phase 4 straight thresholds never rise and keep their hysteresis pair', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        const margin = D.hysteresis.marginDeg;
        expect(out.lunge.straightDeg).toBeLessThanOrEqual(D.lunge.straightDeg);
        expect(out.swing.straightLegDeg).toBeLessThanOrEqual(D.swing.straightLegDeg);
        expect(out.virabhadra.backLegStraightDeg).toBeLessThanOrEqual(D.virabhadra.backLegStraightDeg);
        expect(out.virabhadra.supported.backLegStraightDeg).toBeLessThanOrEqual(
          D.virabhadra.supported.backLegStraightDeg,
        );
        expect(out.lunge.straightDeg - out.lunge.bentDeg).toBeGreaterThanOrEqual(margin);
        expect(out.virabhadra.backLegStraightDeg - out.virabhadra.frontKneeMax.keep).toBeGreaterThanOrEqual(margin);
        expect(out.virabhadra.supported.backLegStraightDeg - out.virabhadra.supported.frontKneeMax.keep)
          .toBeGreaterThanOrEqual(margin);
        expect(out.lunge.bentDeg).toBe(D.lunge.bentDeg);
        expect(out.virabhadra.frontKneeMax).toEqual(D.virabhadra.frontKneeMax);
      }),
    );
  });

  it('the resting swing threshold never drops below its default and keeps its margin to forwardDeg', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        expect(out.swing.restDeg).toBeGreaterThanOrEqual(D.swing.restDeg);
        expect(out.swing.restDeg).toBeLessThanOrEqual(Math.max(D.swing.restDeg, maxAngleDeg));
        expect(out.swing.forwardDeg - out.swing.restDeg).toBeGreaterThanOrEqual(D.hysteresis.marginDeg);
        expect(out.swing.forwardDeg).toBe(D.swing.forwardDeg);
      }),
    );
  });

  it('every other threshold, including distances, is unchanged and the input is not mutated', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, D);
        expect({ ...out, ...BOUND }).toEqual({ ...D, ...BOUND });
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
