/**
 * MoveDetector: the public, synchronous entry point of the detector.
 *
 * Per-frame pipeline: validate, sanitize, measure, framing, calibrate, smooth,
 * then the rep counter or the hold tracker. No timers and no callbacks. Time
 * comes only from frame and tick timestamps, and every event carries the
 * timestamp of the frame or tick that caused it.
 *
 * Without a Calibration_Profile no rep or hold events are emitted (26.6).
 */
import { Calibrator, applyCalibration, validateProfile } from './calibration';
import { resolveConfig } from './config';
import type { DeepPartial, ThresholdConfig } from './config';
import { validateFrame } from './frame';
import { FramingChecker, requiredLandmarks } from './framing';
import type { FramingTarget } from './framing';
import { HoldTracker } from './holdTracker';
import { measureFrame } from './measure';
import type { FootPlacement, Measurements, SideValues } from './measure';
import { supportedHoldMoves } from './moves/holdMoves';
import { isJumping } from './moves/noJump';
import { getRepMove } from './moves/repMoves';
import { isFootNearKnee } from './moves/vrikshasana';
import { RepCounter } from './repCounter';
import type { RepMoveDef } from './repCounter';
import { SignalSmoother } from './smoother';
import type {
  CalibrationProfile,
  DetectorEvent,
  HoldMoveId,
  HoldStartOptions,
  MoveId,
  PlayMode,
  PoseFrame,
  ProfileResult,
  RepMoveId,
} from './types';

export type PartialThresholdConfig = DeepPartial<ThresholdConfig>;

const REP_MOVE_IDS: readonly RepMoveId[] = ['gaja-vadivu', 'ashva-vadivu', 'kalari-leg-swing', 'side-dodge'];

/** Moves that currently have a detector definition. Phases that add moves extend this by registering them. */
export const SUPPORTED_MOVES: readonly MoveId[] = Object.freeze([
  ...REP_MOVE_IDS.filter((id) => getRepMove(id, 'standing') !== undefined),
  ...supportedHoldMoves(),
]);

function isRepMoveId(value: unknown): value is RepMoveId {
  return typeof value === 'string' && (REP_MOVE_IDS as readonly string[]).includes(value);
}

function isHoldMoveId(value: unknown): value is HoldMoveId {
  return (
    value === 'pranamasana' ||
    value === 'hasta-uttanasana' ||
    value === 'standing-forward-bend' ||
    value === 'virabhadrasana-ii' ||
    value === 'vrikshasana'
  );
}

function cloneProfile(profile: CalibrationProfile): CalibrationProfile {
  return {
    torsoCentre: { ...profile.torsoCentre },
    shoulderMidpoint: { ...profile.shoulderMidpoint },
    shoulderWidth: profile.shoulderWidth,
    ...(profile.hipHeight !== undefined ? { hipHeight: profile.hipHeight } : {}),
    neutralAngles: { ...profile.neutralAngles },
  };
}

export class MoveDetector {
  private readonly config: ThresholdConfig;
  private effectiveConfig: ThresholdConfig;
  private readonly framing: FramingChecker;
  private readonly calibrator: Calibrator;
  private readonly smoother: SignalSmoother;
  private holdTracker: HoldTracker;
  private repCounter: RepCounter | undefined;
  private repDef: RepMoveDef | undefined;

  private mode: PlayMode = 'standing';
  private repMoveId: RepMoveId | undefined;
  private holdOpts: HoldStartOptions | undefined;
  private profile: CalibrationProfile | undefined;
  private lastTimestampMs: number | undefined;
  /** `startCalibration` has no timestamp, so the window starts at the next frame or tick. */
  private calibrationPending = false;

  /** Throws `ConfigError` with the dotted `key` for an invalid override. */
  constructor(overrides: PartialThresholdConfig = {}) {
    this.config = resolveConfig(overrides);
    this.effectiveConfig = this.config;
    this.framing = new FramingChecker(this.config);
    this.calibrator = new Calibrator(this.config, this.framing, this.mode);
    this.smoother = new SignalSmoother(this.config.smoothing);
    this.holdTracker = new HoldTracker(this.effectiveConfig);
  }

  /** Switches play mode and resets rep and hold state (18.5). */
  setPlayMode(mode: PlayMode): void {
    this.mode = mode;
    this.resetMoveState();
  }

