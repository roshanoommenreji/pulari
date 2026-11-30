import type { GuidanceKind, MoveId, Side } from '../detector';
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
import { BREATH_WEIGHT, ROUTINE, targetsFor } from './routine';
import type { RoutineItem } from './routine';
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
 * Task 3.9: reps, holds, sides, Gentler effects, Support_Aid, Weight credit
 * and ghosts.
 * Task 3.17: `stop`.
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
    cameraStoppedNotice: false,
    setupHints: [],
  };
}

/** A Move that has just shown its intro card. */
export function createActiveMove(moveId: MoveId, nowMs: number): ActiveMoveState {
  return {
    moveId,
    subState: 'intro',
    // A sided Move always asks for the left side first (R7.4).
    side: (ROUTINE.find((r) => r.moveId === moveId)?.sides.length ?? 0) > 0 ? 'left' : undefined,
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
    activeHints: [],
    creditedWeight: 0,
    outcome: undefined,
  };
}

/** A screen or Move change: the state changes and the Input_Guard starts. */
function enter(state: SessionState, patch: Partial<SessionState>, nowMs: number): SessionState {
  const next = { ...state, ...patch, guardUntilMs: nowMs + INPUT_GUARD_MS };
  // Setup hints live only in framing and calibrating (R5.6, D64).
  return next.phase === 'framing' || next.phase === 'calibrating' ? next : { ...next, setupHints: [] };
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
      cameraStoppedNotice: false,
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
    {
      phase: 'breath',
      activeMove: undefined,
      cameraStoppedNotice: false,
      breathDeadlineMs: nowMs + BREATH_MS,
    },
    nowMs,
  );
}

