import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import { AUTO_SKIP_MS, INPUT_GUARD_MS, NO_PROGRESS_MS } from '../session/constants';
import { sunProgress } from '../session/progress';
import { toRenderState } from '../session/renderState';
import type { RenderState } from '../session/renderState';
import { BREATH_WEIGHT, ROUTINE, TOTAL_WEIGHT, routineItemFor, targetsFor } from '../session/routine';
import { createInitialState, dispatch } from '../session/sessionMachine';
import type { SessionInput, SessionState } from '../session/types';
import { moveRender, state as renderStateOf } from './cues.testSupport';
import { GHOST_GROUPS, GHOST_ORDER, ghostFates } from './ghostFates';
import { EMPTY_MOVE_OUTCOMES, NO_CAUSE, causeOf, moveOutcomes } from './moveOutcomes';
import type { MoveCause, MoveOutcome, MoveOutcomeMemory } from './moveOutcomes';

/** How one move of a path is played. */
type Play = 'complete' | 'gentler' | 'skip' | 'skipPlaying' | 'autoskip';
const PLAYS: readonly Play[] = ['complete', 'gentler', 'skip', 'skipPlaying', 'autoskip'];
const EXPECTED: Readonly<Record<Play, MoveOutcome>> = {
  complete: 'completed',
  gentler: 'completed',
  skip: 'skipped',
  skipPlaying: 'skipped',
  autoskip: 'skipped',
};

/**
 * Plays the real Session_Machine one input at a time and folds `moveOutcomes` after each dispatch,
 * the way the SessionController does (one dispatch, one published state, the cause of that input).
 */
class Path {
  machine: SessionState = createInitialState();
  now = 1000;
  render: RenderState = toRenderState(this.machine, this.now);
  memory: MoveOutcomeMemory = EMPTY_MOVE_OUTCOMES;
  readonly causes: MoveCause[] = [];

  send(input: SessionInput, advanceMs = INPUT_GUARD_MS + 100): void {
    this.now += advanceMs;
    this.machine = dispatch(this.machine, input, this.now);
    const next = toRenderState(this.machine, this.now);
    const cause = causeOf(input);
    if (this.render.move !== undefined && next.move?.moveId !== this.render.move.moveId) this.causes.push(cause);
    this.memory = moveOutcomes(this.render, next, cause, this.memory);
    this.render = next;
  }

  start(): void {
    this.send({ kind: 'startSession' });
    this.send({ kind: 'acknowledgeNotice' });
    this.send({ kind: 'chooseMode', mode: 'keyboard' });
  }

  get moveId(): MoveId | undefined {
    return this.machine.activeMove?.moveId;
  }

  /** Reps or holds until the move changes. */
  finish(): void {
    const startId = this.moveId;
    for (let guard = 0; guard < 60 && startId !== undefined && this.moveId === startId; guard += 1) {
      const move = this.machine.activeMove;
      if (move === undefined) return;
      const item = routineItemFor(move.moveId);
      const t = targetsFor(move.moveId, this.machine.gentler);
      if (t.kind === 'hold') {
        this.send({ kind: 'holdProgress', holdMs: t.targetMs, targetMs: t.targetMs });
      } else if (item.sides.length === 0) {
        this.send({ kind: 'repProgress', totalCount: move.leftCount + 1 });
      } else {
        const side = move.side ?? 'left';
        const n = (side === 'right' ? move.rightCount : move.leftCount) + 1;
        this.send({ kind: 'repProgress', side, sideCount: n, totalCount: n });
      }
    }
  }

  /** Enough for the Gentler target and not for the normal one; Gentler then completes the move. */
  partialThenGentler(): void {
    const startId = this.moveId;
    const move = this.machine.activeMove;
    if (move === undefined) return;
    const item = routineItemFor(move.moveId);
    const g = item.gentler;
    if (g.kind === 'hold') {
      this.send({ kind: 'holdProgress', holdMs: g.targetMs, targetMs: item.normal.kind === 'hold' ? item.normal.targetMs : g.targetMs });
    } else if (g.perSideReps === undefined) {
      for (let n = 1; n <= g.totalReps && this.moveId === startId; n += 1) this.send({ kind: 'repProgress', totalCount: n });
    } else {
      for (const side of ['left', 'right'] as const) {
        for (let n = 1; n <= g.perSideReps && this.moveId === startId; n += 1) {
          this.send({ kind: 'repProgress', side, sideCount: n, totalCount: n });
        }
      }
    }
    if (this.moveId === startId) this.send({ kind: 'setGentler' });
  }

