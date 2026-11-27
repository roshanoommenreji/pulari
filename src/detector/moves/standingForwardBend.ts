/**
 * Standing forward bend pose shape (Requirement 12).
 *
 * Valid when both hip flexions are above `forwardBend.minFlexionDeg` and both
 * wrists are below their hips in the image. Hands at shin height are enough
 * (12.2). There is no depth beyond the flexion minimum (12.3) and no knee test,
 * so bent knees are always accepted (12.4). Any measure that is unavailable
 * (landmark below the visibility threshold) makes the frame invalid. Inputs are
 * expected to be smoothed already.
 */
import type { HoldEvaluator } from './holdMoves';

function above(value: number | undefined, limit: number): boolean {
  return value !== undefined && value > limit;
}

export const evaluateStandingForwardBend: HoldEvaluator = (m, config, tolerance) => {
  const minFlexion = config.forwardBend.minFlexionDeg[tolerance];

  const hips = above(m.hipFlexionLeft, minFlexion) && above(m.hipFlexionRight, minFlexion);
  const wrists = above(m.wristBelowHip.left, 0) && above(m.wristBelowHip.right, 0);

  return { valid: hips && wrists };
};
