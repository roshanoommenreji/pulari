import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import { INPUT_GUARD_MS, NO_PROGRESS_MS } from './constants';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import type { SessionInput, SessionState, StreakRecordV1 } from './types';

/** Drives the reducer with a fake clock. Each send moves the clock first. */
class Run {
  state: SessionState;
  now = 1000;
  constructor(streak?: StreakRecordV1) {
    this.state = createInitialState(streak);
  }
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
  get move(): NonNullable<SessionState['activeMove']> {
    if (this.state.activeMove === undefined) throw new Error('no active move');
    return this.state.activeMove;
  }
  get weight(): number {
    return this.state.completedOrSkippedWeight;
  }
  reps(side: 'left' | 'right' | undefined, count: number): void {
    this.send(
      side === undefined
        ? { kind: 'repProgress', totalCount: count }
        : { kind: 'repProgress', side, sideCount: count, totalCount: count },
    );
  }
  hold(holdMs: number, side?: 'left' | 'right'): void {
    this.send({ kind: 'holdProgress', holdMs, targetMs: 10000, ...(side === undefined ? {} : { side }) });
  }
}

/** A keyboard session, playing the Move `moveId` (earlier Moves are skipped). */
function atMove(moveId: MoveId, streak?: StreakRecordV1): Run {
  const run = new Run(streak);
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  run.send({ kind: 'chooseMode', mode: 'keyboard' });
  const index = ROUTINE.findIndex((r) => r.moveId === moveId);
  for (let i = 0; i < index; i += 1) run.send({ kind: 'skip' });
  run.send({ kind: 'moveReady' });
  expect(run.move.moveId).toBe(moveId);
  expect(run.move.subState).toBe('playing');
  return run;
}

const idx = (id: MoveId): number => ROUTINE.findIndex((r) => r.moveId === id);

describe('rep Moves without sides', () => {
  it('counts reps, credits the sun in steps and completes at the target', () => {
    const run = atMove('gaja-vadivu');
    run.reps(undefined, 1);
    expect(run.move.leftCount).toBe(1);
    expect(run.weight).toBeCloseTo(0.4, 10);
    run.reps(undefined, 2);
    expect(run.weight).toBeCloseTo(0.8, 10);
    run.reps(undefined, 4);
    run.reps(undefined, 5);
    expect(run.state.routineIndex).toBe(1);
    expect(run.weight).toBe(2);
  });

  it('ignores a rep that is not higher than the count shown', () => {
    const run = atMove('gaja-vadivu');
    run.reps(undefined, 2);
    const before = run.state;
    run.reps(undefined, 2);
    expect(run.state).toBe(before);
  });

  it('ignores reps on the intro card', () => {
    const run = new Run();
    run.send({ kind: 'startSession' });
    run.send({ kind: 'acknowledgeNotice' });
    run.send({ kind: 'chooseMode', mode: 'keyboard' });
    const before = run.state;
    run.reps(undefined, 1);
    expect(run.state).toBe(before);
  });
});

describe('sided rep Moves', () => {
  it('prompts left first and accepts a rep on either open side', () => {
    const run = atMove('ashva-vadivu');
    const base = run.weight;
    expect(run.move.side).toBe('left');
    run.reps('right', 1);
    expect(run.move.rightCount).toBe(1);
    expect(run.move.leftCount).toBe(0);
    expect(run.move.side).toBe('left');
    expect(run.weight).toBeCloseTo(base + 0.5, 10);
  });

  it('prompts the right side once the left side is capped, and keeps over-cap reps for display only', () => {
    const run = atMove('kalari-leg-swing');
    run.reps('left', 1);
    run.reps('left', 2);
    expect(run.move.side).toBe('right');
    const weight = run.weight;
    const ghosts = run.state.ghostPresence;
    run.reps('left', 3);
    expect(run.move.leftCount).toBe(3);
    expect(run.weight).toBe(weight);
    expect(run.state.ghostPresence).toEqual(ghosts);
    expect(run.move.subState).toBe('playing');
    run.reps('right', 1);
    run.reps('right', 2);
    expect(run.state.routineIndex).toBe(idx('kalari-leg-swing') + 1);
    expect(run.weight).toBe(idx('kalari-leg-swing') * 2 + 2);
  });

  it('counts a sided rep without a side for the prompted side', () => {
    const run = atMove('side-dodge');
    run.send({ kind: 'repProgress', totalCount: 1 });
    expect(run.move.leftCount).toBe(1);
  });

  it('does not finish until both sides reach their cap', () => {
    const run = atMove('ashva-vadivu');
    run.reps('right', 1);
    run.reps('right', 2);
    run.reps('right', 3);
    expect(run.state.routineIndex).toBe(idx('ashva-vadivu'));
    run.reps('left', 1);
    run.reps('left', 2);
    expect(run.state.routineIndex).toBe(idx('ashva-vadivu') + 1);
  });
});

