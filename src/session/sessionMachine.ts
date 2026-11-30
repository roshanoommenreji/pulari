import type { GuidanceKind, MoveId } from '../detector';
import { shouldOfferKeyboard } from './calibrationPolicy';
import {
  AUTO_SKIP_MS,
  BREATH_MS,
  CALIBRATION_RETRY_MS,
  GATING_KINDS,
  GET_READY_MS,
  INPUT_GUARD_MS,
  INTRO_AUTO_MS,
  MAX_RECALIBRATION_ATTEMPTS,
  NO_PROGRESS_MS,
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
 * Task 3.8: the per-move sub-machine (intro, get-ready, recalibrating,
 * playing, hinted, offer) with its timers, gating pause, camera loss and Skip.
 * Left for later tasks: reps, holds, sides, Gentler effects, Support_Aid,
 * credit and ghosts (3.9) and `stop` (3.17).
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
    usedPreviousProfile: false,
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

/** Patch the active Move (no change when there is none). */
function withMove(state: SessionState, patch: Partial<ActiveMoveState>): SessionState {
  return state.activeMove === undefined
    ? state
    : { ...state, activeMove: { ...state.activeMove, ...patch } };
}

/**
 * Skip, and Auto_Skip (the same transition): the Move ends at any step, its
 * whole Weight is credited (the remainder rule for partly credited holds
 * arrives with task 3.9), nothing is penalised, and the next intro card (or
 * Breath) follows at once.
 */
function skipMove(state: SessionState, nowMs: number): SessionState {
  const item = ROUTINE[state.routineIndex];
  if (item === undefined || state.activeMove === undefined) return state;
  const credited = { ...state, completedOrSkippedWeight: state.completedOrSkippedWeight + item.weight };
  const next = state.routineIndex + 1;
  return next >= ROUTINE.length ? enterBreath(credited, nowMs) : enterMove(credited, next, nowMs);
}

const shiftOpt = (value: number | undefined, byMs: number): number | undefined =>
  value === undefined ? undefined : value + byMs;

/**
 * Start playing. The 45 s timer starts now, unless a gating guidance is
 * already active (D24): then the Move starts hinted, with the timer stopped.
 */
function enterPlaying(state: SessionState, nowMs: number, patch: Partial<ActiveMoveState> = {}): SessionState {
  const move = state.activeMove;
  if (move === undefined) return state;
  const gated = move.activeGating.length > 0;
  return withMove(state, {
    ...patch,
    subState: gated ? 'hinted' : 'playing',
    introDeadlineMs: undefined,
    getReadyDeadlineMs: undefined,
    autoSkipDeadlineMs: undefined,
    noProgressDeadlineMs: nowMs + NO_PROGRESS_MS,
    gatedSinceMs: gated ? nowMs : undefined,
  });
}

/** Leave the intro card: camera mode gets ready and recalibrates, keyboard mode plays. */
function leaveIntro(state: SessionState, nowMs: number): SessionState {
  if (state.mode === 'camera') {
    return withMove(state, {
      subState: 'getReady',
      introDeadlineMs: undefined,
      getReadyDeadlineMs: nowMs + GET_READY_MS,
    });
  }
  return enterPlaying(state, nowMs);
}

/** Any progress event: restart the 45 s timer and cancel a shown offer (R10.10). */
function onProgress(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined) return state;
  switch (move.subState) {
    case 'playing':
      return withMove(state, { noProgressDeadlineMs: nowMs + NO_PROGRESS_MS });
    case 'offer':
      return withMove(state, {
        subState: 'playing',
        autoSkipDeadlineMs: undefined,
        noProgressDeadlineMs: nowMs + NO_PROGRESS_MS,
      });
    case 'hinted':
      // Timers stay paused; the paused clock restarts from this moment.
      return withMove(state, { noProgressDeadlineMs: nowMs + NO_PROGRESS_MS, gatedSinceMs: nowMs });
    default:
      return state;
  }
}

/** Gentler during the offer cancels the countdown and restarts the 45 s timer (R10.12). */
function onSetGentler(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined || state.gentler) return state;
  const next = { ...state, gentler: true };
  return move.subState === 'offer' ? onProgress(next, nowMs) : next;
}

/** A guidance event. Only gating kinds touch the timers (D26). */
function onHintShown(state: SessionState, guidance: GuidanceKind, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined) return state;
  if (!GATING_KINDS.has(guidance) || move.activeGating.includes(guidance)) return state;
  const activeGating = [...move.activeGating, guidance];
  switch (move.subState) {
    case 'playing':
      return withMove(state, { subState: 'hinted', activeGating, gatedSinceMs: nowMs });
    case 'offer':
      // The countdown is withdrawn and the 45 s timer restarts (stopped while gated).
      return withMove(state, {
        subState: 'hinted',
        activeGating,
        autoSkipDeadlineMs: undefined,
        noProgressDeadlineMs: nowMs + NO_PROGRESS_MS,
        gatedSinceMs: nowMs,
      });
    case 'intro':
    case 'getReady':
    case 'recalibrating':
    case 'hinted':
      return withMove(state, { activeGating });
    default:
      return state;
  }
}