function enterDawn(state: SessionState, nowMs: number): SessionState {
  return enter(
    state,
    {
      phase: 'dawn',
      cameraStoppedNotice: false,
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
 * Add the Weight of the active Move up to `fraction` (0..1) of its total.
 * Only ever adds. At 1 the Move's whole Weight is in, and since every Weight
 * and every finished Move is a whole number the sum is rounded to remove
 * float drift from the partial credits.
 */
function creditMove(state: SessionState, fraction: number): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (move === undefined || item === undefined) return state;
  const full = fraction >= 1;
  const target = full ? item.weight : item.weight * Math.max(0, fraction);
  if (target <= move.creditedWeight) return state;
  const sum = state.completedOrSkippedWeight + (target - move.creditedWeight);
  return {
    ...withMove(state, { creditedWeight: target }),
    completedOrSkippedWeight: Math.max(state.completedOrSkippedWeight, full ? Math.round(sum) : sum),
  };
}

/** Credit the rest of the Move's Weight and go to the next intro card (or Breath). */
function finishMove(state: SessionState, nowMs: number): SessionState {
  if (state.activeMove === undefined || ROUTINE[state.routineIndex] === undefined) return state;
  const credited = creditMove(state, 1);
  const next = state.routineIndex + 1;
  return next >= ROUTINE.length ? enterBreath(credited, nowMs) : enterMove(credited, next, nowMs);
}

/**
 * Skip, and Auto_Skip (the same transition): the Move ends at any step, the
 * rest of its Weight is credited (what a rep or a first hold side already
 * gave is not added twice), nothing is penalised, ghosts stay as they are, and
 * the next intro card (or Breath) follows at once.
 */
function skipMove(state: SessionState, nowMs: number): SessionState {
  return finishMove(state, nowMs);
}

// ------------------------------------------------------------ Reps and holds

/** Sub-states in which reps and holds are accepted. */
function isPlayable(state: SessionState): boolean {
  const sub = state.activeMove?.subState;
  return isMovePhase(state) && (sub === 'playing' || sub === 'hinted' || sub === 'offer');
}

const GHOSTS_PER_REP = 0.05;
const GHOSTS_PER_FILL = 0.1;

function lowerGhosts(ghosts: ReadonlyArray<number>, amount: number, only?: number): ReadonlyArray<number> {
  return ghosts.map((g, i) => (only === undefined || only === i ? Math.max(0, g - amount) : g));
}

/** Rep units that count toward the target: raw counts limited by the per-side or total cap. */
function repUnits(move: ActiveMoveState, perSide: number | undefined, total: number): number {
  return perSide === undefined
    ? Math.min(move.leftCount, total)
    : Math.min(move.leftCount, perSide) + Math.min(move.rightCount, perSide);
}

/**
 * After the counts or the targets changed: prompted side, Weight credit, and
 * completion when every side has reached its cap.
 */
function settleReps(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (move === undefined || item === undefined || item.kind !== 'reps') return state;
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind !== 'reps') return state;
  const units = repUnits(move, t.perSideReps, t.totalReps);
  const sided = t.perSideReps !== undefined;
  const side: Side | undefined = !sided
    ? undefined
    : Math.min(move.leftCount, t.perSideReps ?? 0) < (t.perSideReps ?? 0)
      ? 'left'
      : 'right';
  const credited = creditMove(withMove(state, { side }), units / t.totalReps);
  return units >= t.totalReps ? finishMove(credited, nowMs) : credited;
}

function onRepProgress(
  state: SessionState,
  input: Extract<SessionInput, { kind: 'repProgress' }>,
  nowMs: number,
): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (!isPlayable(state) || move === undefined || item === undefined || item.kind !== 'reps') return state;
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind !== 'reps') return state;
  const sided = t.perSideReps !== undefined;
  // A sided rep without a side counts for the prompted side.
  const side: Side = sided ? (input.side ?? move.side ?? 'left') : 'left';
  const prev = side === 'right' ? move.rightCount : move.leftCount;
  const reported = sided ? input.sideCount : input.totalCount;
  const raw = reported !== undefined && Number.isInteger(reported) ? reported : prev + 1;
  if (raw <= prev) return state;

  const before = repUnits(move, t.perSideReps, t.totalReps);
  const counted = withMove(state, side === 'right' ? { rightCount: raw } : { leftCount: raw });
  const after = repUnits(counted.activeMove ?? move, t.perSideReps, t.totalReps);

  let next = counted;
  if (state.phase === 'kalari') {
    let ghosts = next.ghostPresence;
    let count = next.kalariRepCount;
    for (let i = before; i < after; i += 1) {
      ghosts = lowerGhosts(ghosts, GHOSTS_PER_REP, count % ghosts.length);
      count += 1;
    }
    next = { ...next, ghostPresence: ghosts, kalariRepCount: count };
  }
  // The raw count is shown even when it is over the cap, and then it is not progress.
  const progressed = onProgress(next, nowMs);
  return settleReps(progressed, nowMs);
}

/** The side a hold event is about, or undefined when it is not the prompted side. */
function holdSideFor(item: RoutineItem, move: ActiveMoveState, side: Side | undefined): Side | 'none' | undefined {
  if (item.sides.length === 0) return 'none';
  const prompted = move.side ?? 'left';
  return side === undefined || side === prompted ? prompted : undefined;
}

/** Yoga: lower every ghost by 0.1 times the rise of the fill above its high-water mark. */
function riseGhostsForFill(state: SessionState, fill: number): SessionState {
  const move = state.activeMove;
  if (move === undefined) return state;
  const rise = Math.max(0, Math.min(1, fill) - move.ghostFillHighWater);
  if (rise === 0) return state;
  const marked = withMove(state, { ghostFillHighWater: move.ghostFillHighWater + rise });
  return state.phase === 'yoga'
    ? { ...marked, ghostPresence: lowerGhosts(state.ghostPresence, GHOSTS_PER_FILL * rise) }
    : marked;
}

/**
 * A hold side is complete. A first side of two credits half the Weight and
 * asks for the right side; the last side finishes the Move.
 */
function completeHoldSide(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (move === undefined || item === undefined || item.kind !== 'hold') return state;
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind !== 'hold') return state;
  const filled = riseGhostsForFill(state, 1);
  const done = (filled.activeMove?.creditedSides ?? move.creditedSides) + 1;
  if (done >= t.holds) return finishMove(withMove(filled, { creditedSides: done }), nowMs);
  const credited = creditMove(
    withMove(filled, {
      creditedSides: done,
      side: 'right',
      holdBaseMs: 0,
      ghostFillHighWater: 0,
    }),
    done / t.holds,
  );
  return onProgress(credited, nowMs);
}