describe('Gentler', () => {
  it('completes a rep Move at once when the counts meet the new target, and stays on', () => {
    const run = atMove('gaja-vadivu');
    run.reps(undefined, 3);
    expect(run.state.routineIndex).toBe(0);
    run.send({ kind: 'setGentler' });
    expect(run.state.gentler).toBe(true);
    expect(run.state.routineIndex).toBe(1);
    expect(run.weight).toBe(2);
    expect(run.state.supportAid).toBe(false);
    // Sticky: the next Move uses 1 rep per side.
    run.send({ kind: 'moveReady' });
    run.reps('left', 1);
    expect(run.move.side).toBe('right');
  });

  it('keeps counts on a sided rep Move and moves the prompt on', () => {
    const run = atMove('ashva-vadivu');
    run.reps('left', 1);
    expect(run.move.side).toBe('left');
    run.send({ kind: 'setGentler' });
    expect(run.move.side).toBe('right');
    expect(run.move.leftCount).toBe(1);
  });

  it('keeps the held time mid-hold in holdBaseMs and completes on the new 5 s target', () => {
    const run = atMove('pranamasana');
    run.hold(4000);
    run.send({ kind: 'setGentler' });
    expect(run.move.holdBaseMs).toBe(4000);
    expect(run.move.heldMsBySide.none).toBe(4000);
    run.hold(500);
    expect(run.move.heldMsBySide.none).toBe(4500);
    expect(run.state.routineIndex).toBe(idx('pranamasana'));
    run.hold(1000);
    expect(run.state.routineIndex).toBe(idx('pranamasana') + 1);
  });

  it('completes the side at once when the held time already reaches the new target', () => {
    const run = atMove('hasta-uttanasana');
    run.hold(6000);
    run.send({ kind: 'setGentler' });
    expect(run.state.routineIndex).toBe(idx('hasta-uttanasana') + 1);
  });

  it('is a no-op when already on', () => {
    const run = atMove('pranamasana');
    run.send({ kind: 'setGentler' });
    const on = run.state;
    expect(run.send({ kind: 'setGentler' })).toBe(on);
  });

  it('leaves every Weight unchanged', () => {
    const run = atMove('gaja-vadivu');
    run.send({ kind: 'setGentler' });
    run.send({ kind: 'skip' });
    expect(run.weight).toBe(2);
  });
});

