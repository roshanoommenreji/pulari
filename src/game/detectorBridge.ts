import { resolveConfig } from '../detector';
import type {
  CalibrationProfile,
  DetectorEvent,
  ThresholdConfig,
  GuidanceKind,
  HoldMoveId,
  HoldStartOptions,
  MoveDetector,
  MoveId,
  PoseFrame,
  Side,
} from '../detector';
import { routineItemFor, targetsFor } from '../session/routine';
import type { RoutineItem } from '../session/routine';
import type { SessionInput } from '../session/types';

/**
 * Maps detector events to session inputs and owns the order of the calls to
 * the detector (Requirement 11, design "Detector Bridge").
 *
 * - `setPlayMode('standing')` once, at construction.
 * - `startCalibration` for the initial calibration and for each Move's
 *   recalibration.
 * - `setActiveMove` or `startHold` only after the recalibration completed, or
 *   after the third failed attempt (fallback to the previous profile). The
 *   detector's `adoptProfile` would undo anything set earlier.
 * - `tick(now)` on every update.
 *
 * The bridge never sees the session state. It keeps its own small copy of
 * what it needs (active Move, side, kept hold time) from the calls it makes.
 */

/** The part of the MoveDetector the bridge uses. */
export type BridgeDetector = Pick<
  MoveDetector,
  'setPlayMode' | 'setActiveMove' | 'startHold' | 'startCalibration' | 'getCalibrationProfile' | 'processFrame' | 'tick'
>;

export const MAX_RECALIBRATION_ATTEMPTS = 3;
/** Smallest `targetMs` passed to a restarted hold (D17). */
export const MIN_RESTART_TARGET_MS = 1000;

const GATING: ReadonlySet<GuidanceKind> = new Set<GuidanceKind>(['body-not-in-view', 'too-close', 'low-visibility']);

type CalibrationKind = 'none' | 'initial' | 'move';

interface ActiveHold {
  readonly item: RoutineItem;
  readonly moveId: HoldMoveId;
  /** The side being held now; undefined for a Move without sides. */
  side: Side | undefined;
  /** Time earned before the last restart. */
  baseMs: number;
  /** The detector's last reported held time since the last (re)start. */
  lastMs: number;
  /** All sides done: later events are ignored. */
  finished: boolean;
  /** The detector has credited hold time since the last (re)start or break: the keep tolerance applies. */
  keeping: boolean;
}

interface ActiveReps {
  readonly moveId: MoveId;
}

export class DetectorBridge {
  private readonly detector: BridgeDetector;
  private readonly emit: (input: SessionInput) => void;
  private calibration: CalibrationKind = 'none';
  private pendingMove: MoveId | undefined;
  private attempts = 0;
  private reps: ActiveReps | undefined;
  private hold: ActiveHold | undefined;
  private gentler = false;
  private supportAid = false;
  private readonly gating = new Set<GuidanceKind>();
  private watchingBody = false;
  private framesSeen = false;

  private readonly thresholds: ThresholdConfig;

  /**
   * `thresholds` is the config the detector was built with (player-feedback D9), so the Form_Meter
   * reads the values the detector counts with. Without it the defaults apply, as `new MoveDetector()` does.
   */
  constructor(detector: BridgeDetector, emit: (input: SessionInput) => void, thresholds?: ThresholdConfig) {
    this.detector = detector;
    this.emit = emit;
    this.thresholds = thresholds ?? resolveConfig();
    detector.setPlayMode('standing');
  }

  /** The thresholds the detector was built with (read-only, player-feedback D8). */
  getThresholds(): ThresholdConfig {
    return this.thresholds;
  }

  /** The detector's current Calibration_Profile, or undefined before the first one. */
  getCalibrationProfile(): CalibrationProfile | undefined {
    return this.detector.getCalibrationProfile();
  }

  /**
   * Which tolerance set the hold in progress is on (player-feedback D8): `entry` while the detector
   * is seeking the pose, `keep` once it has credited hold time. Undefined when no hold is active.
   * It follows the detector's `hold-progress` and `hold-broken` events, so it is one frame behind the tracker.
   */
  holdPhase(): 'entry' | 'keep' | undefined {
    const hold = this.hold;
    if (hold === undefined || hold.finished) return undefined;
    return hold.keeping ? 'keep' : 'entry';
  }

  /** Initial calibration (after framing). */
  startCalibration(): void {
    this.calibration = 'initial';
    this.pendingMove = undefined;
    this.attempts = 0;
    this.clearActive();
    this.detector.startCalibration();
  }