  /** Plays the current move (at its intro card) as `play` says. */
  play(play: Play): void {
    const startId = this.moveId;
    switch (play) {
      case 'skip':
        this.send({ kind: 'skip' });
        break;
      case 'skipPlaying':
        this.send({ kind: 'moveReady' });
        this.send({ kind: 'skip' });
        break;
      case 'autoskip':
        this.send({ kind: 'moveReady' });
        this.send({ kind: 'tick' }, NO_PROGRESS_MS + 1);
        expect(this.machine.activeMove?.subState).toBe('offer');
        this.send({ kind: 'tick' }, AUTO_SKIP_MS + 1);
        break;
      case 'complete':
        this.send({ kind: 'moveReady' });
        this.finish();
        break;
      case 'gentler':
        this.send({ kind: 'moveReady' });
        this.partialThenGentler();
        this.finish();
        break;
    }
    expect(this.moveId).not.toBe(startId);
  }
}

describe('causeOf', () => {
  it('labels each input kind that can leave a move, and everything else as other', () => {
    const kind = (i: SessionInput): string => causeOf(i).kind;
    expect(kind({ kind: 'repProgress', totalCount: 1 })).toBe('rep');
    expect(kind({ kind: 'holdProgress', holdMs: 1, targetMs: 2 })).toBe('holdProgress');
    expect(kind({ kind: 'holdDone' })).toBe('holdProgress');
    expect(kind({ kind: 'setGentler' })).toBe('targetChange');
    expect(kind({ kind: 'setSupportAid', on: true })).toBe('targetChange');
    expect(kind({ kind: 'skip' })).toBe('skip');
    expect(kind({ kind: 'tick' })).toBe('tick');
    expect(kind({ kind: 'stop' })).toBe('other');
    expect(kind({ kind: 'cameraLost' })).toBe('other');
  });
});

