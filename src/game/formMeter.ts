/**
 * The Form_Meter (player-feedback Requirement 4, design "Form meter", D6 to D9).
 *
 * Pure: one frame in, one view out. It reads the detector's public exports only and uses what the
 * detector counts with: the same ThresholdConfig, relaxed by the same calibration profile
 * (`applyCalibration`), the same move definition (`getRepMove(...).sample`) and the same hold
 * evaluator with the tolerance set the HoldTracker is on. It never decides a count; the detector
 * does. The meter reads the raw per-frame measurement, so it can move a little more than the
 * smoothed value the counter sees.
 */
import {
  HOLD_EVALUATORS,
  applyCalibration,
  getConfigValue,
  getRepMove,
  isJumping,
  measureFrame,
  requiredLandmarks,
  validateFrame,
} from '../detector';
import type {
  CalibrationProfile,
  CrossDirection,
  HoldMoveId,
  MoveId,
  PlayMode,
  PoseFrame,
  RepChannelDef,
  RepMoveId,
  Side,
  ThresholdConfig,
} from '../detector';

export type FormMeterView =
  | {
      readonly kind: 'rep';
      /** 0 at the standing baseline, 1 at the Enter_Threshold, clamped to 0..1. */
      readonly value: number;
      /** The frame is past the enter threshold and the detector would let it enter. */
      readonly passed: boolean;
      /** Lunge only: the own knee is bent enough but the other knee is bent too, so entry is blocked. */
      readonly lungeBlocked: boolean;
    }
  | { readonly kind: 'hold'; readonly inPosition: boolean }
  | { readonly kind: 'none' };

/** Which tolerance set the hold is on: `DetectorBridge.holdPhase()`. Undefined counts as `entry`. */
export type HoldPhase = 'entry' | 'keep' | undefined;

const NONE: FormMeterView = { kind: 'none' };
const REP_MOVES: ReadonlySet<string> = new Set<RepMoveId>([
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
]);