function onHoldProgress(
  state: SessionState,
  input: Extract<SessionInput, { kind: 'holdProgress' }>,
  nowMs: number,
): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (!isPlayable(state) || move === undefined || item === undefined || item.kind !== 'hold') return state;
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind !== 'hold') return state;
  const key = holdSideFor(item, move, input.side);
  if (key === undefined || !Number.isFinite(input.holdMs) || input.holdMs < 0) return state;

  const previous = move.heldMsBySide[key] ?? 0;
  const raw = move.holdBaseMs + input.holdMs;
  // A lower total is just the new total; a break arrives as `holdBroken`.
  const total = raw;
  const updated = withMove(state, {
    heldMsBySide: { ...move.heldMsBySide, [key]: total },
  });
  const filled = riseGhostsForFill(updated, total / t.targetMs);
  if (total >= t.targetMs) return completeHoldSide(filled, nowMs);
  return total > previous ? onProgress(filled, nowMs) : filled;
}

/**
 * The hold broke: the shown fill and `holdBaseMs` go back to zero for the
 * prompted side. Credit, sun and ghosts stay, no text, and the 45 s timer is
 * not restarted (a break is not progress).
 */
function onHoldBroken(
  state: SessionState,
  input: Extract<SessionInput, { kind: 'holdBroken' }>,
): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (!isPlayable(state) || move === undefined || item === undefined || item.kind !== 'hold') return state;
  const key = holdSideFor(item, move, input.side);
  if (key === undefined) return state;
  if (move.holdBaseMs === 0 && (move.heldMsBySide[key] ?? 0) === 0) return state;
  return withMove(state, {
    holdBaseMs: 0,
    heldMsBySide: { ...move.heldMsBySide, [key]: 0 },
  });
}

function onHoldDone(
  state: SessionState,
  input: Extract<SessionInput, { kind: 'holdDone' }>,
  nowMs: number,
): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (!isPlayable(state) || move === undefined || item === undefined || item.kind !== 'hold') return state;
  // A finished side, or the right side before the left one, is ignored (D16, R7.9).
  if (holdSideFor(item, move, input.side) === undefined) return state;
  return completeHoldSide(state, nowMs);
}

/**
 * The targets changed (Gentler) or the hold must restart (Support_Aid): keep
 * the held time as `holdBaseMs`, and complete what the new target already
 * allows. Reps keep their counts.
 */
function settleAfterChange(state: SessionState, nowMs: number): SessionState {
  const move = state.activeMove;
  const item = ROUTINE[state.routineIndex];
  if (!isMovePhase(state) || move === undefined || item === undefined) return state;
  if (item.kind === 'reps') return settleReps(state, nowMs);
  const t = targetsFor(item.moveId, state.gentler);
  if (t.kind !== 'hold') return state;
  const key = item.sides.length === 0 ? 'none' : (move.side ?? 'left');
  const total = move.heldMsBySide[key] ?? 0;
  const kept = withMove(state, { holdBaseMs: total });
  return isPlayable(state) && total >= t.targetMs && total > 0 ? completeHoldSide(kept, nowMs) : kept;
}

/** The chair or wall toggle exists for the two balance Moves only (R8.8, R8.9). */
function onSetSupportAid(state: SessionState, on: boolean, nowMs: number): SessionState {
  const item = ROUTINE[state.routineIndex];
  if (!isMovePhase(state) || state.activeMove === undefined || item?.balance !== true) return state;
  if (state.supportAid === on) return state;
  return settleAfterChange({ ...state, supportAid: on }, nowMs);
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
  const restarted = move.subState === 'offer' ? onProgress(next, nowMs) : next;
  // Counts and held time are kept; a Move the new target already allows completes.
  return settleAfterChange(restarted, nowMs);
}

