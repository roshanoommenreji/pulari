import fc from 'fast-check';
import { INPUT_GUARD_MS } from '../../src/session/constants';
import { ROUTINE, targetsFor } from '../../src/session/routine';
import { createInitialState, dispatch } from '../../src/session/sessionMachine';
import type { SessionInput, SessionMode, SessionState } from '../../src/session/types';

/**
 * Shared generator and driver for the session properties (P1, P2).
 *
 * The alphabet is complete, skip, setGentler, setSupportAid and tick. `stop`
 * is never produced (Requirement 26.14). The driver advances the fake clock by
 * at least INPUT_GUARD_MS before every input, so the Input_Guard never hides a
 * player input.
 */

export type Resolution = 'complete' | 'skip' | 'autoSkip';

export type NoiseOp =
  | { readonly kind: 'setGentler' }
  | { readonly kind: 'setSupportAid'; readonly on: boolean }
  | { readonly kind: 'tick'; readonly byMs: number };

export interface ItemPlan {
  /** How the Move is resolved. */
  readonly resolution: Resolution;
  /** Leave the intro card by `moveReady` (true) or by letting its timer run out. */
  readonly introByInput: boolean;
  /** Camera mode: failed per-move recalibrations before one succeeds (3 means the previous profile is used). */
  readonly recalFails: number;
  /** Holds: finish by `holdProgress` to the target (true) or by `holdDone`. */
  readonly holdByProgress: boolean;
  /**
   * Holds resolved by `complete`: how many partial-hold-then-`holdBroken` cycles
   * to run (while playing) before each side finishes. Each cycle after the
   * first restarts the hold from a lower value (a mid-hold restart).
   */
  readonly holdBreaks: number;
}

export interface SessionPlan {
  readonly mode: SessionMode;
  /** Camera mode: failed initial calibrations before one succeeds (0..2). */
  readonly calibrationFails: number;
  /** One plan per routine item, in routine order. */
  readonly items: ReadonlyArray<ItemPlan>;
  /** The Breath item: skipped (true) or run to its timer (false). */
  readonly breathSkip: boolean;
  /** Gap before each step, at least INPUT_GUARD_MS. */
  readonly gapsMs: ReadonlyArray<number>;
  /** Optional noise before each step (by step index, wrapping). */
  readonly noise: ReadonlyArray<NoiseOp | undefined>;
}

const noiseArb: fc.Arbitrary<NoiseOp | undefined> = fc.oneof(
  { weight: 5, arbitrary: fc.constant(undefined) },
  { weight: 1, arbitrary: fc.constant<NoiseOp>({ kind: 'setGentler' }) },
  { weight: 1, arbitrary: fc.boolean().map<NoiseOp>((on) => ({ kind: 'setSupportAid', on })) },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: 60000 }).map<NoiseOp>((byMs) => ({ kind: 'tick', byMs })) },
);

const itemPlanArb: fc.Arbitrary<ItemPlan> = fc.record({
  resolution: fc.constantFrom<Resolution>('complete', 'complete', 'skip', 'autoSkip'),
  introByInput: fc.boolean(),
  recalFails: fc.integer({ min: 0, max: 3 }),
  holdByProgress: fc.boolean(),
  holdBreaks: fc.integer({ min: 0, max: 2 }),
});

export const sessionPlanArb: fc.Arbitrary<SessionPlan> = fc.record({
  mode: fc.constantFrom<SessionMode>('keyboard', 'camera'),
  calibrationFails: fc.integer({ min: 0, max: 2 }),
  items: fc.array(itemPlanArb, { minLength: ROUTINE.length, maxLength: ROUTINE.length }),
  breathSkip: fc.boolean(),
  gapsMs: fc.array(fc.integer({ min: INPUT_GUARD_MS, max: 3000 }), { minLength: 8, maxLength: 32 }),
  noise: fc.array(noiseArb, { minLength: 8, maxLength: 64 }),
});

/** Upper bound on driver steps. A full camera path needs about 120 even with noise. */
export const MAX_STEPS = 600;

export interface DriveResult {
  /** The initial state followed by the state after every applied input. */
  readonly states: ReadonlyArray<SessionState>;
  /** Number of driver steps taken. */
  readonly steps: number;
  /** True when a driver input (not noise) left the state unchanged, which means the path is stuck. */
  readonly stuckAt: string | undefined;
  readonly reachedDawn: boolean;
}

