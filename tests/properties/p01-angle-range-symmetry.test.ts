// Feature: move-detector, Property 1: Angle range, symmetry and invariances
// **Validates: Requirements 2.1, 2.2, 2.3, 2.5**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { add, angleAt, length, sub, vec3, type Vec3 } from '../../src/detector/geometry';

/** Matches the default geometry.minArmLength (config.ts). */
const MIN_ARM = 1e-6;
/** Smallest arm length generated. Keeps floating-point error far below the tolerance. */
const GENERATED_MIN_ARM = 0.1;
/** Tolerance in degrees for translation invariance. */
const TOLERANCE_DEG = 1e-6;

const coordinate = fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true });
const point = fc.record({ x: coordinate, y: coordinate, z: coordinate }).map((p): Vec3 => vec3(p.x, p.y, p.z));

/** Three points whose two arms from the middle point are both longer than GENERATED_MIN_ARM. */
const triple = fc
  .tuple(point, point, point)
  .filter(([a, b, c]) => length(sub(a, b)) > GENERATED_MIN_ARM && length(sub(c, b)) > GENERATED_MIN_ARM);

const translation = point;

describe('Property 1: Angle range, symmetry and invariances', () => {
  it('angle is within [0, 180]', () => {
    fc.assert(
      fc.property(triple, ([a, b, c]) => {
        const angle = angleAt(a, b, c, MIN_ARM);
        expect(angle).toBeDefined();
        expect(angle).toBeGreaterThanOrEqual(0);
        expect(angle).toBeLessThanOrEqual(180);
      }),
    );
  });

  it('angleAt(a, b, c) equals angleAt(c, b, a)', () => {
    fc.assert(
      fc.property(triple, ([a, b, c]) => {
        const forward = angleAt(a, b, c, MIN_ARM);
        const backward = angleAt(c, b, a, MIN_ARM);
        expect(forward).toBeDefined();
        expect(backward).toBeDefined();
        expect(Math.abs((forward as number) - (backward as number))).toBeLessThanOrEqual(TOLERANCE_DEG);
      }),
    );
  });

  it('angle is unchanged when all three points are translated by the same vector', () => {
    fc.assert(
      fc.property(triple, translation, ([a, b, c], t) => {
        const original = angleAt(a, b, c, MIN_ARM);
        const moved = angleAt(add(a, t), add(b, t), add(c, t), MIN_ARM);
        expect(original).toBeDefined();
        expect(moved).toBeDefined();
        expect(Math.abs((original as number) - (moved as number))).toBeLessThanOrEqual(TOLERANCE_DEG);
      }),
    );
  });

  it('known angles: right angle, straight line and zero', () => {
    expect(angleAt(vec3(1, 0), vec3(0, 0), vec3(0, 1), MIN_ARM)).toBeCloseTo(90, 9);
    expect(angleAt(vec3(1, 0), vec3(0, 0), vec3(-1, 0), MIN_ARM)).toBeCloseTo(180, 9);
    expect(angleAt(vec3(1, 0), vec3(0, 0), vec3(2, 0), MIN_ARM)).toBeCloseTo(0, 9);
  });
});
