import type { MoveId } from '../detector';
import { shouldOfferKeyboard } from './calibrationPolicy';
import {
  BREATH_MS,
  CALIBRATION_RETRY_MS,
  INPUT_GUARD_MS,
  INTRO_AUTO_MS,
} from './constants';
import { BREATH_WEIGHT, ROUTINE } from './routine';
import type {
  ActiveMoveState,
  OfferKeyboardReason,
  SessionInput,
  SessionMode,
  SessionState,
  StreakRecordV1,
} from './types';

/**
 * The pure session reducer: `(state, input, nowMs) -> state`.
 *
 * No timers and no clock. Every timed step is a deadline stored in the state;
 * the caller advances time with `{ kind: 'tick' }` and the current `nowMs`.
 *
 * Covered here (task 3.7): title, notice, mode choice, camera setup, framing,
 * calibrating, the entry into the Kalari and Yoga phases, Breath, dawn, the
 * Input_Guard, Continue and `shiftTime`.
 * Left for later tasks: the per-move sub-machine (3.8), reps, holds, sides,
 * Gentler, Support_Aid, credit and ghosts (3.9) and `stop` (3.17).
 */

/** Ghost presence at the start of a session: Yakshi, Odiyan, Chathan. */
const FULL_GHOSTS: ReadonlyArray<number> = Object.freeze([1, 1, 1]);
const NO_GHOSTS: ReadonlyArray<number> = Object.freeze([0, 0, 0]);

/** Inputs the Input_Guard ignores for 400 ms after a screen or Move change. */
const GUARDED_INPUTS: ReadonlySet<SessionInput['kind']> = new Set<SessionInput['kind']>([
  'startSession',
  'acknowledgeNotice',
  'moveReady',
  'skip',
  'continueToTitle',
]);

/** A fresh session at the title. The stored streak is the only thing that survives. */
export function createInitialState(streak?: StreakRecordV1): SessionState {
  return {
    phase: 'title',
    mode: undefined,
    routineIndex: 0,
    activeMove: undefined,
    gentler: false,
    supportAid: false,
    completedOrSkippedWeight: 0,
    failCount: 0,
    stoppedNotice: false,
    calibrationRetryAtMs: undefined,
    breathDeadlineMs: undefined,
    guardUntilMs: undefined,
    ghostPresence: FULL_GHOSTS,
    kalariRepCount: 0,
    offerKeyboardReason: undefined,
    streak,
  };
}

/** A Move that has just shown its intro card. */
export function createActiveMove(moveId: MoveId, nowMs: number): ActiveMoveState {
  return {
    moveId,
    subState: 'intro',
    side: undefined,
    leftCount: 0,
    rightCount: 0,
    heldMsBySide: {},
    holdBaseMs: 0,
    creditedSides: 0,
    ghostFillHighWater: 0,
    recalAttempt: 0,
    introDeadlineMs: nowMs + INTRO_AUTO_MS,
    getReadyDeadlineMs: undefined,
    noProgressDeadlineMs: undefined,
    autoSkipDeadlineMs: undefined,
    gatedSinceMs: undefined,
    activeGating: [],
    outcome: undefined,
  };
}

/** A screen or Move change: the state changes and the Input_Guard starts. */
function enter(state: SessionState, patch: Partial<SessionState>, nowMs: number): SessionState {
  return { ...state, ...patch, guardUntilMs: nowMs + INPUT_GUARD_MS };
}

/** Back to the mode choice: failure count reset, camera mode forgotten (R3.5). */
function toModeChoice(
  state: SessionState,
  reason: OfferKeyboardReason | undefined,
  nowMs: number,
): SessionState {
  return enter(
    state,
    {
      phase: 'modeChoice',
      mode: undefined,
      failCount: 0,
      calibrationRetryAtMs: undefined,
      offerKeyboardReason: reason,
    },
    nowMs,
  );
}

/** Enter the Move at `index` (its intro card). */
function enterMove(state: SessionState, index: number, nowMs: number): SessionState {
  const item = ROUTINE[index];
  if (item === undefined) return state;
  return enter(
    state,
    {
      phase: item.phase,
      routineIndex: index,
      activeMove: createActiveMove(item.moveId, nowMs),
      calibrationRetryAtMs: undefined,
      offerKeyboardReason: undefined,
    },
    nowMs,
  );
}

function startRoutine(state: SessionState, mode: SessionMode, nowMs: number): SessionState {
  return enterMove({ ...state, mode, failCount: 0 }, 0, nowMs);
}

function enterBreath(state: SessionState, nowMs: number): SessionState {
  return enter(
    state,
    { phase: 'breath', activeMove: undefined, breathDeadlineMs: nowMs + BREATH_MS },
    nowMs,
  );
}

function enterDawn(state: SessionState, nowMs: number): SessionState {
  return enter(
    state,
    {
      phase: 'dawn',
      breathDeadlineMs: undefined,
      completedOrSkippedWeight: state.completedOrSkippedWeight + BREATH_WEIGHT,
      ghostPresence: NO_GHOSTS,
    },
    nowMs,
  );
}

/**
 * PLACEHOLDER for task 3.8 and 3.9: `skip` ends the Move at any step, credits
 * its whole Weight and goes to the next intro card (or to Breath). Replaced
 * by the real per-move sub-machine.
 */
