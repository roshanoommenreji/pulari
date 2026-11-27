import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../../src/detector/config';
import { bodyPose } from '../generators/bodyPose';
import { buildRepSequence, repPlan } from '../generators/repSequence';

describe('generators', () => {
  it('buildRepSequence never throws for a plan the arbitrary produces', () => {
    const configs = [
      undefined,
      // A 45 degree margin also needs room in the other angle pairs.
      resolveConfig({
        hysteresis: { marginDeg: 45 },
        squat: { bentDeg: 100, straightDeg: 150 },
        lunge: { bentDeg: 100, straightDeg: 150 },
        swing: { restDeg: 10, forwardDeg: 60 },
        virabhadra: {
          frontKneeMax: { entry: 100, keep: 110 },
          supported: { frontKneeMax: { entry: 100, keep: 110 } },
        },
      }),
      resolveConfig({ hysteresis: { marginDeg: 0 }, squat: { bentDeg: 90, straightDeg: 175 } }),
      resolveConfig({ squat: { bentDeg: 60, straightDeg: 105 }, rep: { minDurationMs: 100 } }),
    ];
    for (const config of configs) {
      const opts = config === undefined ? {} : { config };
      fc.assert(
        fc.property(repPlan(opts), repPlan({ ...opts, tooFast: true }), (plan, fast) => {
          expect(() => buildRepSequence(plan, opts)).not.toThrow();
          expect(() => buildRepSequence(fast, opts)).not.toThrow();
        }),
        { numRuns: 25 },
      );
    }
  });

  it('keeps every landmark of the default body inside the image', () => {
    fc.assert(
      fc.property(bodyPose(), (frame) => {
        for (const l of frame.image) {
          expect(l.x).toBeGreaterThanOrEqual(0);
          expect(l.x).toBeLessThanOrEqual(1);
          expect(l.y).toBeGreaterThanOrEqual(0);
          expect(l.y).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});
