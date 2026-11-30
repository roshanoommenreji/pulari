// Feature: game-session, Property 1: Every path reaches dawn
// **Validates: Requirements 1.1, 1.2, 1.6, 26.14**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { driveSession, MAX_STEPS, sessionPlanArb } from '../generators/session';

describe('Property 1: every path reaches dawn', () => {
  it('reaches dawn for any mix of complete, skip, auto-skip, Gentler, Support_Aid and ticks (keyboard and camera mode)', () => {
    fc.assert(
      fc.property(sessionPlanArb, (plan) => {
        const result = driveSession(plan);
        // Never stuck: every driver input changed the state.
        expect(result.stuckAt).toBeUndefined();
        // Bounded: dawn is reached before the step bound.
        expect(result.steps).toBeLessThan(MAX_STEPS);
        expect(result.reachedDawn).toBe(true);
        expect(result.states[result.states.length - 1]?.phase).toBe('dawn');
      }),
      { numRuns: 200 },
    );
  });

  it('covers both modes (sanity check of the generator)', () => {
    const modes = new Set<string>();
    fc.assert(
      fc.property(sessionPlanArb, (plan) => {
        modes.add(plan.mode);
      }),
      { numRuns: 100 },
    );
    expect([...modes].sort()).toEqual(['camera', 'keyboard']);
  });
});