function skipMovePlaceholder(state: SessionState, nowMs: number): SessionState {
  const item = ROUTINE[state.routineIndex];
  if (item === undefined || state.activeMove === undefined) return state;
  const credited = { ...state, completedOrSkippedWeight: state.completedOrSkippedWeight + item.weight };
  const next = state.routineIndex + 1;
  return next >= ROUTINE.length ? enterBreath(credited, nowMs) : enterMove(credited, next, nowMs);
}

const shiftOpt = (value: number | undefined, byMs: number): number | undefined =>
  value === undefined ? undefined : value + byMs;

/** Move every pending deadline later by `byMs` (D27). */
function shiftTime(state: SessionState, byMs: number): SessionState {
  if (!Number.isFinite(byMs) || byMs <= 0) return state;
  const move = state.activeMove;
  return {
    ...state,
    calibrationRetryAtMs: shiftOpt(state.calibrationRetryAtMs, byMs),
    breathDeadlineMs: shiftOpt(state.breathDeadlineMs, byMs),
    activeMove:
      move === undefined
        ? undefined
        : {
            ...move,
            introDeadlineMs: shiftOpt(move.introDeadlineMs, byMs),
            getReadyDeadlineMs: shiftOpt(move.getReadyDeadlineMs, byMs),
            noProgressDeadlineMs: shiftOpt(move.noProgressDeadlineMs, byMs),
            autoSkipDeadlineMs: shiftOpt(move.autoSkipDeadlineMs, byMs),
          },
  };
}

function isCameraStep(state: SessionState): boolean {
  return (
    state.phase === 'cameraSetup' || state.phase === 'framing' || state.phase === 'calibrating'
  );
}

function isMovePhase(state: SessionState): boolean {
  return state.phase === 'kalari' || state.phase === 'yoga';
}

/** One timed transition at most per tick (D14). */
function onTick(state: SessionState, nowMs: number): SessionState {
  if (
    state.phase === 'calibrating' &&
    state.calibrationRetryAtMs !== undefined &&
    nowMs >= state.calibrationRetryAtMs
  ) {
    return { ...state, calibrationRetryAtMs: undefined };
  }
  if (
    state.phase === 'breath' &&
    state.breathDeadlineMs !== undefined &&
    nowMs >= state.breathDeadlineMs
  ) {
    return enterDawn(state, nowMs);
  }
  return state;
}

/** Apply one input. An input that does not fit the state is ignored (D1). */
export function dispatch(state: SessionState, input: SessionInput, nowMs: number): SessionState {
  if (!Number.isFinite(nowMs)) return state;

  if (
    GUARDED_INPUTS.has(input.kind) &&
    state.guardUntilMs !== undefined &&
    nowMs < state.guardUntilMs
  ) {
    return state;
  }

  switch (input.kind) {
    case 'tick':
      return onTick(state, nowMs);

    case 'shiftTime':
      return shiftTime(state, input.byMs);

    case 'startSession':
      return state.phase === 'title'
        ? enter(state, { phase: 'notice', stoppedNotice: false }, nowMs)
        : state;

    case 'acknowledgeNotice':
      return state.phase === 'notice' ? enter(state, { phase: 'modeChoice' }, nowMs) : state;

    case 'chooseMode':
      if (input.mode === 'camera') {
        return state.phase === 'modeChoice'
          ? enter(state, { phase: 'cameraSetup', mode: 'camera', offerKeyboardReason: undefined }, nowMs)
          : state;
      }
      // "Play with keyboard" is offered on the mode choice and on the three camera screens.
      return state.phase === 'modeChoice' || isCameraStep(state)
        ? startRoutine(state, 'keyboard', nowMs)
        : state;

    case 'cameraReady':
      return state.phase === 'cameraSetup' ? enter(state, { phase: 'framing' }, nowMs) : state;

    case 'cameraFailed':
      return isCameraStep(state) ? toModeChoice(state, input.reason, nowMs) : state;

    case 'cameraLost':
      // Mid-Move camera loss belongs to task 3.8; before the routine it returns to the mode choice.
      return isCameraStep(state) ? toModeChoice(state, 'camera-lost', nowMs) : state;

    case 'bodyInView':
      return state.phase === 'framing' ? enter(state, { phase: 'calibrating' }, nowMs) : state;

    case 'calibrationOk':
      return state.phase === 'calibrating' && state.calibrationRetryAtMs === undefined
        ? startRoutine(state, 'camera', nowMs)
        : state;

    case 'calibrationFailed': {
      if (state.phase !== 'calibrating' || state.calibrationRetryAtMs !== undefined) return state;
      const failCount = state.failCount + 1;
      if (shouldOfferKeyboard(failCount)) {
        return toModeChoice(state, 'calibration-failed', nowMs);
      }
      return { ...state, failCount, calibrationRetryAtMs: nowMs + CALIBRATION_RETRY_MS };
    }

    case 'skip':
      if (isMovePhase(state)) return skipMovePlaceholder(state, nowMs);
      return state.phase === 'breath' ? enterDawn(state, nowMs) : state;

    case 'continueToTitle':
      return state.phase === 'dawn' ? enter(createInitialState(state.streak), {}, nowMs) : state;

    default:
      // Inputs owned by tasks 3.8, 3.9 and 3.17 are ignored for now.
      return state;
  }
}
