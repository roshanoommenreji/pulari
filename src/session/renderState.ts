import type { GuidanceKind, MoveId, Side } from '../detector';
import { BREATH_MS } from './constants';
import { sunProgress } from './progress';
import { ROUTINE, routineItemFor, targetsFor } from './routine';
import type { RoutineItem } from './routine';
import { HINT_CAMERA_STOPPED, HINT_LAST_POSITION, HINT_TEXTS, INTRO_TEXTS } from './texts';
import type {
  ActiveMoveState,
  OfferKeyboardReason,
  SessionMode,
  SessionPhase,
  SessionState,
} from './types';

/**
 * The one object the Phaser scene and the HTML overlay both read. Pure data:
 * `toRenderState` has no clock of its own, the caller passes `nowMs`.
 */

export type RenderScreen =
  | 'title'
  | 'notice'
  | 'modeChoice'
  | 'cameraSetup'
  | 'framing'
  | 'calibrating'
  | 'move'
  | 'breath'
  | 'dawn';

export type GhostId = 'yakshi' | 'odiyan' | 'chathan';

export interface GhostState {
  readonly id: GhostId;
  /** 1 (full night) to 0 (fled). */
  readonly presence: number;
}

export interface StoryState {
  /** Sun height, 0..1. */
  readonly sunHeight: number;
  readonly ghosts: ReadonlyArray<GhostState>;
  readonly phase: 'kalari' | 'yoga' | 'breath' | 'dawn';
}

/**
 * Hints: the five detector guidance kinds, plus two derived from the state
 * (R11.4, R4.12). There are no side hints: the side prompt line is the only
 * side text (R7.5, R7.12, R12.8, D69).
 */
export type HintKind = GuidanceKind | 'last-position' | 'camera-stopped';

export interface RenderHint {
  readonly kind: HintKind;
  readonly text: string;
}

export type MoveRenderSubState =
  | 'intro'
  | 'getReady'
  | 'recalibrating'
  | 'playing'
  | 'hinted'
  | 'offer';

export interface MoveRender {
  readonly moveId: MoveId;
  /** For example "Gaja vadivu (elephant squat)". */
  readonly displayName: string;
  /** 0-based routine index and the number of Moves. */
  readonly position: { readonly index: number; readonly of: number };
  readonly subState: MoveRenderSubState;
  /** The side being asked for. */
  readonly side: Side | undefined;
  /** 0..1 */
  readonly progressFraction: number;
  readonly reps:
    | {
        readonly done: number;
        readonly target: number;
        /** Raw counts for display; `cap` is the per-side target. */
        readonly perSide?: { readonly left: number; readonly right: number; readonly cap: number };
      }
    | undefined;
  /** Held time of the current side (hold base plus detector time) against its target. */
  readonly hold: { readonly heldMs: number; readonly targetMs: number } | undefined;
  /** Whole seconds, rounded up. */
  readonly introCountdownS: number | undefined;
  readonly getReadyCountdownS: number | undefined;
  /** Only in 'offer'. */
  readonly movingOnCountdownS: number | undefined;
  /** True only for the two balance holds. */
  readonly showSupportToggle: boolean;
}

export interface RenderState {
  readonly screen: RenderScreen;
  readonly mode: SessionMode | undefined;
  readonly story: StoryState;
  readonly gentler: boolean;
  readonly supportAid: boolean;
  readonly move: MoveRender | undefined;
  readonly hint: RenderHint | undefined;
  readonly offerKeyboard: { readonly reason: OfferKeyboardReason } | undefined;
  readonly breath: { readonly remainingS: number; readonly progressFraction: number } | undefined;
  readonly streak: { readonly days: number } | undefined;
  /** True on every Stop_Screen (notice to breath), false on title and dawn. */
  readonly stopVisible: boolean;
  /** Title only: show REST_WELL. */
  readonly stoppedNotice: boolean;
}

/** Guidance priority, R14.10 (D28): the first active kind in this order is shown. */
export const HINT_PRIORITY: ReadonlyArray<GuidanceKind> = Object.freeze([
  'body-not-in-view',
  'too-close',
  'low-visibility',
  'keep-feet-grounded',
  'foot-near-knee',
] as const);

