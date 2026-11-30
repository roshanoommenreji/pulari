// Feature: game-session, Property 3: Sided moves are prompted left first
// **Validates: Requirements 7.4, 7.9, 7.10**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { INPUT_GUARD_MS } from '../../src/session/constants';
import { ROUTINE, targetsFor } from '../../src/session/routine';
import { createInitialState, dispatch } from '../../src/session/sessionMachine';
import type { SessionInput, SessionState } from '../../src/session/types';

/**
 * Drives the pure machine (keyboard mode) to one of the five sided items by
 * skipping the earlier ones, then applies a random input sequence to it.
 *
 * Reps moves: the PROMPTED side (`ActiveMoveState.side`) starts left and turns
 * right only once the left side reached its cap. A rep on the open right side
 * before that is still accepted, so the first accepted side may be either.
 * Holds: the right hold is never started or accepted before the left hold
 * completed (or the Move was skipped, which ends the Move).
 */

const SIDED = ROUTINE.filter((r) => r.sides.length > 0);

type Op =
  | { readonly kind: 'input'; readonly input: SessionInput; readonly gapMs: number }
  | { readonly kind: 'tick'; readonly byMs: number };

const sideArb = fc.constantFrom<'left' | 'right' | undefined>('left', 'right', undefined);

const inputArb: fc.Arbitrary<SessionInput> = fc.oneof(
  { weight: 6, arbitrary: sideArb.map<SessionInput>((side) => ({ kind: 'repProgress', side, totalCount: 0 })) },
  // Over-cap and out-of-order counts.
  {
    weight: 2,
    arbitrary: fc
      .tuple(sideArb, fc.integer({ min: 0, max: 7 }))
      .map<SessionInput>(([side, sideCount]) => ({ kind: 'repProgress', side, sideCount, totalCount: 0 })),
  },
  {
    weight: 4,
    arbitrary: fc
      .tuple(sideArb, fc.integer({ min: 0, max: 12000 }))
      .map<SessionInput>(([side, holdMs]) => ({ kind: 'holdProgress', side, holdMs, targetMs: 10000 })),
  },
  { weight: 3, arbitrary: sideArb.map<SessionInput>((side) => ({ kind: 'holdDone', side })) },
  { weight: 3, arbitrary: sideArb.map<SessionInput>((side) => ({ kind: 'holdBroken', side })) },
  { weight: 1, arbitrary: fc.constant<SessionInput>({ kind: 'setGentler' }) },
  { weight: 1, arbitrary: fc.boolean().map<SessionInput>((on) => ({ kind: 'setSupportAid', on })) },
  { weight: 1, arbitrary: fc.constant<SessionInput>({ kind: 'skip' }) },
);

const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 9,
    arbitrary: fc
      .tuple(inputArb, fc.integer({ min: INPUT_GUARD_MS, max: 2000 }))
      .map<Op>(([input, gapMs]) => ({ kind: 'input', input, gapMs })),
  },
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 60000 }).map<Op>((byMs) => ({ kind: 'tick', byMs })) },
);

const scenarioArb = fc.record({
  sidedIndex: fc.integer({ min: 0, max: SIDED.length - 1 }),
  ops: fc.array(opArb, { minLength: 1, maxLength: 60 }),
});

/** Keyboard mode, past every earlier item, the target item on its intro card. */
function startAt(routineIndex: number): { state: SessionState; now: number } {
  let now = 1000;
  let state = createInitialState();
  const step = (input: SessionInput): void => {
    now += INPUT_GUARD_MS + 100;
    state = dispatch(state, input, now);
  };
  step({ kind: 'startSession' });
  step({ kind: 'acknowledgeNotice' });
  step({ kind: 'chooseMode', mode: 'keyboard' });
  while (state.routineIndex < routineIndex) step({ kind: 'skip' });
  return { state, now };
}

