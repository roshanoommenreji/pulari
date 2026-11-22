import fc from 'fast-check';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import type { CalibrationProfile, JointName } from '../../src/detector/types';

const JOINTS: readonly JointName[] = [
  'kneeLeft',
  'kneeRight',
  'hipFlexionLeft',
  'hipFlexionRight',
  'elbowLeft',
  'elbowRight',
  'shoulderLeft',
  'shoulderRight',
];

const MAX_ANGLE_DEG = 180;
const MAX_SHOULDER_WIDTH = 0.5;
/** Keeps a valid shoulder width clear of the minimum. */
const EPSILON = 1e-6;

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const point = fc.record({ x: unit, y: unit });
const angle = fc.double({ min: 0, max: MAX_ANGLE_DEG, noNaN: true });

const validWidth = fc.double({
  min: DEFAULT_THRESHOLDS.geometry.minShoulderWidth + EPSILON,
  max: MAX_SHOULDER_WIDTH,
  noNaN: true,
});

const neutralAngles = fc.dictionary(fc.constantFrom(...JOINTS), angle).map((d) => d as CalibrationProfile['neutralAngles']);

/** A profile that passes `validateProfile`. `hipHeight` is present or absent (seated). */
export function profile(): fc.Arbitrary<CalibrationProfile> {
  return fc
    .record({
      torsoCentre: point,
      shoulderMidpoint: point,
      shoulderWidth: validWidth,
      hipHeight: fc.option(unit, { nil: undefined }),
      neutralAngles,
    })
    .map(({ hipHeight, ...rest }): CalibrationProfile => (hipHeight === undefined ? rest : { ...rest, hipHeight }));
}

export interface InvalidProfile {
  /** Fails `validateProfile`. Typed as a profile so it can be passed straight in. */
  profile: CalibrationProfile;
  /** Dotted path of the field that is invalid, for example `shoulderWidth`, `torsoCentre.x` or `neutralAngles.kneeLeft`. */
  field: string;
}

const notFinite = fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);

const POINT_FIELDS = ['torsoCentre', 'shoulderMidpoint'] as const;

/**
 * A profile with exactly one invalid field, plus the name of that field.
 * Cases: a non-finite coordinate, a non-finite or too small shoulder width, a
 * non-finite hip height, a missing required field, and a neutral angle that
 * is non-finite or outside [0, 180].
 */
export function invalidProfile(): fc.Arbitrary<InvalidProfile> {
  const make = (base: CalibrationProfile, field: string, apply: (p: Record<string, unknown>) => void): InvalidProfile => {
    const copy = structuredClone(base) as unknown as Record<string, unknown>;
    apply(copy);
    return { profile: copy as unknown as CalibrationProfile, field };
  };

  const badCoordinate = fc
    .tuple(profile(), fc.constantFrom(...POINT_FIELDS), fc.constantFrom('x', 'y'), notFinite)
    .map(([base, key, axis, bad]) =>
      make(base, `${key}.${axis}`, (p) => {
        (p[key] as Record<string, number>)[axis] = bad;
      }),
    );

  const badWidth = fc
    .tuple(
      profile(),
      fc.oneof(
        notFinite,
        fc.double({ min: -1, max: DEFAULT_THRESHOLDS.geometry.minShoulderWidth - EPSILON, noNaN: true }),
      ),
    )
    .map(([base, bad]) =>
      make(base, 'shoulderWidth', (p) => {
        p['shoulderWidth'] = bad;
      }),
    );

  const badHipHeight = fc.tuple(profile(), notFinite).map(([base, bad]) =>
    make(base, 'hipHeight', (p) => {
      p['hipHeight'] = bad;
    }),
  );

  const missing = fc
    .tuple(profile(), fc.constantFrom('torsoCentre', 'shoulderMidpoint', 'shoulderWidth', 'neutralAngles'))
    .map(([base, key]) =>
      make(base, key, (p) => {
        delete p[key];
      }),
    );

  const badAngle = fc
    .tuple(
      profile(),
      fc.constantFrom(...JOINTS),
      fc.oneof(
        notFinite,
        fc.double({ min: -1e3, max: -EPSILON, noNaN: true }),
        fc.double({ min: MAX_ANGLE_DEG + EPSILON, max: 1e3, noNaN: true }),
      ),
    )
    .map(([base, joint, bad]) =>
      make(base, `neutralAngles.${joint}`, (p) => {
        (p['neutralAngles'] as Record<string, number>)[joint] = bad;
      }),
    );

  return fc.oneof(badCoordinate, badWidth, badHipHeight, missing, badAngle);
}
