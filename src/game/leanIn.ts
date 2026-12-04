import type { MoveId } from '../detector';
import type { EffectsLevel } from './effectsLevel';
import { LOGICAL_WIDTH } from './assets/storyMath';
import type { GhostName } from './assets/storyMath';

/**
 * The Lean_In (haunted-story Requirement 5, design "Lean-in"): how far the current move's ghost has
 * come closer, as a pure function of the time since the last Progress_Event. Pure: no Phaser, no DOM,
 * no clock. The stateful part (the time since the last Progress_Event, one lean per move) is the
 * caller's (`leanController.ts`, task 2.4).
 *
 * These are presentation constants in `src/game`, not detector or session thresholds (Requirement 1.3).
 */

/** No lean until this long after the last Progress_Event (R5.1, Lean_Wait). */
export const LEAN_WAIT_MS = 8000;
/** The ramp from rest to the full lean (R5.1, Lean_Duration). */
export const LEAN_DURATION_MS = 6000;
/** The same ramp for a Balance_Hold: half speed (R5.10). */
export const LEAN_DURATION_BALANCE_MS = 12000;
/** A Progress_Event eases the ghost back to rest over this long (R5.2). */
export const LEAN_EASE_BACK_MS = 1500;
/** Most the ghost grows (R5.1). */
export const LEAN_GROWTH_MAX = 0.25;
/** Most the ghost moves toward the centre, as a share of the scene width (R5.1), before the per-ghost limits below. */
export const LEAN_SHIFT_MAX_FRACTION = 0.15;
/** The Lean_In moves at no more than this share of the scene width per second (R5.9). */
export const LEAN_SPEED_CAP_PER_S = 0.04;
/** Most the house lamps' brightness changes, in percent (R5.4). */
export const LEAN_LAMP_FLICKER_MAX_PCT = 10;
/** Most the drone rises, in dB (R5.3). */
export const LEAN_DRONE_MAX_DB = 3;
/** Most the ghost dims under Reduced_Motion or at the still level, as a share of full opacity (R5.11). */
export const LEAN_OPACITY_DIP_MAX = 0.1;

/** The two moves that are a Balance_Hold (haunted-story Glossary). */
export const BALANCE_HOLD_MOVES: readonly MoveId[] = ['vrikshasana', 'virabhadrasana-ii'];

/**
 * Per-ghost multiplier of the shift (open point 9): Odiyan stands at the centre, so he grows and does
 * not move sideways.
 */
export const LEAN_SHIFT_MULTIPLIER: Readonly<Record<GhostName, number>> = Object.freeze({
  yakshi: 1,
  odiyan: 0,
  chathan: 1,
});

export interface LeanInPose {
  /** 0..LEAN_GROWTH_MAX. */
  readonly growth: number;
  /** 0..LEAN_SHIFT_MAX_FRACTION, before the per-ghost multiplier and limit (see `leanPoseFor`). */
  readonly shiftFraction: number;
  /** 0..LEAN_DRONE_MAX_DB. */
  readonly droneDb: number;
  /** 0..LEAN_LAMP_FLICKER_MAX_PCT. The caller steps the time it passes at no more than 2 changes per second (R5.4). */
  readonly lampFlickerPct: number;
  /** 1 at rest. Under Reduced_Motion and at the still level only this changes, down to `1 - LEAN_OPACITY_DIP_MAX`. */
  readonly opacityMul: number;
}

export const LEAN_REST: LeanInPose = Object.freeze({
  growth: 0,
  shiftFraction: 0,
  droneDb: 0,
  lampFlickerPct: 0,
  opacityMul: 1,
});

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp01(n: number): number {
  return !Number.isFinite(n) || n <= 0 ? 0 : n >= 1 ? 1 : n;
}

/** Lean_Duration of a move: 12 s for a Balance_Hold, 6 s otherwise. */
export function leanDurationMs(moveId: MoveId): number {
  return BALANCE_HOLD_MOVES.includes(moveId) ? LEAN_DURATION_BALANCE_MS : LEAN_DURATION_MS;
}

