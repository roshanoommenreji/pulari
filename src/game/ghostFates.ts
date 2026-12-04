/**
 * Ghost fates (haunted-story Requirement 4). Pure: a function of the recorded move outcomes.
 * A ghost is banished when at least 2 of its 3 moves were completed, otherwise it escapes.
 */
import type { MoveId } from '../detector';
import type { GhostId } from '../session/renderState';
import type { MoveOutcomeMemory } from './moveOutcomes';

export type GhostFate = 'banished' | 'escaped';

/** The three moves of each ghost, in routine order. */
export const GHOST_GROUPS: Readonly<Record<GhostId, readonly MoveId[]>> = Object.freeze({
  yakshi: Object.freeze(['gaja-vadivu', 'ashva-vadivu', 'kalari-leg-swing'] as const),
  odiyan: Object.freeze(['side-dodge', 'pranamasana', 'hasta-uttanasana'] as const),
  chathan: Object.freeze(['standing-forward-bend', 'virabhadrasana-ii', 'vrikshasana'] as const),
});

/** Completed moves needed to banish a ghost. */
export const BANISH_THRESHOLD = 2;

export const GHOST_ORDER: readonly GhostId[] = Object.freeze(['yakshi', 'odiyan', 'chathan'] as const);

/** A move with no entry (the session never reached it) counts as not completed. */
export function ghostFates(memory: MoveOutcomeMemory): Readonly<Record<GhostId, GhostFate>> {
  const fate = (id: GhostId): GhostFate =>
    GHOST_GROUPS[id].filter((m) => memory.outcomes[m] === 'completed').length >= BANISH_THRESHOLD
      ? 'banished'
      : 'escaped';
  return { yakshi: fate('yakshi'), odiyan: fate('odiyan'), chathan: fate('chathan') };
}