  /** Selects a rep move and resets the rep state (4.10). Throws `TypeError` for any other id. */
  setActiveMove(moveId: RepMoveId): void {
    if (!isRepMoveId(moveId)) {
      throw new TypeError(`"${String(moveId)}" is not a rep move. Use startHold for hold moves.`);
    }
    this.repMoveId = moveId;
    this.holdOpts = undefined;
    this.holdTracker.stop();
    this.resetMoveState();
  }

  /** Starts a hold and makes it the active move. Throws `TypeError` for a rep move or an unsupported move. */
  startHold(opts: HoldStartOptions): void {
    if (!isHoldMoveId(opts.moveId)) {
      throw new TypeError(`"${String(opts.moveId)}" is not a hold move. Use setActiveMove for rep moves.`);
    }
    this.holdTracker.start(opts); // throws TypeError when no evaluator exists
    this.repMoveId = undefined;
    this.holdOpts = { ...opts };
    this.repDef = undefined;
    this.repCounter = undefined;
    this.smoother.reset();
  }

  /** Begins calibration. The window starts at the timestamp of the next frame or tick. */
  startCalibration(): void {
    this.calibrationPending = true;
    this.calibrator.cancel();
  }

  /** Validates and adopts a supplied profile. An invalid profile leaves the previous one in place (16.14). */
  setCalibrationProfile(profile: unknown): ProfileResult {
    const result = validateProfile(profile, this.config);
    if (!result.ok) return result;
    this.calibrationPending = false;
    this.calibrator.cancel();
    this.adoptProfile(cloneProfile(profile as CalibrationProfile));
    return { ok: true };
  }

  /** A copy of the current profile as plain data, or `undefined`. */
  getCalibrationProfile(): CalibrationProfile | undefined {
    return this.profile === undefined ? undefined : cloneProfile(this.profile);
  }

  /** Processes one frame. A rejected frame returns no events and changes nothing (1.4, 1.5). */
  processFrame(frame: PoseFrame): DetectorEvent[] {
    const checked = validateFrame(frame, this.lastTimestampMs);
    if (!checked.ok) return [];
    const clean = checked.frame;
    const now = clean.timestampMs;
    this.lastTimestampMs = now;
    this.beginCalibrationIfPending(now);

    const events: DetectorEvent[] = [];
    const calibrating = this.calibrator.active;
    const measurements = measureFrame(clean, this.effectiveConfig, this.profile);

    const target: FramingTarget = calibrating ? 'calibration' : (this.activeMoveId() ?? 'calibration');
    const required = requiredLandmarks(this.mode, target, clean.image, this.config.visibility.min);
    events.push(...this.framing.evaluateFrame({ image: clean.image, required, mode: this.mode, timestampMs: now }));
    events.push(...this.framing.setCondition('keep-feet-grounded', this.isJumpingNow(measurements, calibrating), now));
    events.push(...this.framing.setCondition('foot-near-knee', this.isFootNearKneeNow(measurements, calibrating), now));

    if (calibrating) {
      this.handleCalibrationEvents(this.calibrator.accept(clean), events);
      return events;
    }
    if (this.profile === undefined) return events;

    if (this.repCounter !== undefined) {
      const smoothed = this.smooth(measurements, now, this.effectiveConfig.rep.graceMs);
      events.push(...this.repCounter.processFrame(smoothed, now, this.framing.gating));
    } else if (this.holdOpts !== undefined) {
      const smoothed = this.smooth(measurements, now, this.holdGraceMs());
      events.push(...this.holdTracker.update(smoothed, now, this.framing.gating));
    }
    return events;
  }

  /**
   * Lets time pass with no frame, which also means nobody was detected. Drives
   * framing guidance, the calibration timeout, rep grace and hold grace.
   * A timestamp not after the last accepted one is ignored.
   */
  tick(timestampMs: number): DetectorEvent[] {
    if (!Number.isFinite(timestampMs)) return [];
    if (this.lastTimestampMs !== undefined && timestampMs <= this.lastTimestampMs) return [];
    this.lastTimestampMs = timestampMs;
    this.beginCalibrationIfPending(timestampMs);

    const events: DetectorEvent[] = [];
    events.push(...this.framing.evaluateFrame(null, timestampMs));
    events.push(...this.framing.tickConditions(timestampMs));

    if (this.calibrator.active) {
      this.handleCalibrationEvents(this.calibrator.tick(timestampMs), events);
      return events;
    }
    if (this.profile === undefined) return events;
    events.push(...(this.repCounter?.tick(timestampMs) ?? []));
    if (this.holdOpts !== undefined) events.push(...this.holdTracker.tick(timestampMs));
    return events;
  }

  // -------------------------------------------------------------------------