describe('holds', () => {
  it('shows total held time and completes on the session target', () => {
    const run = atMove('pranamasana');
    run.hold(3000);
    expect(run.move.heldMsBySide.none).toBe(3000);
    run.hold(9999);
    expect(run.state.routineIndex).toBe(idx('pranamasana'));
    run.hold(10000);
    expect(run.state.routineIndex).toBe(idx('pranamasana') + 1);
    expect(run.weight).toBe(idx('pranamasana') * 2 + 2);
  });

  it('completes on holdDone for a hold without sides', () => {
    const run = atMove('standing-forward-bend');
    run.send({ kind: 'holdDone' });
    expect(run.state.routineIndex).toBe(idx('standing-forward-bend') + 1);
  });

  it('treats a lower holdProgress total as the new total, not as a break', () => {
    const run = atMove('pranamasana');
    run.hold(6000);
    run.hold(1000);
    expect(run.move.heldMsBySide.none).toBe(1000);
    expect(run.move.subState).toBe('playing');
  });

  it('resets the fill and holdBaseMs on holdBroken, without text or moving on', () => {
    const run = atMove('pranamasana');
    run.hold(6000);
    const weight = run.weight;
    const ghosts = run.state.ghostPresence;
    run.send({ kind: 'holdBroken' });
    expect(run.move.heldMsBySide.none).toBe(0);
    expect(run.move.holdBaseMs).toBe(0);
    expect(run.move.subState).toBe('playing');
    expect(run.move.activeHints).toEqual([]);
    expect(run.weight).toBe(weight);
    expect(run.move.creditedWeight).toBeGreaterThanOrEqual(0);
    expect(run.state.ghostPresence).toEqual(ghosts);
    run.hold(1000);
    expect(run.move.heldMsBySide.none).toBe(1000);
  });

  it('resets right after a mid-hold gentler restart, where the total does not drop', () => {
    const run = atMove('pranamasana');
    run.hold(4000);
    run.send({ kind: 'setGentler' });
    expect(run.move.holdBaseMs).toBe(4000);
    run.send({ kind: 'holdBroken' });
    expect(run.move.holdBaseMs).toBe(0);
    expect(run.move.heldMsBySide.none).toBe(0);
    run.hold(1000);
    expect(run.move.heldMsBySide.none).toBe(1000);
  });

  it('never lowers the sun, credited weight or ghosts, and a refill does not lower ghosts twice', () => {
    const run = atMove('pranamasana');
    run.hold(6000);
    const { creditedWeight, ghostFillHighWater } = run.move;
    const weight = run.weight;
    const ghosts = run.state.ghostPresence;
    run.send({ kind: 'holdBroken' });
    expect(run.move.creditedWeight).toBe(creditedWeight);
    expect(run.move.ghostFillHighWater).toBe(ghostFillHighWater);
    expect(run.weight).toBe(weight);
    run.hold(6000);
    expect(run.state.ghostPresence).toEqual(ghosts);
  });

  it('does not restart the 45 s timer', () => {
    const run = atMove('pranamasana');
    run.hold(2000);
    const deadline = run.move.noProgressDeadlineMs;
    run.send({ kind: 'holdBroken' });
    expect(run.move.noProgressDeadlineMs).toBe(deadline);
  });

  it('ignores a duplicate holdBroken', () => {
    const run = atMove('pranamasana');
    run.hold(2000);
    run.send({ kind: 'holdBroken' });
    const after = run.state;
    expect(run.send({ kind: 'holdBroken' })).toBe(after);
  });

  it('ignores holdBroken for the other side of a sided hold', () => {
    const run = atMove('virabhadrasana-ii');
    run.hold(3000, 'left');
    const before = run.state;
    expect(run.send({ kind: 'holdBroken', side: 'right' })).toBe(before);
    run.send({ kind: 'holdBroken', side: 'left' });
    expect(run.move.heldMsBySide.left).toBe(0);
  });

  it('ignores holdBroken on a rep Move', () => {
    const run = atMove('gaja-vadivu');
    run.reps(undefined, 2);
    const before = run.state;
    expect(run.send({ kind: 'holdBroken' })).toBe(before);
  });

  it('restarts the 45 s timer on hold progress', () => {
    const run = atMove('pranamasana');
    run.hold(1000);
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
  });
});