/** Checks one state of the item under test against the side rules. */
function checkState(state: SessionState, itemIndex: number): void {
  const move = state.activeMove;
  if (move === undefined || state.routineIndex !== itemIndex) return;
  const item = ROUTINE[itemIndex];
  if (item === undefined) return;
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind === 'reps') {
    const cap = t.perSideReps ?? 0;
    const leftDone = Math.min(move.leftCount, cap) >= cap;
    // Prompted right only after the left side reached its cap, and left until then.
    expect(move.side).toBe(leftDone ? 'right' : 'left');
  } else {
    // Prompted right, or anything held on the right, only after the left hold completed.
    if (move.side === 'right') expect(move.creditedSides).toBeGreaterThanOrEqual(1);
    if ((move.heldMsBySide.right ?? 0) > 0) expect(move.creditedSides).toBeGreaterThanOrEqual(1);
    if (move.creditedSides === 0) expect(move.side).toBe('left');
  }
}

describe('Property 3: sided moves are prompted left first', () => {
  it('prompts left at the start; right only after the left cap (reps) or the left hold (holds)', () => {
    let reachedRight = 0;
    fc.assert(
      fc.property(scenarioArb, ({ sidedIndex, ops }) => {
        const item = SIDED[sidedIndex];
        expect(item).toBeDefined();
        if (item === undefined) return;
        const itemIndex = ROUTINE.indexOf(item);
        const start = startAt(itemIndex);
        let { state, now } = start;

        // The fresh Move prompts left first (R7.4).
        expect(state.routineIndex).toBe(itemIndex);
        expect(state.activeMove?.moveId).toBe(item.moveId);
        expect(state.activeMove?.side).toBe('left');

        // Leave the intro card, then apply the random sequence.
        now += INPUT_GUARD_MS + 100;
        state = dispatch(state, { kind: 'moveReady' }, now);
        checkState(state, itemIndex);

        let previousCredited = 0;
        for (const op of ops) {
          if (state.routineIndex !== itemIndex) break; // the Move ended (completed or skipped)
          const before = state;
          if (op.kind === 'tick') {
            now += op.byMs;
            state = dispatch(state, { kind: 'tick' }, now);
          } else {
            now += op.gapMs;
            state = dispatch(state, op.input, now);
            // A hold event for the open (non-prompted) side changes nothing.
            if (
              before.activeMove !== undefined &&
              (op.input.kind === 'holdProgress' || op.input.kind === 'holdDone' || op.input.kind === 'holdBroken') &&
              item.kind === 'hold' &&
              op.input.side !== undefined &&
              op.input.side !== before.activeMove.side
            ) {
              expect(state).toBe(before);
            }
          }
          checkState(state, itemIndex);
          const move = state.activeMove;
          if (state.routineIndex === itemIndex && move !== undefined) {
            // The prompted side never goes back from right to left, and credited sides never drop.
            if (before.activeMove?.side === 'right' && before.routineIndex === itemIndex) {
              expect(move.side).toBe('right');
            }
            expect(move.creditedSides).toBeGreaterThanOrEqual(previousCredited);
            previousCredited = move.creditedSides;
            if (move.side === 'right') reachedRight += 1;
          }
        }
      }),
      { numRuns: 300 },
    );
    // Generator sanity check: the right side really was prompted in some runs.
    expect(reachedRight).toBeGreaterThan(0);
  });

  it('a rep on the open right side before the left cap is counted and the prompt stays left', () => {
    const idx = ROUTINE.findIndex((r) => r.moveId === 'ashva-vadivu');
    let { state, now } = startAt(idx);
    now += 600;
    state = dispatch(state, { kind: 'moveReady' }, now);
    now += 600;
    state = dispatch(state, { kind: 'repProgress', side: 'right', totalCount: 0 }, now);
    expect(state.activeMove?.rightCount).toBe(1);
    expect(state.activeMove?.side).toBe('left');
  });
});