function onHintCleared(state: SessionState, guidance: GuidanceKind, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined || !move.activeGating.includes(guidance)) {
    return state;
  }
  const activeGating = move.activeGating.filter((g) => g !== guidance);
  if (activeGating.length === 0 && move.subState === 'hinted') {
    return resumeFromGating(state, activeGating, nowMs);
  }
  return withMove(state, { activeGating });
}

/** Back to playing; the 45 s deadline moves later by the time the guidance was active (R10.13). */
function resumeFromGating(
  state: SessionState,
  activeGating: ReadonlyArray<GuidanceKind>,
  nowMs: number,
): SessionState {
  const move = state.activeMove;
  if (move === undefined) return state;
  const gatedFor = move.gatedSinceMs === undefined ? 0 : Math.max(0, nowMs - move.gatedSinceMs);
  return withMove(state, {
    subState: 'playing',
    activeGating,
    gatedSinceMs: undefined,
    noProgressDeadlineMs: shiftOpt(move.noProgressDeadlineMs, gatedFor),
  });
}

function onRecalibrationOk(state: SessionState, nowMs: number): SessionState {
  return state.activeMove?.subState === 'recalibrating' && isMovePhase(state)
    ? enterPlaying(state, nowMs)
    : state;
}

/**
 * A failed per-move recalibration is silent and is not counted in `failCount`.
 * Under 3 attempts the Move returns to get-ready (D30); the third failure
 * starts the Move on the previous profile (R7, O1).
 */
function onRecalibrationFailed(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined || move.subState !== 'recalibrating') return state;
  const recalAttempt = move.recalAttempt + 1;
  if (recalAttempt < MAX_RECALIBRATION_ATTEMPTS) {
    return withMove(state, {
      subState: 'getReady',
      recalAttempt,
      getReadyDeadlineMs: nowMs + GET_READY_MS,
    });
  }
  return enterPlaying(state, nowMs, { recalAttempt, usedPreviousProfile: true });
}

/**
 * Camera lost during a Move: keyboard input from now on, counts and sun kept.
 * The camera steps (get-ready, recalibrating) are skipped, and no guidance
 * can be active any more.
 */
function onCameraLostInMove(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined || state.mode !== 'camera') return state;
  const keyboard: SessionState = { ...state, mode: 'keyboard' };
  switch (move.subState) {
    case 'getReady':
    case 'recalibrating':
      return enterPlaying(withMove(keyboard, { activeGating: [] }), nowMs);
    case 'hinted':
      return resumeFromGating(keyboard, [], nowMs);
    default:
      return withMove(keyboard, { activeGating: [] });
  }
}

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
            // Hidden time is not gated time.
            gatedSinceMs: shiftOpt(move.gatedSinceMs, byMs),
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
  const move = state.activeMove;
  if (isMovePhase(state) && move !== undefined) {
    const due = (deadline: number | undefined): boolean => deadline !== undefined && nowMs >= deadline;
    switch (move.subState) {
      case 'intro':
        return due(move.introDeadlineMs) ? leaveIntro(state, nowMs) : state;
      case 'getReady':
        return due(move.getReadyDeadlineMs)
          ? withMove(state, { subState: 'recalibrating', getReadyDeadlineMs: undefined })
          : state;
      case 'playing':
        return due(move.noProgressDeadlineMs)
          ? withMove(state, {
              subState: 'offer',
              noProgressDeadlineMs: undefined,
              autoSkipDeadlineMs: nowMs + AUTO_SKIP_MS,
            })
          : state;
      case 'offer':
        return due(move.autoSkipDeadlineMs) ? skipMove(state, nowMs) : state;
      default:
        return state;
    }
  }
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
      // Before the routine it returns to the mode choice; mid-Move it continues on the keyboard.
      return isCameraStep(state)
        ? toModeChoice(state, 'camera-lost', nowMs)
        : onCameraLostInMove(state, nowMs);

    case 'moveReady':
      return state.phase !== 'kalari' && state.phase !== 'yoga'
        ? state
        : state.activeMove?.subState === 'intro'
          ? leaveIntro(state, nowMs)
          : state;

    case 'recalibrationOk':
      return onRecalibrationOk(state, nowMs);

    case 'recalibrationFailed':
      return onRecalibrationFailed(state, nowMs);

    case 'repProgress':
    case 'holdProgress':
    case 'holdDone':
      // Counting, sides and completion arrive with task 3.9; here they only restart the timer.
      return onProgress(state, nowMs);

    case 'hintShown':
      return onHintShown(state, input.guidance, nowMs);

    case 'hintCleared':
      return onHintCleared(state, input.guidance, nowMs);

    case 'setGentler':
      return onSetGentler(state, nowMs);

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
      if (isMovePhase(state)) return skipMove(state, nowMs);
      return state.phase === 'breath' ? enterDawn(state, nowMs) : state;

    case 'continueToTitle':
      return state.phase === 'dawn' ? enter(createInitialState(state.streak), {}, nowMs) : state;

    default:
      // Inputs owned by tasks 3.8, 3.9 and 3.17 are ignored for now.
      return state;
  }
}
