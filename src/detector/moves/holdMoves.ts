/**
 * Pose evaluators for hold moves and the registry the HoldTracker reads.
 *
 * An evaluator takes already-smoothed `Measurements` and says whether the pose
 * shape is valid. The caller picks the tolerance set: `entry` while the tracker
 * is Seeking and `keep` while it is Holding (Requirement 9.9). Later phases add
 * their poses by registering an evaluator here.
 */
import type { ThresholdConfig } from '../config';
import type { Measurements } from '../measure';
import type { HoldMoveId, Side } from '../types';
import { evaluateHastaUttanasana } from './hastaUttanasana';
import { evaluatePranamasana } from './pranamasana';
import { evaluateStandingForwardBend } from './standingForwardBend';
import { evaluateVirabhadrasanaII } from './virabhadrasanaII';
import { evaluateVrikshasana } from './vrikshasana';

/** Which side of each `{entry, keep}` pair an evaluator reads. */
export type ToleranceSet = 'entry' | 'keep';

export interface HoldEvaluation {
  readonly valid: boolean;
  /** Anatomical side for sided poses. Absent for poses without a side. */
  readonly side?: Side;
}

/**
 * `supported` is true when the game declared a Support_Aid, so the evaluator
 * should use its supported tolerances where the pose defines them.
 */
export type HoldEvaluator = (
  measurements: Measurements,
  config: ThresholdConfig,
  tolerance: ToleranceSet,
  supported: boolean,
  /** Side already locked by the tracker. Sided evaluators check only this side. */
  lockedSide?: Side,
) => HoldEvaluation;

export type HoldEvaluatorRegistry = Readonly<Partial<Record<HoldMoveId, HoldEvaluator>>>;

export const HOLD_EVALUATORS: HoldEvaluatorRegistry = {
  pranamasana: evaluatePranamasana,
  'hasta-uttanasana': evaluateHastaUttanasana,
  'standing-forward-bend': evaluateStandingForwardBend,
  'virabhadrasana-ii': evaluateVirabhadrasanaII,
  vrikshasana: evaluateVrikshasana,
};

/** Hold moves that currently have an evaluator. */
export function supportedHoldMoves(registry: HoldEvaluatorRegistry = HOLD_EVALUATORS): readonly HoldMoveId[] {
  return Object.keys(registry) as HoldMoveId[];
}
