// Feature: game-session, Property 2: Sun progress never decreases and ends at 1
// **Validates: Requirements 15.2, 15.5**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sunProgress } from '../../src/session/progress';
import { driveSession, sessionPlanArb } from '../generators/session';

describe('Property 2: sun progress never decreases and ends at 1', () => {
  it('samples sunProgress after every transition: non-decreasing, within [0, 1], exactly 1 at dawn', () => {
    fc.assert(
      fc.property(sessionPlanArb, (plan) => {
        const { states, reachedDawn } = driveSession(plan);
        expect(reachedDawn).toBe(true);
        let previous = 0;
        for (const state of states) {
          const sun = sunProgress(state);
          expect(sun).toBeGreaterThanOrEqual(0);
          expect(sun).toBeLessThanOrEqual(1);
          expect(sun).toBeGreaterThanOrEqual(previous);
          previous = sun;
        }
        const last = states[states.length - 1];
        expect(last?.phase).toBe('dawn');
        expect(last === undefined ? NaN : sunProgress(last)).toBe(1);
      }),
      { numRuns: 200 },
    );
  });

  it('a hold break, including a restart from a lower value, never lowers the sun', () => {
    let totalBreaks = 0;
    fc.assert(
      fc.property(sessionPlanArb, (plan) => {
        const forced = { ...plan, items: plan.items.map((i) => ({ ...i, resolution: 'complete' as const, holdBreaks: 2 })) };
        const { states } = driveSession(forced);
        let broke = 0;
        for (let i = 1; i < states.length; i += 1) {
          const a = states[i - 1];
          const b = states[i];
          if (a === undefined || b === undefined) continue;
          expect(sunProgress(b)).toBeGreaterThanOrEqual(sunProgress(a));
          const wasHeld = Object.values(a.activeMove?.heldMsBySide ?? {}).some((ms) => (ms ?? 0) > 0);
          const nowHeld = Object.values(b.activeMove?.heldMsBySide ?? {}).some((ms) => (ms ?? 0) > 0);
          if (wasHeld && !nowHeld && b.activeMove !== undefined && a.routineIndex === b.routineIndex) broke += 1;
        }
        totalBreaks += broke;
      }),
      { numRuns: 100 },
    );
    // Sanity check of the generator: breaks really happened.
    expect(totalBreaks).toBeGreaterThan(0);
  });
});
