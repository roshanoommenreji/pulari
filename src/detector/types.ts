/** Anatomical side of the player's body, not the side of the screen. */
export type Side = 'left' | 'right';

export type PlayMode = 'standing' | 'seated';

/** Moves counted as repetitions. */
export type RepMoveId =
  | 'gaja-vadivu'
  | 'ashva-vadivu'
  | 'kalari-leg-swing'
  | 'side-dodge';

/** Moves held for a time. */
export type HoldMoveId =
  | 'pranamasana'
  | 'hasta-uttanasana'
  | 'standing-forward-bend'
  | 'virabhadrasana-ii'
  | 'vrikshasana';

export type MoveId = RepMoveId | HoldMoveId;

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface PoseFrame {
  timestampMs: number;
  imageSize: { width: number; height: number };
  /** 33 landmarks, normalised 0..1, unmirrored. */
  image: readonly Landmark[];
  /** 33 landmarks, metres, hip-centred. */
  world?: readonly Landmark[];
}

export type GuidanceKind =
  | 'body-not-in-view'
  | 'too-close'
  | 'low-visibility'
  | 'keep-feet-grounded'
  | 'foot-near-knee';

/**
 * Events carry data only. They have no display text, no failure flag and no
 * severity field. Each timestamp is that of the frame or tick that caused it.
 */
export type DetectorEvent =
  | {
      type: 'rep-completed';
      moveId: MoveId;
      count: number;
      side?: Side;
      sideCount?: number;
      timestampMs: number;
    }
  | {
      type: 'hold-progress';
      moveId: HoldMoveId;
      holdMs: number;
      targetMs: number;
      side?: Side;
      timestampMs: number;
    }
  | { type: 'hold-complete'; moveId: HoldMoveId; side?: Side; timestampMs: number }
  | { type: 'hold-broken'; moveId: HoldMoveId; timestampMs: number }
  | { type: 'guidance'; kind: GuidanceKind; timestampMs: number }
  | { type: 'guidance-cleared'; kind: GuidanceKind; timestampMs: number }
  | { type: 'calibration-complete'; profile: CalibrationProfile; timestampMs: number }
  | { type: 'calibration-failed'; timestampMs: number };

export type JointName =
  | 'kneeLeft'
  | 'kneeRight'
  | 'hipFlexionLeft'
  | 'hipFlexionRight'
  | 'elbowLeft'
  | 'elbowRight'
  | 'shoulderLeft'
  | 'shoulderRight';

/** Plain, JSON-safe data held in memory only. */
export interface CalibrationProfile {
  /** Normalised image coordinates. */
  torsoCentre: { x: number; y: number };
  /** Normalised image coordinates. */
  shoulderMidpoint: { x: number; y: number };
  /** Fraction of image height. */
  shoulderWidth: number;
  /** Normalised y, present when the hips were visible. */
  hipHeight?: number;
  /** Degrees. */
  neutralAngles: Partial<Record<JointName, number>>;
}

export interface HoldStartOptions {
  moveId: HoldMoveId;
  /** Game-supplied Hold_Target in milliseconds. */
  targetMs?: number;
  /** A chair or wall was declared. */
  supportAid?: boolean;
  /** Front knee or standing leg for sided holds. */
  side?: Side;
}

export type ProfileResult =
  | { ok: true }
  | { ok: false; field: string; reason: string };
