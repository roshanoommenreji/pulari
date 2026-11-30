import type { MoveId, Side } from '../detector';

export type RoutinePhase = 'kalari' | 'yoga';

export interface RepTargets {
  readonly kind: 'reps';
  /** Total reps for the move. */
  readonly totalReps: number;
  /** Reps required on each side; undefined for a move without sides. */
  readonly perSideReps: number | undefined;
}

export interface HoldTargets {
  readonly kind: 'hold';
  /** Whole milliseconds, at least 1000. Passed to every `startHold`. */
  readonly targetMs: number;
  /** Number of holds: 1, or 2 for the sided holds (one per side). */
  readonly holds: number;
}

export type MoveTargets = RepTargets | HoldTargets;

export interface RoutineItem {
  readonly moveId: MoveId;
  readonly phase: RoutinePhase;
  readonly kind: 'reps' | 'hold';
  /** Sides in the order they are asked for; empty for a move without sides. */
  readonly sides: ReadonlyArray<Side>;
  /** What "side" means for this move, in detector terms. */
  readonly sideMeaning: string | undefined;
  /** Share of the sun this move credits. */
  readonly weight: number;
  /** True for the two balance holds that offer the chair or wall toggle. */
  readonly balance: boolean;
  readonly normal: MoveTargets;
  readonly gentler: MoveTargets;
}

const SIDES: ReadonlyArray<Side> = Object.freeze(['left', 'right'] as const);
const NO_SIDES: ReadonlyArray<Side> = Object.freeze([] as Side[]);

const reps = (totalReps: number, perSideReps?: number): RepTargets =>
  Object.freeze({ kind: 'reps', totalReps, perSideReps });

const hold = (targetMs: number, holds: number): HoldTargets =>
  Object.freeze({ kind: 'hold', targetMs, holds });

const item = (i: RoutineItem): RoutineItem => Object.freeze(i);

/** The nine Moves, in the fixed order of the routine. */
export const ROUTINE: ReadonlyArray<RoutineItem> = Object.freeze([
  item({
    moveId: 'gaja-vadivu',
    phase: 'kalari',
    kind: 'reps',
    sides: NO_SIDES,
    sideMeaning: undefined,
    weight: 2,
    balance: false,
    normal: reps(5),
    gentler: reps(3),
  }),
  item({
    moveId: 'ashva-vadivu',
    phase: 'kalari',
    kind: 'reps',
    sides: SIDES,
    sideMeaning: 'the bent front knee',
    weight: 2,
    balance: false,
    normal: reps(4, 2),
    gentler: reps(2, 1),
  }),
  item({
    moveId: 'kalari-leg-swing',
    phase: 'kalari',
    kind: 'reps',
    sides: SIDES,
    sideMeaning: 'the swinging leg',
    weight: 2,
    balance: false,
    normal: reps(4, 2),
    gentler: reps(2, 1),
  }),
  item({
    moveId: 'side-dodge',
    phase: 'kalari',
    kind: 'reps',
    sides: SIDES,
    sideMeaning: 'the direction of the shift (toward the left shoulder is left)',
    weight: 2,
    balance: false,
    normal: reps(4, 2),
    gentler: reps(2, 1),
  }),
  item({
    moveId: 'pranamasana',
    phase: 'yoga',
    kind: 'hold',
    sides: NO_SIDES,
    sideMeaning: undefined,
    weight: 2,
    balance: false,
    normal: hold(10000, 1),
    gentler: hold(5000, 1),
  }),
  item({
    moveId: 'hasta-uttanasana',
    phase: 'yoga',
    kind: 'hold',
    sides: NO_SIDES,
    sideMeaning: undefined,
    weight: 2,
    balance: false,
    normal: hold(10000, 1),
    gentler: hold(5000, 1),
  }),
  item({
    moveId: 'standing-forward-bend',
    phase: 'yoga',
    kind: 'hold',
    sides: NO_SIDES,
    sideMeaning: undefined,
    weight: 2,
    balance: false,
    normal: hold(10000, 1),
    gentler: hold(5000, 1),
  }),
  item({
    moveId: 'virabhadrasana-ii',
    phase: 'yoga',
    kind: 'hold',
    sides: SIDES,
    sideMeaning: 'the bent front knee',
    weight: 4,
    balance: true,
    normal: hold(10000, 2),
    gentler: hold(5000, 2),
  }),
  item({
    moveId: 'vrikshasana',
    phase: 'yoga',
    kind: 'hold',
    sides: SIDES,
    sideMeaning: 'the standing leg',
    weight: 4,
    balance: true,
    normal: hold(10000, 2),
    gentler: hold(5000, 2),
  }),
]);

/** Weight of the Breath item. */
export const BREATH_WEIGHT = 4;

/** Sum of every Weight in the table plus the Breath item. Derived, never typed in. */
export const TOTAL_WEIGHT: number =
  ROUTINE.reduce((sum, r) => sum + r.weight, 0) + BREATH_WEIGHT;

/** The routine item for a move id. Throws for an id that is not in the routine. */
export function routineItemFor(move: MoveId): RoutineItem {
  const found = ROUTINE.find((r) => r.moveId === move);
  if (found === undefined) {
    throw new Error(`Move is not in the routine: ${move}`);
  }
  return found;
}

/** Targets for a move, normal or gentler. */
export function targetsFor(move: MoveId, gentler: boolean): MoveTargets {
  const r = routineItemFor(move);
  return gentler ? r.gentler : r.normal;
}