/** The guidance kinds that may show on the Skip_Offer (R24.21); camera-stopped is the third allowed hint. */
const OFFER_GUIDANCE: ReadonlyArray<GuidanceKind> = Object.freeze(['keep-feet-grounded', 'foot-near-knee'] as const);

const GHOST_IDS: ReadonlyArray<GhostId> = Object.freeze(['yakshi', 'odiyan', 'chathan'] as const);

const clamp01 = (n: number): number => (!Number.isFinite(n) || n <= 0 ? 0 : n >= 1 ? 1 : n);

/** Whole seconds left until a deadline, rounded up, never below 0. */
function secondsLeft(deadlineMs: number | undefined, nowMs: number): number | undefined {
  if (deadlineMs === undefined) return undefined;
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

function screenFor(phase: SessionPhase): RenderScreen {
  return phase === 'kalari' || phase === 'yoga' ? 'move' : phase;
}

/**
 * The faintest a ghost is published before the dawn (haunted-story Requirement 4.8, decision S3):
 * no ghost dissolves during the routine. The machine's own `ghostPresence` is untouched.
 */
export const GHOST_PRESENCE_FLOOR = 0.3;

/** The named presentation clamp: 0..1, and never under the floor. Dawn alone publishes 0. */
function floorPresence(presence: number): number {
  return Math.max(GHOST_PRESENCE_FLOOR, clamp01(presence));
}

function storyFor(state: SessionState): StoryState {
  const phase: StoryState['phase'] =
    state.phase === 'kalari' || state.phase === 'yoga' || state.phase === 'breath' || state.phase === 'dawn'
      ? state.phase
      : 'kalari'; // before the routine starts the night is still full
  const atDawn = state.phase === 'dawn';
  const ghosts = GHOST_IDS.map((id, i) => ({
    id,
    presence: atDawn ? 0 : floorPresence(state.ghostPresence[i] ?? 1),
  }));
  return { sunHeight: sunProgress(state), ghosts, phase };
}

function repsFor(move: ActiveMoveState, gentler: boolean): MoveRender['reps'] {
  const t = targetsFor(move.moveId, gentler);
  if (t.kind !== 'reps') return undefined;
  const cap = t.perSideReps;
  if (cap === undefined) {
    return { done: Math.min(move.leftCount, t.totalReps), target: t.totalReps };
  }
  const done = Math.min(move.leftCount, cap) + Math.min(move.rightCount, cap);
  return {
    done: Math.min(done, t.totalReps),
    target: t.totalReps,
    perSide: { left: move.leftCount, right: move.rightCount, cap },
  };
}

function holdFor(move: ActiveMoveState, item: RoutineItem, gentler: boolean): MoveRender['hold'] {
  const t = targetsFor(move.moveId, gentler);
  if (t.kind !== 'hold') return undefined;
  const key: Side | 'none' = item.sides.length === 0 ? 'none' : (move.side ?? 'left');
  const heldMs = Math.max(0, move.heldMsBySide[key] ?? 0);
  return { heldMs, targetMs: t.targetMs };
}

function progressFor(
  move: ActiveMoveState,
  reps: MoveRender['reps'],
  hold: MoveRender['hold'],
  holds: number,
): number {
  if (move.outcome !== undefined) return 1;
  if (reps !== undefined) return reps.target > 0 ? clamp01(reps.done / reps.target) : 0;
  if (hold !== undefined && holds > 0) {
    const fill = hold.targetMs > 0 ? clamp01(hold.heldMs / hold.targetMs) : 0;
    return clamp01((move.creditedSides + fill) / holds);
  }
  return 0;
}

/** The first active guidance kind in the D28 priority order. */
function guidanceHint(active: ReadonlyArray<GuidanceKind>): RenderHint | undefined {
  for (const kind of HINT_PRIORITY) {
    if (active.includes(kind)) return { kind, text: HINT_TEXTS[kind] };
  }
  return undefined;
}

/**
 * The hint to show on a Move step. A detector guidance wins, by the fixed
 * priority order. Then the camera-stopped hint, then the soft hint after the
 * previous-profile fallback. No side hint exists (D69).
 */
function hintFor(move: ActiveMoveState, cameraStopped: boolean): RenderHint | undefined {
  // The Skip_Offer shows only these hints, and the first active allowed guidance
  // wins, so an unlisted guidance never hides a safety hint (R24.21, D77).
  const guidance = guidanceHint(
    move.subState === 'offer' ? move.activeHints.filter((k) => OFFER_GUIDANCE.includes(k)) : move.activeHints,
  );
  if (guidance !== undefined) return guidance;
  // A hint shown for a reason stays until the next Move (R4.12, D63).
  if (cameraStopped) return { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED };
  // "Last position" comes back when the offer ends (R24.21).
  const running = move.subState === 'playing' || move.subState === 'hinted';
  if (!running) return undefined;
  return move.usedPreviousProfile ? { kind: 'last-position', text: HINT_LAST_POSITION } : undefined;
}

function moveRenderFor(
  state: SessionState,
  move: ActiveMoveState,
  nowMs: number,
): MoveRender {
  const item = routineItemFor(move.moveId);
  const reps = repsFor(move, state.gentler);
  const hold = holdFor(move, item, state.gentler);
  const holds = item.normal.kind === 'hold' ? item.normal.holds : 0;
  // 'done' is never at rest: the machine goes straight to the next Move.
  const subState: MoveRenderSubState = move.subState === 'done' ? 'playing' : move.subState;
  return {
    moveId: move.moveId,
    displayName: INTRO_TEXTS[move.moveId].displayName,
    position: { index: state.routineIndex, of: ROUTINE.length },
    subState,
    side: move.side,
    progressFraction: progressFor(move, reps, hold, holds),
    reps,
    hold,
    introCountdownS: subState === 'intro' ? secondsLeft(move.introDeadlineMs, nowMs) : undefined,
    getReadyCountdownS: subState === 'getReady' ? secondsLeft(move.getReadyDeadlineMs, nowMs) : undefined,
    movingOnCountdownS: subState === 'offer' ? secondsLeft(move.autoSkipDeadlineMs, nowMs) : undefined,
    showSupportToggle: item.balance,
  };
}

const STOP_SCREENS: ReadonlySet<RenderScreen> = new Set<RenderScreen>([
  'notice',
  'modeChoice',
  'cameraSetup',
  'framing',
  'calibrating',
  'move',
  'breath',
]);

/** Pure: the same state and `nowMs` always give an equal result. */
export function toRenderState(state: SessionState, nowMs: number): RenderState {
  const screen = screenFor(state.phase);
  const activeMove = screen === 'move' ? state.activeMove : undefined;
  const move = activeMove === undefined ? undefined : moveRenderFor(state, activeMove, nowMs);
  const hint =
    activeMove !== undefined
      ? hintFor(activeMove, state.cameraStoppedNotice)
      : screen === 'framing' || screen === 'calibrating'
        ? guidanceHint(state.setupHints)
        : undefined;

  const breathLeftMs =
    state.phase === 'breath' && state.breathDeadlineMs !== undefined
      ? Math.max(0, state.breathDeadlineMs - nowMs)
      : undefined;

  return {
    screen,
    mode: state.mode,
    story: storyFor(state),
    gentler: state.gentler,
    supportAid: state.supportAid,
    move,
    hint,
    offerKeyboard:
      state.phase === 'modeChoice' && state.offerKeyboardReason !== undefined
        ? { reason: state.offerKeyboardReason }
        : undefined,
    breath:
      breathLeftMs === undefined
        ? undefined
        : {
            remainingS: Math.ceil(breathLeftMs / 1000),
            progressFraction: clamp01(1 - breathLeftMs / BREATH_MS),
          },
    streak:
      state.phase === 'dawn' && state.streak !== undefined ? { days: state.streak.currentStreak } : undefined,
    stopVisible: STOP_SCREENS.has(screen),
    stoppedNotice: state.phase === 'title' && state.stoppedNotice,
  };
}