  private activeMoveId(): MoveId | undefined {
    return this.repMoveId ?? this.holdOpts?.moveId;
  }

  private beginCalibrationIfPending(now: number): void {
    if (!this.calibrationPending) return;
    this.calibrationPending = false;
    this.calibrator.start(now, this.mode);
  }

  private handleCalibrationEvents(calibrationEvents: DetectorEvent[], out: DetectorEvent[]): void {
    for (const event of calibrationEvents) {
      out.push(event);
      if (event.type === 'calibration-complete') this.adoptProfile(cloneProfile(event.profile));
    }
  }

  /** Stores the profile, rebuilds the calibrated config and restarts the move state. */
  private adoptProfile(profile: CalibrationProfile): void {
    this.profile = profile;
    this.effectiveConfig = applyCalibration(profile, this.config);
    this.holdTracker = new HoldTracker(this.effectiveConfig);
    this.resetMoveState();
  }

  /** Rebuilds the rep counter and restarts the hold, so counts and timers start from zero. */
  private resetMoveState(): void {
    this.smoother.reset();
    if (this.repMoveId !== undefined) {
      this.repDef = getRepMove(this.repMoveId, this.mode);
      this.repCounter = this.repDef === undefined ? undefined : new RepCounter(this.repDef, this.effectiveConfig);
    } else {
      this.repDef = undefined;
      this.repCounter = undefined;
    }
    if (this.holdOpts !== undefined) this.holdTracker.start(this.holdOpts);
  }

  private isJumpingNow(m: Measurements, calibrating: boolean): boolean {
    if (calibrating || this.profile === undefined || this.mode !== 'standing') return false;
    if (this.repDef?.checksJump !== true) return false;
    return isJumping(m, this.effectiveConfig) === true;
  }

  /** Non-gating Vrikshasana guidance. Only for the active standing vrikshasana hold. */
  private isFootNearKneeNow(m: Measurements, calibrating: boolean): boolean {
    if (calibrating || this.profile === undefined || this.mode !== 'standing') return false;
    if (this.holdOpts?.moveId !== 'vrikshasana') return false;
    return isFootNearKnee(m, this.effectiveConfig, this.holdOpts.supportAid === true);
  }

  private holdGraceMs(): number {
    return this.holdOpts?.supportAid === true
      ? this.effectiveConfig.hold.supportedGraceMs
      : this.effectiveConfig.hold.graceMs;
  }

  /** Smooths every numeric measurement. Counter and tracker expect smoothed input. */
  private smooth(m: Measurements, now: number, graceMs: number): Measurements {
    const s = (id: string, value: number | undefined): number | undefined =>
      this.smoother.update(id, value, now, graceMs);
    const sides = (id: string, v: SideValues): SideValues => ({
      left: s(`${id}.left`, v.left),
      right: s(`${id}.right`, v.right),
    });
    const foot = (id: string, f: FootPlacement): FootPlacement => ({
      calfDistance: s(`${id}.calfDistance`, f.calfDistance),
      thighDistance: s(`${id}.thighDistance`, f.thighDistance),
      ankleKneeHeight: s(`${id}.ankleKneeHeight`, f.ankleKneeHeight),
      heelToAnkle: s(`${id}.heelToAnkle`, f.heelToAnkle),
      toeHeight: s(`${id}.toeHeight`, f.toeHeight),
      heelLift: s(`${id}.heelLift`, f.heelLift),
    });
    return {
      ...m,
      kneeLeft: s('kneeLeft', m.kneeLeft),
      kneeRight: s('kneeRight', m.kneeRight),
      elbowLeft: s('elbowLeft', m.elbowLeft),
      elbowRight: s('elbowRight', m.elbowRight),
      hipFlexionLeft: s('hipFlexionLeft', m.hipFlexionLeft),
      hipFlexionRight: s('hipFlexionRight', m.hipFlexionRight),
      shoulderLeft: s('shoulderLeft', m.shoulderLeft),
      shoulderRight: s('shoulderRight', m.shoulderRight),
      hipRise: s('hipRise', m.hipRise),
      torsoShift: s('torsoShift', m.torsoShift),
      wristDistance: s('wristDistance', m.wristDistance),
      chestBand: sides('chestBand', m.chestBand),
      wristHeight: sides('wristHeight', m.wristHeight),
      wristBelowHip: sides('wristBelowHip', m.wristBelowHip),
      footPlacement: {
        left: foot('footPlacement.left', m.footPlacement.left),
        right: foot('footPlacement.right', m.footPlacement.right),
      },
    };
  }
}