/** The lean amount `f` in [0, 1]: 0 until Lean_Wait has passed, then a smoothstep over Lean_Duration. Non-finite input counts as 0. */
export function leanProgress(sinceProgressMs: number, moveId: MoveId): number {
  if (!Number.isFinite(sinceProgressMs)) return Number.isNaN(sinceProgressMs) || sinceProgressMs < 0 ? 0 : 1;
  return smoothstep(clamp01((sinceProgressMs - LEAN_WAIT_MS) / leanDurationMs(moveId)));
}

/**
 * The pose `sinceProgressMs` after the last Progress_Event. Under Reduced_Motion or at the `still`
 * effects level the ghost neither grows nor moves and the lamps do not flicker: only the opacity dips,
 * by `LEAN_OPACITY_DIP_MAX` at most.
 */
export function leanIn(sinceProgressMs: number, moveId: MoveId, effects: EffectsLevel, reducedMotion: boolean): LeanInPose {
  const f = leanProgress(sinceProgressMs, moveId);
  if (reducedMotion || effects === 'still') {
    return { growth: 0, shiftFraction: 0, droneDb: LEAN_DRONE_MAX_DB * f, lampFlickerPct: 0, opacityMul: 1 - LEAN_OPACITY_DIP_MAX * f };
  }
  return {
    growth: LEAN_GROWTH_MAX * f,
    shiftFraction: LEAN_SHIFT_MAX_FRACTION * f,
    droneDb: LEAN_DRONE_MAX_DB * f,
    lampFlickerPct: LEAN_LAMP_FLICKER_MAX_PCT * f,
    opacityMul: 1,
  };
}

/**
 * The pose `elapsedSinceEventMs` after a Progress_Event (or a step change, R5.12) that found the ghost
 * at `pose`: each field eases to rest over `LEAN_EASE_BACK_MS` along a smoothstep, so it only ever gets
 * closer to rest and is exactly at rest from `LEAN_EASE_BACK_MS` on. Before the event (negative time)
 * it returns `pose`.
 */
export function easeBackTo(pose: LeanInPose, elapsedSinceEventMs: number): LeanInPose {
  const e = smoothstep(clamp01(elapsedSinceEventMs / LEAN_EASE_BACK_MS));
  const keep = 1 - e;
  return {
    growth: pose.growth * keep,
    shiftFraction: pose.shiftFraction * keep,
    droneDb: pose.droneDb * keep,
    lampFlickerPct: pose.lampFlickerPct * keep,
    opacityMul: 1 - (1 - pose.opacityMul) * keep,
  };
}

/**
 * Largest shift at which the 1.5 s ease-back still obeys `LEAN_SPEED_CAP_PER_S`. The ease-back is a
 * smoothstep, whose peak speed is 1.5 times its average, so a shift `S` eased back over `T` seconds peaks
 * at `1.5 * S / T` of the scene width per second; `S <= cap * T / 1.5`. With the 4% cap and 1.5 s this is
 * 4% (measured in `leanIn.test.ts`; haunted-story design, "Lean-in limits (task 2.3)").
 */
export const LEAN_SHIFT_EASE_BACK_CAP = (LEAN_SPEED_CAP_PER_S * (LEAN_EASE_BACK_MS / 1000)) / 1.5;

/** The largest growth and shift a ghost is drawn with at one viewport size. */
export interface LeanLimit {
  /** At most `LEAN_GROWTH_MAX`. */
  readonly growth: number;
  /** At most `LEAN_SHIFT_MAX_FRACTION` times the ghost's multiplier, and at most `LEAN_SHIFT_EASE_BACK_CAP`. */
  readonly shift: number;
}

const lim = (growth: number, shift: number): LeanLimit => Object.freeze({ growth, shift });

/** The eight Fit_Sizes and the two ends of the supported aspect range (as `tests/layout/hud-region.test.ts`). */
export const LEAN_SIZES: ReadonlyArray<readonly [number, number]> = Object.freeze([
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
  [1530, 1000],
  [1800, 800],
]);

