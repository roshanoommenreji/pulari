// Feature: haunted-ui-and-audio, Property 1: No cue from an unchanged state
// **Validates: Requirements 7.2**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cues } from '../../src/game/cues';
import { toRenderState } from '../../src/session/renderState';
import type { MoveRender, RenderState } from '../../src/session/renderState';
import { driveSession, sessionPlanArb } from '../generators/session';

const unit = fc.double({ min: 0, max: 1, noNaN: true });

/** Real session states: every state the machine publishes on a generated path. */
const realStateArb: fc.Arbitrary<RenderState> = fc
  .tuple(sessionPlanArb, fc.nat(), fc.integer({ min: 0, max: 600_000 }))
  .map(([plan, pick, nowMs]) => {
    const { states } = driveSession(plan);
    const s = states[pick % states.length];
    if (s === undefined) throw new Error('driveSession returned no states');
    return toRenderState(s, nowMs);
  });

/** A real state with fields varied inside their valid ranges. */
const variedStateArb: fc.Arbitrary<RenderState> = fc
  .tuple(
    realStateArb,
    unit,
    fc.tuple(unit, unit, unit),
    unit,
    fc.integer({ min: 0, max: 60_000 }),
    fc.integer({ min: 0, max: 12 }),
  )
  .map(([base, sun, [p0, p1, p2], frac, heldMs, done]) => {
    const presence = [p0, p1, p2];
    const story = {
      ...base.story,
      sunHeight: sun,
      ghosts: base.story.ghosts.map((g, i) => ({ id: g.id, presence: presence[i] ?? 1 })),
    };
    const move: MoveRender | undefined =
      base.move === undefined
        ? undefined
        : {
            ...base.move,
            progressFraction: frac,
            reps: base.move.reps === undefined ? undefined : { ...base.move.reps, done },
            hold:
              base.move.hold === undefined ? undefined : { heldMs, targetMs: base.move.hold.targetMs },
          };
    const breath =
      base.breath === undefined ? undefined : { remainingS: base.breath.remainingS, progressFraction: frac };
    return { ...base, story, move, breath };
  });

const anyStateArb = fc.oneof(realStateArb, variedStateArb);

describe('Property 1: no cue from an unchanged state', () => {
  it('cues(s, s) is empty for any RenderState s', () => {
    fc.assert(
      fc.property(anyStateArb, (s) => {
        expect(cues(s, s)).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });

  it('cues(s, s) is empty for an equal copy of s (no identity shortcut)', () => {
    fc.assert(
      fc.property(anyStateArb, (s) => {
        const copy = JSON.parse(JSON.stringify(s)) as RenderState;
        expect(cues(s, copy)).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });

  it('cues is pure: the same inputs give equal outputs and the inputs are not changed', () => {
    fc.assert(
      fc.property(anyStateArb, anyStateArb, (a, b) => {
        const before = JSON.stringify([a, b]);
        const first = cues(a, b);
        const second = cues(a, b);
        expect(second).toEqual(first);
        expect(JSON.stringify([a, b])).toBe(before);
      }),
      { numRuns: 200 },
    );
  });
});