/** Drive the pure machine with a fake clock until dawn, or until MAX_STEPS. */
export function driveSession(plan: SessionPlan): DriveResult {
  let state = createInitialState();
  let now = 1000;
  const states: SessionState[] = [state];
  let stuckAt: string | undefined;
  let steps = 0;
  /** Per hold side: break cycles finished, and whether a partial hold awaits its break. */
  const cycles = new Map<string, { done: number; pending: boolean }>();

  const apply = (input: SessionInput): SessionState => {
    state = dispatch(state, input, now);
    states.push(state);
    return state;
  };
  /** Move the clock to at least `deadline`, then tick. */
  const tickTo = (deadline: number | undefined): void => {
    if (deadline !== undefined) now = Math.max(now, deadline);
    apply({ kind: 'tick' });
  };

  // A function, so the compiler does not narrow `state` across the closures that reassign it.
  const atDawn = (): boolean => state.phase === 'dawn';

  while (!atDawn() && steps < MAX_STEPS) {
    now += plan.gapsMs[steps % plan.gapsMs.length] ?? INPUT_GUARD_MS;
    const noise = plan.noise[steps % plan.noise.length];
    steps += 1;
    if (noise !== undefined) {
      if (noise.kind === 'tick') {
        now += noise.byMs;
        apply({ kind: 'tick' });
      } else {
        apply(noise);
      }
      // A noise tick may have moved the session on; look again before the next input.
      now += INPUT_GUARD_MS;
    }
    if (atDawn()) break;

    const before = state;
    const label = `${state.phase}/${state.activeMove?.subState ?? '-'}/${state.routineIndex}`;
    stepOnce();
    if (state === before && stuckAt === undefined) stuckAt = label;
  }

  function stepOnce(): void {
    switch (state.phase) {
      case 'title':
        apply({ kind: 'startSession' });
        return;
      case 'notice':
        apply({ kind: 'acknowledgeNotice' });
        return;
      case 'modeChoice':
        apply({ kind: 'chooseMode', mode: plan.mode });
        return;
      case 'cameraSetup':
        apply({ kind: 'cameraReady' });
        return;
      case 'framing':
        apply({ kind: 'bodyInView' });
        return;
      case 'calibrating':
        if (state.calibrationRetryAtMs !== undefined) {
          tickTo(state.calibrationRetryAtMs);
        } else if (state.failCount < plan.calibrationFails) {
          apply({ kind: 'calibrationFailed' });
        } else {
          apply({ kind: 'calibrationOk' });
        }
        return;
      case 'kalari':
      case 'yoga':
        moveStep();
        return;
      case 'breath':
        if (plan.breathSkip) apply({ kind: 'skip' });
        else tickTo(state.breathDeadlineMs);
        return;
      default:
        return;
    }
  }

  function moveStep(): void {
    const move = state.activeMove;
    const item = ROUTINE[state.routineIndex];
    const itemPlan = plan.items[state.routineIndex];
    if (move === undefined || item === undefined || itemPlan === undefined) return;
    const resolution = itemPlan.resolution;
    switch (move.subState) {
      case 'intro':
        if (resolution === 'skip') apply({ kind: 'skip' });
        else if (itemPlan.introByInput) apply({ kind: 'moveReady' });
        else tickTo(move.introDeadlineMs);
        return;
      case 'getReady':
        tickTo(move.getReadyDeadlineMs);
        return;
      case 'recalibrating':
        apply({ kind: move.recalAttempt < itemPlan.recalFails ? 'recalibrationFailed' : 'recalibrationOk' });
        return;
      case 'playing':
      case 'hinted':
      case 'offer':
        playStep(resolution, itemPlan);
        return;
      default:
        return;
    }
  }

  function playStep(resolution: Resolution, itemPlan: ItemPlan): void {
    const move = state.activeMove;
    const item = ROUTINE[state.routineIndex];
    if (move === undefined || item === undefined) return;
    if (resolution === 'skip') {
      apply({ kind: 'skip' });
    } else if (resolution === 'autoSkip') {
      tickTo(move.subState === 'offer' ? move.autoSkipDeadlineMs : move.noProgressDeadlineMs);
    } else if (item.kind === 'reps') {
      // One counted rep for the prompted side (Gaja vadivu has no side).
      apply({
        kind: 'repProgress',
        side: move.side,
        totalCount: move.leftCount + move.rightCount + 1,
      });
    } else if (item.kind === 'hold' && move.subState === 'playing' && breakStep(item.moveId, move.side, itemPlan)) {
      // A partial hold or a break was applied this step.
    } else if (itemPlan.holdByProgress) {
      const t = targetsFor(item.moveId, state.gentler);
      const targetMs = t.kind === 'hold' ? t.targetMs : 0;
      apply({ kind: 'holdProgress', side: move.side, holdMs: targetMs, targetMs });
    } else {
      apply({ kind: 'holdDone', side: move.side });
    }
  }

  function breakStep(
    moveId: (typeof ROUTINE)[number]['moveId'],
    side: NonNullable<SessionState['activeMove']>['side'],
    itemPlan: ItemPlan,
  ): boolean {
    const key = `${moveId}/${side ?? 'none'}`;
    const entry = cycles.get(key) ?? { done: 0, pending: false };
    cycles.set(key, entry);
    if (entry.pending) {
      entry.pending = false;
      entry.done += 1;
      apply({ kind: 'holdBroken', side });
      return true;
    }
    if (entry.done >= itemPlan.holdBreaks) return false;
    const targetMs = (() => {
      const t = targetsFor(moveId, state.gentler);
      return t.kind === 'hold' ? t.targetMs : 0;
    })();
    // First cycle holds half the target, later cycles a third (a lower restart).
    const holdMs = Math.floor(targetMs / (entry.done === 0 ? 2 : 3));
    entry.pending = true;
    apply({ kind: 'holdProgress', side, holdMs, targetMs });
    return true;
  }

  return { states, steps, stuckAt, reachedDawn: state.phase === 'dawn' };
}
