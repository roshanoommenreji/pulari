/**
 * Hasta Uttanasana pose shape (Requirement 11).
 *
 * Valid when both shoulder angles are above the overhead threshold, both elbows
 * are straight and both wrists are above their shoulders in the image. There
 * is no backbend measure (11.3). Any measure that is unavailable (landmark
 * below the visibility threshold) makes the frame invalid. Inputs are expected
 * to be smoothed already.
 */
import type { HoldEvaluator } from './holdMoves';

function above(value: number | undefined, limit: number): boolean {
  return value !== undefined && value > limit;
}

export const evaluateHastaUttanasana: HoldEvaluator = (m, config, tolerance) => {
  const overhead = config.hastaUttanasana.overheadDeg[tolerance];
  const straight = config.arm.straightDeg;

  const shoulders = above(m.shoulderLeft, overhead) && above(m.shoulderRight, overhead);
  const elbows = above(m.elbowLeft, straight) && above(m.elbowRight, straight);
  const wrists = above(m.wristHeight.left, 0) && above(m.wristHeight.right, 0);

  return { valid: shoulders && elbows && wrists };
};
