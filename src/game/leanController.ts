/**
 * The Lean_In controller (haunted-story Requirement 5, design "Lean-in"): the stateful part that the
 * pure `leanIn.ts` leaves out. It holds the time since the last Progress_Event, the one-lean-per-move
 * flag and the 1.5 s ease-back, and it reads only RenderStates and a millisecond clock. No Phaser, no
 * DOM, no audio, no speech: the scene, the Audio_Engine and `boot.ts` read its view.
 *
 * How a Progress_Event is found (task 2.4). `sessionController` passes a `MoveCause` only on the
 * publish that leaves a move, so it cannot see a rep that does not finish the move. The controller
 * therefore derives progress from consecutive RenderStates of the same move: `reps.done` went up,
 * `hold.heldMs` went up (a held second), or `progressFraction` went up (which also covers a
 * hold-complete and a completed side, where `heldMs` starts again from 0). Each is exactly what the
 * machine publishes after a `repProgress`, `holdProgress` or `holdDone` input, in camera and in
 * keyboard mode alike. A change of target (Gentler, Support) that lowers the fraction is not progress.
 */
import type { MoveId } from '../detector';
import type { RenderState } from '../session/renderState';
import type { GhostName } from './assets/storyMath';
import { GHOST_GROUPS } from './ghostFates';
import type { EffectsLevel } from './effectsLevel';
import {
  BALANCE_HOLD_MOVES,
  LEAN_EASE_BACK_MS,
  LEAN_LAMP_FLICKER_MAX_PCT,
  LEAN_REST,
  LEAN_WAIT_MS,
  easeBackTo,
  leanIn,
} from './leanIn';
import type { LeanInPose } from './leanIn';

/** The longest gap between two updates that counts as time passing; a hidden tab or a stall counts as this much. */
export const LEAN_MAX_STEP_MS = 1000;
/** The lamp flicker changes on this tick, so at most 2 changes per second (R5.4). */
export const LAMP_TICK_MS = 500;

/** The ghost of a move, from `GHOST_GROUPS`. */
export function ghostOfMove(moveId: MoveId): GhostName | undefined {
  for (const g of ['yakshi', 'odiyan', 'chathan'] as const) {
    if (GHOST_GROUPS[g].includes(moveId)) return g;
  }
  return undefined;
}

export interface LeanView {
  /** The ghost that leans, or undefined when nothing leans (and `pose` is at rest). */
  readonly ghost: GhostName | undefined;
  /** The raw pose of `leanIn` / `easeBackTo`; the scene applies `leanPoseFor` to it. */
  readonly pose: LeanInPose;
}

export const NO_LEAN: LeanView = Object.freeze({ ghost: undefined, pose: LEAN_REST });

export interface LeanControllerOptions {
  /** The current effects level (the `still` level also stands for Reduced_Motion). */
  readonly effects: () => EffectsLevel;
  /** Called once per move, when the lean first becomes visible. `balanceHold` is true for Vrikshasana and Virabhadrasana II. */
  readonly onLeanBegin?: (ghost: GhostName, moveId: MoveId, balanceHold: boolean) => void;
}

interface Snapshot {
  readonly repsDone: number;
  readonly heldMs: number;
  readonly fraction: number;
}

function snapshotOf(state: RenderState): Snapshot | undefined {
  const m = state.move;
  if (m === undefined) return undefined;
  return { repsDone: m.reps?.done ?? 0, heldMs: m.hold?.heldMs ?? 0, fraction: m.progressFraction };
}

/** True when `next` shows progress over `prev` of the same move. */
function isProgress(prev: Snapshot, next: Snapshot): boolean {
  return next.repsDone > prev.repsDone || next.heldMs > prev.heldMs || next.fraction > prev.fraction + 1e-9;
}

export class LeanController {
  private readonly options: LeanControllerOptions;
  private lastNowMs: number | undefined;
  /** The move being tracked on a Lean_In_Step, or undefined. */
  private tracked: MoveId | undefined;
  private snapshot: Snapshot | undefined;
  private sinceMs = 0;
  /** The pose last shown, and the ghost it was for. */
  private shown: LeanView = NO_LEAN;
  private ease: { readonly ghost: GhostName; readonly from: LeanInPose; elapsedMs: number } | undefined;
  private readonly begun = new Set<MoveId>();

  constructor(options: LeanControllerOptions) {
    this.options = options;
  }

  /** Everything back to rest at once (Stop, Esc, a new session). No ease-back. */
  reset(): void {
    this.lastNowMs = undefined;
    this.tracked = undefined;
    this.snapshot = undefined;
    this.sinceMs = 0;
    this.shown = NO_LEAN;
    this.ease = undefined;
    this.begun.clear();
  }