/**
 * Measured limits, per ghost and viewport size (`"<width>x<height>"`). Written in `design.md`
 * ("Lean-in limits (task 2.3)") with the measured numbers and the binding region before use.
 * `tests/layout/lean-in-box.test.ts` recomputes every entry and fails when one differs.
 *
 * Yakshi: the resting box of Odiyan binds (16 logical px between the two boxes); at 1280x800 and
 * 1530x1000 the Camera view button binds first. She grows and does not shift. Odiyan: Yakshi's resting
 * box binds his growth; he does not shift (open point 9). Chathan: the full 25% growth is clear; the
 * shift is held to the ease-back speed cap, 4%, which is below what the Sun_Path allows (8%).
 */
export const LEAN_LIMITS: Readonly<Record<GhostName, Readonly<Record<string, LeanLimit>>>> = Object.freeze({
  yakshi: Object.freeze({
    '1366x768': lim(0.125, 0),
    '1920x1080': lim(0.125, 0),
    '1280x800': lim(0.085, 0),
    '1600x800': lim(0.125, 0),
    '1366x650': lim(0.125, 0),
    '1536x730': lim(0.125, 0),
    '1920x945': lim(0.125, 0),
    '1280x670': lim(0.125, 0),
    '1530x1000': lim(0.11, 0),
    '1800x800': lim(0.125, 0),
  }),
  odiyan: Object.freeze({
    '1366x768': lim(0.09, 0),
    '1920x1080': lim(0.09, 0),
    '1280x800': lim(0.09, 0),
    '1600x800': lim(0.09, 0),
    '1366x650': lim(0.09, 0),
    '1536x730': lim(0.09, 0),
    '1920x945': lim(0.09, 0),
    '1280x670': lim(0.09, 0),
    '1530x1000': lim(0.09, 0),
    '1800x800': lim(0.09, 0),
  }),
  chathan: Object.freeze({
    '1366x768': lim(0.25, 0.04),
    '1920x1080': lim(0.25, 0.04),
    '1280x800': lim(0.25, 0.04),
    '1600x800': lim(0.25, 0.04),
    '1366x650': lim(0.25, 0.04),
    '1536x730': lim(0.25, 0.04),
    '1920x945': lim(0.25, 0.04),
    '1280x670': lim(0.25, 0.04),
    '1530x1000': lim(0.25, 0.04),
    '1800x800': lim(0.25, 0.04),
  }),
});

/** The limit of a ghost at a viewport size: the tabled value at a tested size, else the smallest tabled value of that ghost. */
export function leanLimit(ghost: GhostName, viewportW: number, viewportH: number): LeanLimit {
  const table = LEAN_LIMITS[ghost];
  const exact = table[`${Math.round(viewportW)}x${Math.round(viewportH)}`];
  if (exact !== undefined) return exact;
  const all = Object.values(table);
  return lim(Math.min(...all.map((l) => l.growth)), Math.min(...all.map((l) => l.shift)));
}

/**
 * The pose a ghost is drawn with. Growth and shift keep the shape of the ramp and are scaled so that
 * their largest values are the ghost's limit at this size; the shift also takes the ghost's
 * `LEAN_SHIFT_MULTIPLIER` (Odiyan 0). The drone, lamp and opacity fields are unchanged.
 */
export function leanPoseFor(ghost: GhostName, pose: LeanInPose, viewportW: number, viewportH: number): LeanInPose {
  const limit = leanLimit(ghost, viewportW, viewportH);
  return {
    ...pose,
    growth: pose.growth * (limit.growth / LEAN_GROWTH_MAX),
    shiftFraction: pose.shiftFraction * LEAN_SHIFT_MULTIPLIER[ghost] * (limit.shift / LEAN_SHIFT_MAX_FRACTION),
  };
}

/** Distance the ghost's centre moves in logical px for a pose (the scene width times the shift). */
export function shiftPx(pose: LeanInPose): number {
  return pose.shiftFraction * LOGICAL_WIDTH;
}