  /**
   * Start watching for a body in view (framing screen). `bodyInView` is sent
   * once there is a processed frame and no gating guidance (D11), and again
   * when the last gating guidance clears (D64).
   */
  startFraming(): void {
    this.watchingBody = true;
    this.framesSeen = false;
  }

  /**
   * Recalibration at the end of a Move's get-ready step. Nothing counts until
   * the result comes. Once per Move: not repeated for the second side.
   */
  startMoveCalibration(moveId: MoveId): void {
    if (this.pendingMove !== moveId) this.attempts = 0;
    this.calibration = 'move';
    this.pendingMove = moveId;
    this.clearActive();
    this.detector.startCalibration();
  }

  /** Gentler is on from now on (sticky). A hold in progress restarts with the remaining time. */
  setGentler(on: boolean): void {
    if (this.gentler === on) return;
    this.gentler = on;
    this.restartHold();
  }

  /** Chair or wall; balance Moves only. A hold in progress restarts with the remaining time. */
  setSupportAid(on: boolean): void {
    if (this.supportAid === on) return;
    this.supportAid = on;
    if (this.hold?.item.balance === true) this.restartHold();
  }

  /** One pose frame. */
  processFrame(frame: PoseFrame): void {
    const events = this.detector.processFrame(frame);
    this.framesSeen = true;
    this.handle(events);
    this.checkBodyInView();
  }

  /** Every update, with the same clock the frames use. */
  tick(nowMs: number): void {
    this.handle(this.detector.tick(nowMs));
  }

  /** Forget everything about the current session (Stop, camera loss, new session). */
  reset(): void {
    this.calibration = 'none';
    this.pendingMove = undefined;
    this.attempts = 0;
    this.clearActive();
    this.gating.clear();
    this.watchingBody = false;
    this.framesSeen = false;
    this.gentler = false;
    this.supportAid = false;
  }

  // -------------------------------------------------------------------------

  private clearActive(): void {
    this.reps = undefined;
    this.hold = undefined;
  }

  private handle(events: readonly DetectorEvent[]): void {
    for (const event of events) this.map(event);
  }

  private map(event: DetectorEvent): void {
    switch (event.type) {
      case 'rep-completed':
        this.onRep(event);
        return;
      case 'hold-progress':
        this.onHoldProgress(event);
        return;
      case 'hold-complete':
        this.onHoldComplete(event);
        return;
      case 'hold-broken':
        this.onHoldBroken(event);
        return;
      case 'guidance':
        if (GATING.has(event.kind)) this.gating.add(event.kind);
        this.emit({ kind: 'hintShown', guidance: event.kind });
        return;
      case 'guidance-cleared':
        this.gating.delete(event.kind);
        this.emit({ kind: 'hintCleared', guidance: event.kind });
        this.checkBodyInView();
        return;
      case 'calibration-complete':
        this.onCalibrationComplete();
        return;
      case 'calibration-failed':
        this.onCalibrationFailed();
        return;
    }
  }

  private checkBodyInView(): void {
    if (!this.watchingBody || !this.framesSeen || this.gating.size > 0) return;
    this.watchingBody = false;
    this.emit({ kind: 'bodyInView' });
  }

  // ---- calibration ---------------------------------------------------------

  private onCalibrationComplete(): void {
    if (this.calibration === 'initial') {
      this.calibration = 'none';
      this.emit({ kind: 'calibrationOk' });
    } else if (this.calibration === 'move' && this.pendingMove !== undefined) {
      const move = this.pendingMove;
      this.calibration = 'none';
      this.enterMove(move);
      this.emit({ kind: 'recalibrationOk' });
    }
  }

  private onCalibrationFailed(): void {
    if (this.calibration === 'initial') {
      this.calibration = 'none';
      this.emit({ kind: 'calibrationFailed' });
    } else if (this.calibration === 'move' && this.pendingMove !== undefined) {
      this.attempts += 1;
      const move = this.pendingMove;
      this.calibration = 'none';
      if (this.attempts >= MAX_RECALIBRATION_ATTEMPTS) {
        // The detector keeps the previous profile: start the Move on it.
        this.enterMove(move);
      }
      this.emit({ kind: 'recalibrationFailed' });
    }
  }