  /** Call once per published RenderState. */
  update(state: RenderState, nowMs: number): LeanView {
    const dt = this.lastNowMs === undefined ? 0 : Math.min(LEAN_MAX_STEP_MS, Math.max(0, nowMs - this.lastNowMs));
    this.lastNowMs = nowMs;

    if (state.screen === 'title') {
      this.reset();
      this.lastNowMs = nowMs;
      return NO_LEAN;
    }

    const move = state.screen === 'move' ? state.move : undefined;
    const gated =
      move !== undefined &&
      state.mode !== undefined &&
      (move.subState === 'playing' || move.subState === 'hinted') &&
      ghostOfMove(move.moveId) !== undefined;
    const key = gated ? move.moveId : undefined;

    let progress = false;
    if (key !== this.tracked) {
      // A step that is not a Lean_In_Step, or another move: the ghost eases back and the wait starts again.
      this.startEase();
      this.tracked = key;
      this.sinceMs = 0;
      this.snapshot = gated ? snapshotOf(state) : undefined;
    } else if (gated) {
      const next = snapshotOf(state);
      if (next !== undefined && this.snapshot !== undefined && isProgress(this.snapshot, next)) progress = true;
      this.snapshot = next;
    }

    if (progress) {
      this.startEase();
      this.sinceMs = 0;
    } else if (gated) {
      this.sinceMs += dt;
    }

    const ease = this.ease;
    if (ease !== undefined) {
      ease.elapsedMs += dt;
      if (ease.elapsedMs < LEAN_EASE_BACK_MS) {
        this.shown = { ghost: ease.ghost, pose: easeBackTo(ease.from, ease.elapsedMs) };
        return this.shown;
      }
      this.ease = undefined;
    }

    this.shown = gated ? this.leaning(move.moveId) : NO_LEAN;
    return this.shown;
  }

  private leaning(moveId: MoveId): LeanView {
    const ghost = ghostOfMove(moveId);
    if (ghost === undefined) return NO_LEAN;
    const pose = leanIn(this.sinceMs, moveId, this.options.effects(), false);
    if (this.sinceMs > LEAN_WAIT_MS && !this.begun.has(moveId)) {
      this.begun.add(moveId);
      this.options.onLeanBegin?.(ghost, moveId, BALANCE_HOLD_MOVES.includes(moveId));
    }
    return { ghost, pose };
  }

  /** Starts the ease-back from what is shown now, unless one is already running or nothing is shown. */
  private startEase(): void {
    if (this.ease !== undefined) return;
    const shown = this.shown;
    if (shown.ghost === undefined || isRest(shown.pose)) return;
    this.ease = { ghost: shown.ghost, from: shown.pose, elapsedMs: 0 };
  }
}

function isRest(p: LeanInPose): boolean {
  return p.growth === 0 && p.shiftFraction === 0 && p.droneDb === 0 && p.lampFlickerPct === 0 && p.opacityMul === 1;
}

/**
 * The house-lamp glow alpha on a 500 ms tick: `pct` percent of full brightness at most, alternating
 * between 40% and 100% of that on successive ticks, so one step is at most `pct` percent and there are at
 * most 2 steps per second (R5.4). Zero when `pct` is 0. Pure.
 */
export function houseLampAlpha(pct: number, elapsedMs: number): number {
  const clamped = Math.min(LEAN_LAMP_FLICKER_MAX_PCT, Math.max(0, Number.isFinite(pct) ? pct : 0));
  if (clamped === 0) return 0;
  const tick = Math.floor(Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / LAMP_TICK_MS);
  return (clamped / 100) * (tick % 2 === 0 ? 1 : 0.4);
}

/**
 * Where a leaned ghost's image is drawn so that it fills `leanGhostBox` exactly: its scale, and its
 * offset in x from the resting anchor. The image grows about the resting box's centre, so an anchor
 * that is off the box centre moves by `(k - 1)` times that offset. `growth` and `shiftFraction` are
 * the limited values from `leanPoseFor`. Pure.
 */
export function leanImageFit(
  restBox: { readonly x0: number; readonly x1: number },
  anchorX: number,
  leanBox: { readonly x0: number; readonly x1: number },
  growth: number,
): { readonly scale: number; readonly dx: number } {
  const k = 1 + Math.max(0, Number.isFinite(growth) ? growth : 0);
  const restCx = (restBox.x0 + restBox.x1) / 2;
  const leanCx = (leanBox.x0 + leanBox.x1) / 2;
  return { scale: k, dx: leanCx - restCx + (k - 1) * (anchorX - restCx) };
}