/** A guidance event. Only gating kinds touch the timers (D26). */
function onHintShown(state: SessionState, guidance: GuidanceKind, nowMs: number): SessionState {
  if (isSetupHintPhase(state)) {
    return state.setupHints.includes(guidance)
      ? state
      : { ...state, setupHints: [...state.setupHints, guidance] };
  }
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined) return state;
  // Every kind is remembered for the view model; only gating kinds touch the timers.
  const known = move.activeHints.includes(guidance);
  const noted = known ? state : withMove(state, { activeHints: [...move.activeHints, guidance] });
  if (!GATING_KINDS.has(guidance) || move.activeGating.includes(guidance)) return noted;
  const activeGating = [...move.activeGating, guidance];
  switch (move.subState) {
    case 'playing':
      return withMove(noted, { subState: 'hinted', activeGating, gatedSinceMs: nowMs });
    case 'offer':
      // The countdown is withdrawn and the 45 s timer restarts (stopped while gated).
      return withMove(noted, {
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
      return withMove(noted, { activeGating });
    default:
      return noted;
  }
}

function onHintCleared(state: SessionState, guidance: GuidanceKind, nowMs: number): SessionState {
  if (isSetupHintPhase(state)) {
    return state.setupHints.includes(guidance)
      ? { ...state, setupHints: state.setupHints.filter((g) => g !== guidance) }
      : state;
  }
  const move = state.activeMove;
  if (!isMovePhase(state) || move === undefined) return state;
  const activeHints = move.activeHints.filter((g) => g !== guidance);
  if (!move.activeGating.includes(guidance)) {
    return activeHints.length === move.activeHints.length ? state : withMove(state, { activeHints });
  }
  const activeGating = move.activeGating.filter((g) => g !== guidance);
  const noted = withMove(state, { activeHints });
  if (activeGating.length === 0 && move.subState === 'hinted') {
    return resumeFromGating(noted, activeGating, nowMs);
  }
  return withMove(noted, { activeGating });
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
  const keyboard: SessionState = { ...state, mode: 'keyboard', cameraStoppedNotice: true };
  switch (move.subState) {
    case 'getReady':
    case 'recalibrating':
      return enterPlaying(withMove(keyboard, { activeGating: [], activeHints: [] }), nowMs);
    case 'hinted':
      return withMove(resumeFromGating(keyboard, [], nowMs), { activeHints: [] });
    default:
      return withMove(keyboard, { activeGating: [], activeHints: [] });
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

function isSetupHintPhase(state: SessionState): boolean {
  return state.phase === 'framing' || state.phase === 'calibrating';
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
      return onRepProgress(state, input, nowMs);

    case 'holdProgress':
      return onHoldProgress(state, input, nowMs);

    case 'holdDone':
      return onHoldDone(state, input, nowMs);

    case 'holdBroken':
      return onHoldBroken(state, input);

    case 'setSupportAid':
      return onSetSupportAid(state, input.on, nowMs);

    case 'hintShown':
      return onHintShown(state, input.guidance, nowMs);

    case 'hintCleared':
      return onHintCleared(state, input.guidance, nowMs);

    case 'setGentler':
      return onSetGentler(state, nowMs);

    case 'bodyInView':
      // The body is in view only when no gating guidance is active (R5.4, R5.7, D11, D64).
      return state.phase === 'framing' && !state.setupHints.some((g) => GATING_KINDS.has(g))
        ? enter(state, { phase: 'calibrating' }, nowMs)
        : state;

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

    case 'stop':
      // Valid on every Stop_Screen (R27.3), ignored on title and dawn (R27.2). Not
      // guarded (R27.4, D57). Same reset as Continue; the stored streak is not touched
      // and nothing is recorded (R27.5, R27.8). The controller stops the Pose_Source when
      // a dispatch takes the phase from a non-title phase to `title` with `stoppedNotice`
      // true (task 5.7, D58); the machine itself has no side effects.
      return state.phase === 'title' || state.phase === 'dawn'
        ? state
        : enter({ ...createInitialState(state.streak), stoppedNotice: true }, {}, nowMs);

    default:
      return state;
  }
}
