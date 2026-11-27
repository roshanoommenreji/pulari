/**
 * Virabhadrasana II pose shape (Requirement 13).
 *
 * A sided pose. One knee is bent within the front-knee range (a partial bend is
 * enough, so no deep lunge is asked for), the other knee is straight, both
 * wrists are near their own shoulder height and both shoulder angles are in the
 * abducted range. The bent knee names the front side. When the tracker has
 * locked a side, only that side is evaluated. A Support_Aid (chair or wall)
 * selects the supported tolerances, which are never narrower; the pose shape
 * itself does not change. Any measure that is unavailable makes the frame
 * invalid. Inputs are expected to be smoothed already.
 */
import type { ThresholdConfig, VirabhadraTolerances } from '../config';
import type { Measurements } from '../measure';
import type { Side } from '../types';
import type { HoldEvaluation, ToleranceSet } from './holdMoves';

const SIDES: readonly Side[] = ['left', 'right'];

function within(value: number | undefined, low: number, high: number): boolean {
  return value !== undefined && value >= low && value <= high;
}

function kneeOf(m: Measurements, side: Side): number | undefined {
  return side === 'left' ? m.kneeLeft : m.kneeRight;
}

function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

function armsValid(m: Measurements, t: VirabhadraTolerances, tolerance: ToleranceSet): boolean {
  const tol = t.armHorizontalTolSwu[tolerance];
  const horizontal = (h: number | undefined): boolean => h !== undefined && Math.abs(h) <= tol;
  const abductLow = t.abductMin[tolerance];
  const abductHigh = t.abductMax[tolerance];
  return (
    horizontal(m.wristHeight.left) &&
    horizontal(m.wristHeight.right) &&
    within(m.shoulderLeft, abductLow, abductHigh) &&
    within(m.shoulderRight, abductLow, abductHigh)
  );
}

function frontSideValid(m: Measurements, t: VirabhadraTolerances, tolerance: ToleranceSet, front: Side): boolean {
  const back = kneeOf(m, otherSide(front));
  return (
    within(kneeOf(m, front), t.frontKneeMin[tolerance], t.frontKneeMax[tolerance]) &&
    back !== undefined &&
    back > t.backLegStraightDeg
  );
}

export function evaluateVirabhadrasanaII(
  m: Measurements,
  config: ThresholdConfig,
  tolerance: ToleranceSet,
  supported: boolean,
  lockedSide?: Side,
): HoldEvaluation {
  const t = supported ? config.virabhadra.supported : config.virabhadra;
  if (!armsValid(m, t, tolerance)) return { valid: false };
  const front = (lockedSide === undefined ? SIDES : [lockedSide]).find((s) => frontSideValid(m, t, tolerance, s));
  return front === undefined ? { valid: false } : { valid: true, side: front };
}