describe('sided holds', () => {
  it('asks for left then right, credits half then the rest, and ignores duplicates', () => {
    const run = atMove('virabhadrasana-ii');
    const base = run.weight;
    expect(run.move.side).toBe('left');
    run.send({ kind: 'holdDone', side: 'right' });
    expect(run.move.creditedSides).toBe(0);
    expect(run.weight).toBe(base);
    run.send({ kind: 'holdDone', side: 'left' });
    expect(run.move.creditedSides).toBe(1);
    expect(run.move.side).toBe('right');
    expect(run.weight).toBe(base + 2);
    run.send({ kind: 'holdDone', side: 'left' });
    expect(run.move.creditedSides).toBe(1);
    expect(run.weight).toBe(base + 2);
    run.send({ kind: 'holdDone', side: 'right' });
    expect(run.state.routineIndex).toBe(idx('virabhadrasana-ii') + 1);
    expect(run.weight).toBe(base + 4);
  });

  it('does not accept right-side progress before the left hold completes', () => {
    const run = atMove('vrikshasana');
    const before = run.state;
    run.hold(5000, 'right');
    expect(run.state).toBe(before);
    run.hold(10000, 'left');
    expect(run.move.side).toBe('right');
    expect(run.move.holdBaseMs).toBe(0);
  });

  it('keeps the held time across a Gentler change on the second side', () => {
    const run = atMove('vrikshasana');
    run.send({ kind: 'holdDone', side: 'left' });
    run.hold(3000, 'right');
    run.send({ kind: 'setGentler' });
    expect(run.move.holdBaseMs).toBe(3000);
    run.hold(2000, 'right');
    expect(run.state.phase).toBe('breath');
  });

  it('credits the remainder when a half-done sided hold is skipped', () => {
    const run = atMove('virabhadrasana-ii');
    const base = run.weight;
    run.send({ kind: 'holdDone', side: 'left' });
    run.send({ kind: 'skip' });
    expect(run.weight).toBe(base + 4);
  });
});

describe('Support_Aid', () => {
  it('is offered for the two balance Moves only', () => {
    const other = atMove('pranamasana');
    const before = other.state;
    expect(other.send({ kind: 'setSupportAid', on: true })).toBe(before);
    expect(other.state.supportAid).toBe(false);

    const run = atMove('virabhadrasana-ii');
    run.send({ kind: 'setSupportAid', on: true });
    expect(run.state.supportAid).toBe(true);
  });

  it('is not turned on by Gentler, and stays as set for the next Move', () => {
    const run = atMove('virabhadrasana-ii');
    run.send({ kind: 'setGentler' });
    expect(run.state.supportAid).toBe(false);
    run.send({ kind: 'setSupportAid', on: true });
    run.send({ kind: 'skip' });
    expect(run.state.supportAid).toBe(true);
    run.send({ kind: 'setSupportAid', on: false });
    expect(run.state.supportAid).toBe(false);
  });

  it('keeps the held time when toggled mid-hold and does not credit twice', () => {
    const run = atMove('vrikshasana');
    run.hold(4000, 'left');
    const base = run.weight;
    run.send({ kind: 'setSupportAid', on: true });
    expect(run.move.holdBaseMs).toBe(4000);
    run.hold(3000, 'left');
    expect(run.move.heldMsBySide.left).toBe(7000);
    expect(run.weight).toBe(base);
    run.hold(6000, 'left');
    expect(run.move.creditedSides).toBe(1);
  });

  it('is a no-op when the value does not change', () => {
    const run = atMove('vrikshasana');
    const before = run.state;
    expect(run.send({ kind: 'setSupportAid', on: false })).toBe(before);
  });
});

describe('sun credit', () => {
  it('credits the same for a skip as for a completion', () => {
    const done = atMove('gaja-vadivu');
    done.reps(undefined, 5);
    const skipped = atMove('gaja-vadivu');
    skipped.send({ kind: 'skip' });
    expect(skipped.weight).toBe(done.weight);
  });

  it('credits only the remainder after part of a Move', () => {
    const run = atMove('gaja-vadivu');
    run.reps(undefined, 2);
    run.send({ kind: 'skip' });
    expect(run.weight).toBe(2);
  });

  it('never decreases and ends at a whole number after each Move', () => {
    const run = atMove('gaja-vadivu');
    let last = 0;
    const steps: SessionInput[] = [
      { kind: 'repProgress', totalCount: 1 },
      { kind: 'repProgress', totalCount: 2 },
      { kind: 'setGentler' },
      { kind: 'skip' },
      { kind: 'moveReady' },
      { kind: 'repProgress', side: 'left', sideCount: 1, totalCount: 1 },
      { kind: 'skip' },
    ];
    for (const s of steps) {
      run.send(s);
      expect(run.weight).toBeGreaterThanOrEqual(last);
      last = run.weight;
    }
    expect(Number.isInteger(run.weight)).toBe(true);
  });

  it('does not touch the stored streak on Skip', () => {
    const streak: StreakRecordV1 = { version: 1, lastCompletedDate: '2025-06-14', currentStreak: 3 };
    const run = atMove('gaja-vadivu', streak);
    run.send({ kind: 'skip' });
    expect(run.state.streak).toBe(streak);
  });
});

