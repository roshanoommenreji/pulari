import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import { ROUTINE } from '../session/routine';
import { BANISH_THRESHOLD, GHOST_GROUPS, GHOST_ORDER, ghostFates } from './ghostFates';
import type { MoveOutcome, MoveOutcomeMemory } from './moveOutcomes';
import { EMPTY_MOVE_OUTCOMES } from './moveOutcomes';

const MOVE_IDS: readonly MoveId[] = ROUTINE.map((r) => r.moveId);

function memoryOf(entries: ReadonlyArray<MoveOutcome | undefined>): MoveOutcomeMemory {
  const outcomes: Partial<Record<MoveId, MoveOutcome>> = {};
  MOVE_IDS.forEach((id, i) => {
    const o = entries[i];
    if (o !== undefined) outcomes[id] = o;
  });
  return { outcomes };
}

describe('GHOST_GROUPS', () => {
  it('assigns the nine moves to Yakshi, Odiyan and Chathan in routine order, each move once', () => {
    expect(GHOST_GROUPS.yakshi).toEqual(['gaja-vadivu', 'ashva-vadivu', 'kalari-leg-swing']);
    expect(GHOST_GROUPS.odiyan).toEqual(['side-dodge', 'pranamasana', 'hasta-uttanasana']);
    expect(GHOST_GROUPS.chathan).toEqual(['standing-forward-bend', 'virabhadrasana-ii', 'vrikshasana']);
    expect(GHOST_ORDER.flatMap((g) => GHOST_GROUPS[g])).toEqual(MOVE_IDS);
  });
});

describe('ghostFates', () => {
  it('escapes every ghost when nothing was recorded', () => {
    expect(ghostFates(EMPTY_MOVE_OUTCOMES)).toEqual({ yakshi: 'escaped', odiyan: 'escaped', chathan: 'escaped' });
  });

  it('banishes at exactly 2 completed moves of 3 and not at 1', () => {
    const two = memoryOf(['completed', 'skipped', 'completed']);
    const one = memoryOf(['completed', 'skipped', 'skipped']);
    expect(ghostFates(two).yakshi).toBe('banished');
    expect(ghostFates(one).yakshi).toBe('escaped');
    expect(BANISH_THRESHOLD).toBe(2);
  });

  // Feature: haunted-story, Property 8: ghostFates is banished if and only if at least 2 of 3 moves are completed
  it('Property 8: banished iff its group holds at least 2 completed moves', () => {
    // **Validates: Requirements 4.1, 4.4, 4.5**
    const outcome = fc.constantFrom<MoveOutcome | undefined>('completed', 'skipped', undefined);
    fc.assert(
      fc.property(fc.array(outcome, { minLength: 9, maxLength: 9 }), (entries) => {
        const memory = memoryOf(entries);
        const fates = ghostFates(memory);
        for (const g of GHOST_ORDER) {
          const completed = GHOST_GROUPS[g].filter((m) => memory.outcomes[m] === 'completed').length;
          expect(fates[g] === 'banished').toBe(completed >= 2);
        }
      }),
      { numRuns: 200 },
    );
  });
});