/** Same three lines as the detector's private `crosses` (design D7). */
function crosses(value: number, threshold: number, dir: CrossDirection): boolean {
  return dir === 'below' ? value < threshold : value > threshold;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function defined(values: ReadonlyArray<number | undefined>): number[] {
  return values.filter((v): v is number => v !== undefined && Number.isFinite(v));
}

/**
 * The "standing" end of the bar, in the unit of the channel's enter value (design D6): the player's
 * own neutral angle from the calibration profile for the joint the channel measures (the larger
 * knee for the squat, whose enter value is the larger knee; the own knee for the lunge; the own hip
 * flexion for the swing; zero shift for the dodge). When the profile has no such angle, or the angle
 * is not on the far side of the threshold, the channel's exit threshold is used. The exit threshold
 * always lies on the far side of the enter threshold (hysteresis rules in config).
 */
export function repBaseline(
  channel: RepChannelDef,
  profile: CalibrationProfile | undefined,
  config: ThresholdConfig,
): number {
  const n = profile?.neutralAngles ?? {};
  let neutral: number | undefined;
  switch (channel.enter.threshold) {
    case 'squat.bentDeg': {
      const knees = defined([n.kneeLeft, n.kneeRight]);
      neutral = knees.length > 0 ? Math.max(...knees) : undefined;
      break;
    }
    case 'lunge.bentDeg':
      neutral = channel.side === 'right' ? n.kneeRight : n.kneeLeft;
      break;
    case 'swing.forwardDeg':
      neutral = channel.side === 'right' ? n.hipFlexionRight : n.hipFlexionLeft;
      break;
    case 'dodge.shiftSwu':
      neutral = 0;
      break;
  }
  const threshold = getConfigValue(config, channel.enter.threshold);
  const farSide = (b: number): boolean => (channel.enter.dir === 'below' ? b > threshold : b < threshold);
  if (neutral !== undefined && Number.isFinite(neutral) && farSide(neutral)) return neutral;
  return getConfigValue(config, channel.exit.threshold);
}

/** Where the enter value sits between the baseline (0) and the threshold (1), clamped. */
export function repProgress(enterValue: number, baseline: number, threshold: number, dir: CrossDirection): number {
  const span = dir === 'below' ? baseline - threshold : threshold - baseline;
  if (!(span > 0)) return crosses(enterValue, threshold, dir) ? 1 : 0;
  const travelled = dir === 'below' ? baseline - enterValue : enterValue - baseline;
  return clamp01(travelled / span);
}

function emptyView(moveId: MoveId): FormMeterView {
  return REP_MOVES.has(moveId)
    ? { kind: 'rep', value: 0, passed: false, lungeBlocked: false }
    : { kind: 'hold', inPosition: false };
}

/** The previous view when it is of the right kind for this move, else an empty view. */
function held(moveId: MoveId, previous: FormMeterView | undefined): FormMeterView {
  const want = REP_MOVES.has(moveId) ? 'rep' : 'hold';
  return previous !== undefined && previous.kind === want ? previous : emptyView(moveId);
}

/**
 * The meter for one frame.
 *
 * - `thresholds`, `profile`, `mode`: exactly what the detector was built and calibrated with.
 * - `phase`: `DetectorBridge.holdPhase()` for hold moves.
 * - `side`: the side being asked for (`RenderState.move.side`). A sided rep move reads that side's
 *   channel; without a side the channel furthest along is read.
 * - `previous`: the last view for this move. It is returned unchanged when the frame cannot be
 *   measured (needed joints below the visibility threshold), so a lost joint never shows as gold
 *   or as zero.
 * - `supportAid`: the chair or wall is declared, as passed to the detector's hold.
 */
export function formMeter(
  moveId: MoveId,
  mode: PlayMode,
  frame: PoseFrame,
  thresholds: ThresholdConfig,
  profile: CalibrationProfile | undefined,
  phase: HoldPhase,
  side: Side | undefined,
  previous?: FormMeterView,
  supportAid = false,
): FormMeterView {
  const isRep = REP_MOVES.has(moveId);
  const holdEvaluate = isRep ? undefined : HOLD_EVALUATORS[moveId as HoldMoveId];
  const repDef = isRep ? getRepMove(moveId as RepMoveId, mode) : undefined;
  if (repDef === undefined && holdEvaluate === undefined) return NONE;

  const checked = validateFrame(frame);
  if (!checked.ok) return held(moveId, previous);
  const clean = checked.frame;
  // The detector measures with the calibration-relaxed config, so the meter does too.
  const config = profile === undefined ? thresholds : applyCalibration(profile, thresholds);
  const m = measureFrame(clean, config, profile);

  if (holdEvaluate !== undefined) {
    const required = requiredLandmarks(mode, moveId, clean.image, config.visibility.min);
    const unseen = required.some((i) => !((clean.image[i]?.visibility ?? 0) >= config.visibility.min));
    if (unseen) return held(moveId, previous);
    const result = holdEvaluate(m, config, phase === 'keep' ? 'keep' : 'entry', supportAid, side);
    return { kind: 'hold', inPosition: result.valid };
  }
  if (repDef === undefined) return NONE;

  const samples = repDef.sample(m, config);
  const usable: number[] = [];
  samples.forEach((s, i) => {
    if (s?.enterValue !== undefined && Number.isFinite(s.enterValue)) usable.push(i);
  });
  if (usable.length === 0) return held(moveId, previous);

  const progressOf = (i: number): number => {
    const channel = repDef.channels[i]!;
    const enterValue = samples[i]!.enterValue as number;
    const threshold = getConfigValue(config, channel.enter.threshold);
    return repProgress(enterValue, repBaseline(channel, profile, config), threshold, channel.enter.dir);
  };
  const sided = side === undefined ? undefined : usable.find((i) => repDef.channels[i]!.side === side);
  let chosen = sided ?? usable[0]!;
  if (sided === undefined) {
    for (const i of usable) if (progressOf(i) > progressOf(chosen)) chosen = i;
  }

  const channel = repDef.channels[chosen]!;
  const sample = samples[chosen]!;
  const enterValue = sample.enterValue as number;
  const threshold = getConfigValue(config, channel.enter.threshold);
  const past = crosses(enterValue, threshold, channel.enter.dir);
  // Blocked by the other knee, not by a jump: the detector's own jump test says no jump.
  const blocked =
    moveId === 'ashva-vadivu' && past && !sample.enterAllowed && isJumping(m, config) === false;
  return {
    kind: 'rep',
    value: progressOf(chosen),
    passed: past && sample.enterAllowed,
    lungeBlocked: blocked,
  };
}
