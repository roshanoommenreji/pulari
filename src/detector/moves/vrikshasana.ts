/**
 * Vrikshasana pose shape (Requirement 14).
 *
 * A sided balance pose. Both assignments of lifted and standing leg are tried.
 * The lifted ankle must rest on the standing calf or inner-thigh segment, never
 * on the knee: an ankle whose height is inside the knee-exclusion band around
 * the standing knee is invalid. The lifted knee must be inside its angle range.
 * The kickstand alternative (heel against the standing ankle, toe on the floor,
 * lifted heel above the standing heel) needs no knee test. The side is the
 * standing leg. When the tracker has locked a side, only that standing leg is
 * evaluated. A Support_Aid selects the supported tolerances, which are never
 * narrower; the knee band is not widened or narrowed by it. Any measure that is
 * unavailable makes that assignment invalid. Inputs are expected to be smoothed.
 */
import type { ThresholdConfig, VrikshasanaTolerances } from '../config';
import type { FootPlacement, Measurements } from '../measure';
import type { Side } from '../types';
import type { HoldEvaluation, ToleranceSet } from './holdMoves';

const SIDES: readonly Side[] = ['left', 'right'];

function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

function kneeOf(m: Measurements, side: Side): number | undefined {
  return side === 'left' ? m.kneeLeft : m.kneeRight;
}

function nearestSegment(foot: FootPlacement): number | undefined {
  const { calfDistance, thighDistance } = foot;
  if (calfDistance === undefined) return thighDistance;
  if (thighDistance === undefined) return calfDistance;
  return Math.min(calfDistance, thighDistance);
}

function tolerancesOf(config: ThresholdConfig, supported: boolean): VrikshasanaTolerances {
  return supported ? config.vrikshasana.supported : config.vrikshasana;
}

/** Foot on the standing calf or inner thigh, clear of the knee, with the lifted knee in range. */
function restingOnLeg(
  m: Measurements,
  foot: FootPlacement,
  lifted: Side,
  config: ThresholdConfig,
  t: VrikshasanaTolerances,
  tolerance: ToleranceSet,
): boolean {
  const distance = nearestSegment(foot);
  const height = foot.ankleKneeHeight;
  const knee = kneeOf(m, lifted);
  return (
    distance !== undefined &&
    height !== undefined &&
    knee !== undefined &&
    distance <= t.footTolSwu[tolerance] &&
    height > config.vrikshasana.kneeBandSwu[tolerance] &&
    knee >= t.liftedKneeMin[tolerance] &&
    knee <= t.liftedKneeMax[tolerance]
  );
}

/** Heel against the standing ankle, toe near the standing toe height, lifted heel above the standing heel. */
function kickstand(foot: FootPlacement, t: VrikshasanaTolerances, tolerance: ToleranceSet): boolean {
  const k = t.kickstand;
  return (
    foot.heelToAnkle !== undefined &&
    foot.toeHeight !== undefined &&
    foot.heelLift !== undefined &&
    foot.heelToAnkle <= k.heelTolSwu[tolerance] &&
    foot.toeHeight <= k.toeTolSwu[tolerance] &&
    foot.heelLift >= k.liftSwu[tolerance]
  );
}

export function evaluateVrikshasana(
  m: Measurements,
  config: ThresholdConfig,
  tolerance: ToleranceSet,
  supported: boolean,
  lockedSide?: Side,
): HoldEvaluation {
  const t = tolerancesOf(config, supported);
  let best: { standing: Side; height: number } | undefined;
  for (const lifted of SIDES) {
    const standing = otherSide(lifted);
    if (lockedSide !== undefined && standing !== lockedSide) continue;
    const foot = m.footPlacement[lifted];
    if (!restingOnLeg(m, foot, lifted, config, t, tolerance) && !kickstand(foot, t, tolerance)) continue;
    const height = foot.ankleKneeHeight ?? 0;
    if (best === undefined || height > best.height) best = { standing, height };
  }
  return best === undefined ? { valid: false } : { valid: true, side: best.standing };
}

/**
 * True when a lifted ankle is against the standing leg at knee height, which is
 * the unsafe placement the `foot-near-knee` guidance warns about (14.3). It uses
 * the narrower of the two bands, so every frame that raises the guidance is
 * invalid under both tolerance sets. It never gates a hold by itself.
 */
export function isFootNearKnee(m: Measurements, config: ThresholdConfig, supported: boolean): boolean {
  const t = tolerancesOf(config, supported);
  const band = Math.min(config.vrikshasana.kneeBandSwu.entry, config.vrikshasana.kneeBandSwu.keep);
  const reach = Math.max(t.footTolSwu.entry, t.footTolSwu.keep);
  return SIDES.some((lifted) => {
    const foot = m.footPlacement[lifted];
    const distance = nearestSegment(foot);
    return (
      foot.ankleKneeHeight !== undefined &&
      distance !== undefined &&
      foot.ankleKneeHeight <= band &&
      distance <= reach
    );
  });
}