  /** `setActiveMove` or `startHold`, only called after the recalibration result. */
  private enterMove(moveId: MoveId): void {
    this.attempts = 0;
    this.pendingMove = undefined;
    const item = routineItemFor(moveId);
    this.clearActive();
    if (item.kind === 'reps') {
      this.detector.setActiveMove(moveId as Parameters<BridgeDetector['setActiveMove']>[0]);
      this.reps = { moveId };
      return;
    }
    const hold: ActiveHold = {
      item,
      moveId: moveId as HoldMoveId,
      side: item.sides[0],
      baseMs: 0,
      lastMs: 0,
      finished: false,
      keeping: false,
    };
    this.hold = hold;
    this.startDetectorHold(hold, this.holdTargetMs(hold));
  }

  // ---- reps ----------------------------------------------------------------

  private onRep(event: Extract<DetectorEvent, { type: 'rep-completed' }>): void {
    if (this.reps === undefined || event.moveId !== this.reps.moveId) return;
    this.emit({
      kind: 'repProgress',
      ...(event.side !== undefined ? { side: event.side } : {}),
      ...(event.sideCount !== undefined ? { sideCount: event.sideCount } : {}),
      totalCount: event.count,
    });
  }

  // ---- holds ---------------------------------------------------------------

  /** The session's target for the whole side, in ms. */
  private holdTargetMs(hold: ActiveHold): number {
    const t = targetsFor(hold.moveId, this.gentler);
    return t.kind === 'hold' ? t.targetMs : MIN_RESTART_TARGET_MS;
  }

  private startDetectorHold(hold: ActiveHold, targetMs: number): void {
    hold.keeping = false; // the detector starts the side seeking
    const opts: HoldStartOptions = { moveId: hold.moveId, targetMs };
    if (hold.side !== undefined) opts.side = hold.side;
    if (hold.item.balance) opts.supportAid = this.supportAid;
    this.detector.startHold(opts);
  }

  /** The hold this event is about, or undefined when it is for another Move or side. */
  private holdFor(moveId: MoveId, side: Side | undefined): ActiveHold | undefined {
    const hold = this.hold;
    if (hold === undefined || hold.finished || hold.moveId !== moveId) return undefined;
    if (hold.side !== undefined && side !== hold.side) return undefined;
    return hold;
  }

  private onHoldProgress(event: Extract<DetectorEvent, { type: 'hold-progress' }>): void {
    const hold = this.holdFor(event.moveId, event.side);
    if (hold === undefined) return;
    hold.lastMs = event.holdMs;
    hold.keeping = true;
    this.emit({
      kind: 'holdProgress',
      ...(hold.side !== undefined ? { side: hold.side } : {}),
      holdMs: event.holdMs,
      targetMs: event.targetMs,
    });
    // The side is done when the kept time plus the detector's time reaches the session's target.
    if (hold.baseMs + event.holdMs >= this.holdTargetMs(hold)) this.completeSide(hold);
  }

  private onHoldComplete(event: Extract<DetectorEvent, { type: 'hold-complete' }>): void {
    const hold = this.holdFor(event.moveId, event.side);
    if (hold !== undefined) this.completeSide(hold);
  }

  private onHoldBroken(event: Extract<DetectorEvent, { type: 'hold-broken' }>): void {
    const hold = this.holdFor(event.moveId, this.hold?.side);
    if (hold === undefined) return;
    hold.baseMs = 0;
    hold.lastMs = 0;
    hold.keeping = false;
    this.emit({ kind: 'holdBroken', ...(hold.side !== undefined ? { side: hold.side } : {}) });
  }

  /** One side is done: ask for the next side, or finish the Move. */
  private completeSide(hold: ActiveHold): void {
    const side = hold.side;
    const next = side === undefined ? undefined : hold.item.sides[hold.item.sides.indexOf(side) + 1];
    if (next === undefined) {
      hold.finished = true;
    } else {
      hold.side = next;
      hold.baseMs = 0;
      hold.lastMs = 0;
      this.startDetectorHold(hold, this.holdTargetMs(hold));
    }
    this.emit({ kind: 'holdDone', ...(side !== undefined ? { side } : {}) });
  }

  /**
   * Gentler or chair/wall changed mid-hold. The detector restarts the side at
   * zero, so the time already earned is kept in `baseMs` and the detector gets
   * the remaining time, at least 1000 ms (D17, D18). When the earned time
   * already reaches the new target the side is complete instead.
   */
  private restartHold(): void {
    const hold = this.hold;
    if (hold === undefined || hold.finished || this.calibration !== 'none') return;
    const held = hold.baseMs + hold.lastMs;
    const target = this.holdTargetMs(hold);
    if (held >= target && held > 0) {
      this.completeSide(hold);
      return;
    }
    hold.baseMs = held;
    hold.lastMs = 0;
    this.startDetectorHold(hold, Math.max(MIN_RESTART_TARGET_MS, target - held));
  }
}
