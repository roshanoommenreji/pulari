/**
 * Pranamasana pose shape (Requirement 10).
 *
 * Valid when the wrists are together, both wrists sit in the chest-height band
 * and both elbow angles are in range. Any measure that is unavailable (landmark
 * below the visibility threshold) makes the frame invalid (Requirement 9.10).
 * Inputs are expected to be smoothed already.
 */
import type { HoldEvaluator } from './holdMoves';

function inRange(value: number | undefined, lo: number, hi: number): boolean {
  return value !== undefined && value >= lo && value <= hi;
}

export const evaluatePranamasana: HoldEvaluator = (m, config, tolerance) => {
  const t = config.pranamasana;
  const palms = t.palmsTogether[tolerance];
  const bandLo = t.chestBandLo[tolerance];
  const bandHi = t.chestBandHi[tolerance];
  const elbowMin = t.elbowMin[tolerance];
  const elbowMax = t.elbowMax[tolerance];

  const together = m.wristDistance !== undefined && m.wristDistance <= palms;
  const inBand = inRange(m.chestBand.left, bandLo, bandHi) && inRange(m.chestBand.right, bandLo, bandHi);
  const elbows = inRange(m.elbowLeft, elbowMin, elbowMax) && inRange(m.elbowRight, elbowMin, elbowMax);

  return { valid: together && inBand && elbows };
};
