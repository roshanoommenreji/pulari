/**
 * The Move_Tracker (haunted-story Requirement 4, decision S14).
 *
 * Pure. A move is `completed` or `skipped` by the cause of the dispatch that took the routine
 * away from it. No RenderState shows a finished move at its target, so the controller labels each
 * dispatch with `causeOf` and passes it beside the RenderState.
 *
 * Proof from `sessionMachine.ts`: the move index advances only through `finishMove`, which is
 * called from `skipMove` (input `skip`, or the offer's Auto_Skip on a `tick`), from `settleReps`
 * (input `repProgress`) and from `completeHoldSide` (inputs `holdProgress`, `holdDone`), and from
 * both through `settleAfterChange` (inputs `setGentler`, `setSupportAid`), which finishes a move
 * only when the player's own reps or held time already meet the target. A clock tick finishes a
 * move only as Auto_Skip, because holds are credited by `holdProgress` inputs and never by a tick.
 */
import type { MoveId } from '../detector';
import type { RenderState } from '../session/renderState';
import { ROUTINE } from '../session/routine';
import type { SessionInput } from '../session/types';

export type MoveOutcome = 'completed' | 'skipped';

export interface MoveCause {
  readonly kind: 'rep' | 'holdProgress' | 'targetChange' | 'skip' | 'tick' | 'other';
}

export interface MoveOutcomeMemory {
  readonly outcomes: Readonly<Partial<Record<MoveId, MoveOutcome>>>;
}

export const EMPTY_MOVE_OUTCOMES: MoveOutcomeMemory = Object.freeze({ outcomes: Object.freeze({}) });

/** What no move was left: the cause is not read. */
export const NO_CAUSE: MoveCause = Object.freeze({ kind: 'other' });

/** The cause a SessionInput stands for. */
export function causeOf(input: SessionInput): MoveCause {
  switch (input.kind) {
    case 'repProgress':
      return { kind: 'rep' };
    case 'holdProgress':
    case 'holdDone':
      return { kind: 'holdProgress' };
    case 'setGentler':
    case 'setSupportAid':
      return { kind: 'targetChange' };
    case 'skip':
      return { kind: 'skip' };
    case 'tick':
      return { kind: 'tick' };
    default:
      return { kind: 'other' };
  }
}

/** True when the dispatch finished the move through the player's own reps or held time. */
function isCompletion(cause: MoveCause): boolean {
  return cause.kind === 'rep' || cause.kind === 'holdProgress' || cause.kind === 'targetChange';
}

/**
 * Folds one published change into the memory. `cause` is the cause of the dispatch that left the
 * previous move; it is read only when a move was left. A new session (the title) empties the memory.
 */
export function moveOutcomes(
  prev: RenderState,
  next: RenderState,
  cause: MoveCause,
  memory: MoveOutcomeMemory,
): MoveOutcomeMemory {
  if (next.screen === 'title') {
    return prev.screen === 'title' && Object.keys(memory.outcomes).length === 0 ? memory : EMPTY_MOVE_OUTCOMES;
  }
  const was = prev.move;
  if (was === undefined) return memory;
  if (next.move !== undefined && next.move.moveId === was.moveId) return memory;

  const passed: MoveId[] = [];
  const first = was.position.index + 1;
  const last = next.move === undefined ? ROUTINE.length : next.move.position.index;
  for (let i = first; i < last; i += 1) {
    const item = ROUTINE[i];
    if (item !== undefined) passed.push(item.moveId);
  }

  const outcomes: Partial<Record<MoveId, MoveOutcome>> = { ...memory.outcomes };
  let changed = false;
  const record = (id: MoveId, outcome: MoveOutcome): void => {
    if (outcomes[id] !== undefined) return;
    outcomes[id] = outcome;
    changed = true;
  };
  record(was.moveId, isCompletion(cause) ? 'completed' : 'skipped');
  for (const id of passed) record(id, 'skipped');
  return changed ? { outcomes } : memory;
}
