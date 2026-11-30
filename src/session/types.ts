import type { GuidanceKind, MoveId, Side } from '../detector';

/** Streak record stored under `pulari.streak.v1`. The logic lives in `streak.ts`. */
export interface StreakRecordV1 {
  readonly version: 1;
  /** "yyyy-mm-dd", local calendar date. */
  readonly lastCompletedDate: string;
  /** Integer, at least 1 once any session is finished. */
  readonly currentStreak: number;
}

export type SessionPhase =
  | 'title'
  | 'notice'
  | 'modeChoice'
  | 'cameraSetup'
  | 'framing'
  | 'calibrating'
  | 'kalari'
  | 'yoga'
  | 'breath'
  | 'dawn';

export type SessionMode = 'camera' | 'keyboard';

export type MoveSubState =
  | 'intro'
  | 'getReady'
  | 'recalibrating'
  | 'playing'
  | 'hinted'
  | 'offer'
  | 'done';

export type OfferKeyboardReason =
  | 'camera-denied'
  | 'model-load-failed'
  | 'calibration-failed'
  | 'camera-lost';

export interface ActiveMoveState {
  readonly moveId: MoveId;
  readonly subState: MoveSubState;
  /** The side currently asked for (prompted), sided moves only. */
  readonly side: Side | undefined;
  /**
   * Raw counts as reported, for display. A rep Move without sides (Gaja
   * vadivu) keeps its raw count in `leftCount`.
   */
  readonly leftCount: number;
  readonly rightCount: number;
  /** Total held = holdBaseMs + the detector's held time. */
  readonly heldMsBySide: Readonly<Partial<Record<Side | 'none', number>>>;
  /** Time earned before a hold restart (gentler or chair/wall mid-hold). */
  readonly holdBaseMs: number;
  /** Sided holds: how many sides were already credited to the sun. */
  readonly creditedSides: number;
  /** Highest hold fill seen for the current side. */
  readonly ghostFillHighWater: number;
  /** Per-move recalibration retries, 0..3. */
  readonly recalAttempt: number;
  /** True after the third failed recalibration: the Move runs on the previous profile. */
  readonly usedPreviousProfile: boolean;
  readonly introDeadlineMs: number | undefined;
  readonly getReadyDeadlineMs: number | undefined;
  readonly noProgressDeadlineMs: number | undefined;
  /** Set only in the 'offer' sub-state. */
  readonly autoSkipDeadlineMs: number | undefined;
  /** Set while a gating guidance is active. */
  readonly gatedSinceMs: number | undefined;
  readonly activeGating: ReadonlyArray<GuidanceKind>;
  /**
   * Every guidance kind that is active now, gating or not, in arrival order.
   * The view model picks one by the fixed priority order (D28). Added in task
   * 3.9: `activeGating` holds only the gating kinds.
   */
  readonly activeHints: ReadonlyArray<GuidanceKind>;
  /**
   * Weight of this Move already added to the sun. Added in task 3.9 so a skip
   * or a completion credits exactly the remainder, also after Gentler changes
   * the targets mid-Move.
   */
  readonly creditedWeight: number;
  /** Set on 'done'. */
  readonly outcome: 'completed' | 'skipped' | undefined;
}

export interface SessionState {
  readonly phase: SessionPhase;
  /** Undefined before the mode choice. */
  readonly mode: SessionMode | undefined;
  /** Index into the frozen routine table, for move phases. */
  readonly routineIndex: number;
  readonly activeMove: ActiveMoveState | undefined;
  /** Sticky for the session. */
  readonly gentler: boolean;
  /** Only used by virabhadrasana-ii and vrikshasana. */
  readonly supportAid: boolean;
  /** Monotone; drives sunProgress. */
  readonly completedOrSkippedWeight: number;
  /** Initial-calibration failures, 0..3. */
  readonly failCount: number;
  /** True after `stop`; the title shows REST_WELL; cleared by `startSession`. */
  readonly stoppedNotice: boolean;
  readonly calibrationRetryAtMs: number | undefined;
  readonly breathDeadlineMs: number | undefined;
  /** Input_Guard: guarded player inputs are ignored until this time. */
  readonly guardUntilMs: number | undefined;
  /** Yakshi, Odiyan, Chathan; only ever decreases. */
  readonly ghostPresence: ReadonlyArray<number>;
  /** Running count of counted Kalari reps; picks the next ghost. */
  readonly kalariRepCount: number;
  readonly offerKeyboardReason: OfferKeyboardReason | undefined;
  readonly streak: StreakRecordV1 | undefined;
  /**
   * True after a camera loss during a Move (R4.8, D63): the view model shows
   * HINT_CAMERA_STOPPED until the next Move's intro, Breath, dawn or Continue.
   */
  readonly cameraStoppedNotice: boolean;
  /**
   * Active guidance kinds during framing and calibrating, in arrival order
   * (R5.6, D64). Empty in every other phase.
   */
  readonly setupHints: ReadonlyArray<GuidanceKind>;
}

export type SessionInput =
  | { readonly kind: 'tick' }
  | { readonly kind: 'acknowledgeNotice' }
  | { readonly kind: 'startSession' }
  | { readonly kind: 'chooseMode'; readonly mode: SessionMode }
  | { readonly kind: 'cameraReady' }
  | {
      readonly kind: 'cameraFailed';
      readonly reason: 'camera-denied' | 'model-load-failed' | 'camera-lost';
    }
  | { readonly kind: 'bodyInView' }
  | { readonly kind: 'calibrationOk' }
  | { readonly kind: 'calibrationFailed' }
  | { readonly kind: 'moveReady' }
  | { readonly kind: 'recalibrationOk' }
  | { readonly kind: 'recalibrationFailed' }
  | {
      readonly kind: 'repProgress';
      readonly side?: Side;
      readonly sideCount?: number;
      readonly totalCount: number;
    }
  | {
      readonly kind: 'holdProgress';
      readonly side?: Side;
      readonly holdMs: number;
      readonly targetMs: number;
    }
  | { readonly kind: 'holdDone'; readonly side?: Side }
  /** The hold broke (detector hold-broken, or keyboard Space released beyond grace). */
  | { readonly kind: 'holdBroken'; readonly side?: Side }
  | { readonly kind: 'hintShown'; readonly guidance: GuidanceKind }
  | { readonly kind: 'hintCleared'; readonly guidance: GuidanceKind }
  | { readonly kind: 'skip' }
  | { readonly kind: 'setGentler' }
  | { readonly kind: 'setSupportAid'; readonly on: boolean }
  | { readonly kind: 'continueToTitle' }
  | { readonly kind: 'stop' }
  /** The page was hidden: move every pending deadline later by `byMs`. */
  | { readonly kind: 'shiftTime'; readonly byMs: number }
  /** Mid-session camera loss: keyboard input, progress kept. */
  | { readonly kind: 'cameraLost' };