describe('moveOutcomes', () => {
  const at = (index: number, moveId: MoveId = ROUTINE[index]?.moveId ?? 'gaja-vadivu'): RenderState =>
    renderStateOf({ move: moveRender({ moveId, position: { index, of: 9 } }) });
  const breath = renderStateOf({ screen: 'breath', move: undefined });
  const title = renderStateOf({ screen: 'title', move: undefined });

  it('returns the same memory when no move was left', () => {
    const s = at(0);
    expect(moveOutcomes(s, s, { kind: 'rep' }, EMPTY_MOVE_OUTCOMES)).toBe(EMPTY_MOVE_OUTCOMES);
    expect(moveOutcomes(breath, breath, NO_CAUSE, EMPTY_MOVE_OUTCOMES)).toBe(EMPTY_MOVE_OUTCOMES);
  });

  it('records the move that was left by the cause: rep, hold and target change complete; skip, tick and other skip', () => {
    const completes: MoveCause['kind'][] = ['rep', 'holdProgress', 'targetChange'];
    const skips: MoveCause['kind'][] = ['skip', 'tick', 'other'];
    for (const kind of completes) {
      expect(moveOutcomes(at(0), at(1), { kind }, EMPTY_MOVE_OUTCOMES).outcomes['gaja-vadivu']).toBe('completed');
    }
    for (const kind of skips) {
      expect(moveOutcomes(at(0), at(1), { kind }, EMPTY_MOVE_OUTCOMES).outcomes['gaja-vadivu']).toBe('skipped');
    }
  });

  it('records the last move when the routine goes to breath', () => {
    expect(moveOutcomes(at(8), breath, { kind: 'holdProgress' }, EMPTY_MOVE_OUTCOMES).outcomes.vrikshasana).toBe('completed');
    expect(moveOutcomes(at(8), breath, { kind: 'skip' }, EMPTY_MOVE_OUTCOMES).outcomes.vrikshasana).toBe('skipped');
  });

  it('never overwrites an entry', () => {
    const first = moveOutcomes(at(0), at(1), { kind: 'skip' }, EMPTY_MOVE_OUTCOMES);
    const again = moveOutcomes(at(0), at(1), { kind: 'rep' }, first);
    expect(again).toBe(first);
    expect(again.outcomes['gaja-vadivu']).toBe('skipped');
  });

  it('records moves the routine passed over as skipped', () => {
    const memory = moveOutcomes(at(0), at(3), { kind: 'rep' }, EMPTY_MOVE_OUTCOMES);
    expect(memory.outcomes).toEqual({ 'gaja-vadivu': 'completed', 'ashva-vadivu': 'skipped', 'kalari-leg-swing': 'skipped' });
  });

  it('empties the memory when the screen becomes the title (reset, Stop, Esc)', () => {
    const full = moveOutcomes(at(0), at(1), { kind: 'rep' }, EMPTY_MOVE_OUTCOMES);
    expect(moveOutcomes(at(1), title, { kind: 'other' }, full)).toBe(EMPTY_MOVE_OUTCOMES);
    expect(moveOutcomes(title, title, NO_CAUSE, EMPTY_MOVE_OUTCOMES)).toBe(EMPTY_MOVE_OUTCOMES);
  });

  // Feature: haunted-story, Property 7: the Move_Tracker matches what was played
  it('Property 7: over routine paths through the real Session_Machine, outcomes match what was played', () => {
    // **Validates: Requirements 4.2, 4.6, 4.7**
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...PLAYS), { minLength: 9, maxLength: 9 }), (plan) => {
        const path = new Path();
        path.start();
        let credited = 0;
        plan.forEach((play, i) => {
          const sunBefore = sunProgress(path.machine);
          path.play(play);
          credited += ROUTINE[i]?.weight ?? 0;
          // Skip and Auto_Skip still credit the sun exactly as a completion does (Requirement 4.7).
          expect(path.machine.completedOrSkippedWeight).toBe(credited);
          expect(sunProgress(path.machine)).toBeGreaterThan(sunBefore);
          // Each move is recorded at most once, as what was played, and never as the other outcome.
          const id = ROUTINE[i]?.moveId;
          if (id === undefined) throw new Error('routine');
          expect(path.memory.outcomes[id]).toBe(EXPECTED[play]);
          expect(Object.keys(path.memory.outcomes)).toHaveLength(i + 1);
        });
        // One cause was taken for each move that was left, and a tick only ever left a move by Auto_Skip.
        expect(path.causes).toHaveLength(9);
        path.causes.forEach((cause, i) => {
          if (cause.kind === 'tick') expect(plan[i]).toBe('autoskip');
          if (cause.kind === 'skip') expect(['skip', 'skipPlaying']).toContain(plan[i]);
        });
        expect(path.render.screen).toBe('breath');
        expect(path.machine.completedOrSkippedWeight).toBe(TOTAL_WEIGHT - BREATH_WEIGHT);
        // The fates follow the played completions, group by group.
        const fates = ghostFates(path.memory);
        for (const g of GHOST_ORDER) {
          const done = GHOST_GROUPS[g].filter((m) => {
            const idx = ROUTINE.findIndex((r) => r.moveId === m);
            return EXPECTED[plan[idx] ?? 'skip'] === 'completed';
          }).length;
          expect(fates[g]).toBe(done >= 2 ? 'banished' : 'escaped');
        }
      }),
      { numRuns: 60 },
    );
  });

  it('a stop before dawn leaves no memory and a skipped-only run banishes nobody', () => {
    const path = new Path();
    path.start();
    path.play('skip');
    path.play('complete');
    expect(Object.keys(path.memory.outcomes)).toHaveLength(2);
    path.send({ kind: 'stop' });
    expect(path.render.screen).toBe('title');
    expect(path.memory).toBe(EMPTY_MOVE_OUTCOMES);

    const lazy = new Path();
    lazy.start();
    for (let i = 0; i < ROUTINE.length; i += 1) lazy.play('skip');
    expect(ghostFates(lazy.memory)).toEqual({ yakshi: 'escaped', odiyan: 'escaped', chathan: 'escaped' });
  });
});