describe('ghosts', () => {
  it('lowers one ghost by 0.05 per counted Kalari rep, round-robin', () => {
    const run = atMove('gaja-vadivu');
    for (let n = 1; n <= 4; n += 1) run.reps(undefined, n);
    expect(run.state.kalariRepCount).toBe(4);
    const [y, o, c] = run.state.ghostPresence;
    expect(y).toBeCloseTo(0.9, 10);
    expect(o).toBeCloseTo(0.95, 10);
    expect(c).toBeCloseTo(0.95, 10);
  });

  it('does not lower a ghost for an over-cap rep or for Skip', () => {
    const run = atMove('ashva-vadivu');
    run.reps('left', 1);
    run.reps('left', 2);
    const ghosts = run.state.ghostPresence;
    run.reps('left', 3);
    expect(run.state.ghostPresence).toEqual(ghosts);
    run.send({ kind: 'skip' });
    expect(run.state.ghostPresence).toEqual(ghosts);
  });

  it('fades all ghosts by 0.1 times the rise of the fill, once per fill level', () => {
    const run = atMove('pranamasana');
    expect(run.state.ghostPresence).toEqual([1, 1, 1]);
    run.hold(5000);
    for (const g of run.state.ghostPresence) expect(g).toBeCloseTo(0.95, 10);
    // A break and a refill below the high-water mark fade nothing more.
    run.hold(1000);
    run.hold(5000);
    for (const g of run.state.ghostPresence) expect(g).toBeCloseTo(0.95, 10);
    run.hold(7000);
    for (const g of run.state.ghostPresence) expect(g).toBeCloseTo(0.93, 10);
  });

  it('fades by the rest of the fill when a hold completes', () => {
    const run = atMove('pranamasana');
    run.send({ kind: 'holdDone' });
    for (const g of run.state.ghostPresence) expect(g).toBeCloseTo(0.9, 10);
  });

  it('never rises and never goes below 0 over a mixed run', () => {
    const run = atMove('pranamasana');
    let last = run.state.ghostPresence;
    const steps: SessionInput[] = [
      { kind: 'holdProgress', holdMs: 8000, targetMs: 10000 },
      { kind: 'holdProgress', holdMs: 100, targetMs: 10000 },
      { kind: 'skip' },
      { kind: 'moveReady' },
      { kind: 'holdDone' },
      { kind: 'skip' },
    ];
    for (const s of steps) {
      run.send(s);
      run.state.ghostPresence.forEach((g, i) => {
        expect(g).toBeLessThanOrEqual(last[i] ?? 1);
        expect(g).toBeGreaterThanOrEqual(0);
      });
      last = run.state.ghostPresence;
    }
  });
});

describe('hints', () => {
  it('keeps every active guidance for the view model, and only gating kinds pause timers', () => {
    const run = atMove('gaja-vadivu');
    run.send({ kind: 'hintShown', guidance: 'keep-feet-grounded' });
    expect(run.move.activeHints).toEqual(['keep-feet-grounded']);
    expect(run.move.activeGating).toEqual([]);
    expect(run.move.subState).toBe('playing');
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    expect(run.move.activeHints).toEqual(['keep-feet-grounded', 'too-close']);
    expect(run.move.activeGating).toEqual(['too-close']);
    expect(run.move.subState).toBe('hinted');
    run.send({ kind: 'hintCleared', guidance: 'keep-feet-grounded' });
    expect(run.move.activeHints).toEqual(['too-close']);
    run.send({ kind: 'hintCleared', guidance: 'too-close' });
    expect(run.move.activeHints).toEqual([]);
    expect(run.move.subState).toBe('playing');
  });

  it('switches the prompted side after the left side completes (the only side text, D69)', () => {
    const reps = atMove('ashva-vadivu');
    reps.reps('left', 1);
    reps.reps('left', 2);
    expect(reps.move.side).toBe('right');

    const holds = atMove('vrikshasana');
    holds.send({ kind: 'holdDone', side: 'left' });
    expect(holds.move.side).toBe('right');
    expect(holds.move.creditedSides).toBe(1);
  });
});
