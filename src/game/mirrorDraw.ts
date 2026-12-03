import { LM } from '../detector/landmarks';
import type { Landmark, PoseFrame } from '../detector/types';
import { SHADOW_BONES, SHADOW_COLOUR } from './shadowDraw';
import { SHADOW_LOST_BRIGHTNESS, shadowFromPoseFrame } from './shadowLayout';
import type { ShadowPoint } from './shadowLayout';

/**
 * Skeleton drawing helpers for the Mirror_View (player-feedback Requirement 2.1, 2.2).
 * Pure: no Phaser, no DOM, no clock. The bones and colour are the Shadow's.
 */

/** Alpha of a joint, or a bone with a dimmed end, whose visibility is below the detector's minimum. */
export const DIMMED_ALPHA = 0.35;

/**
 * 1 when the landmark's own visibility is at or above `visibilityMin`, else 0.35.
 * Callers pass the detector's `visibility.min`.
 */
export function jointAlpha(landmark: Pick<Landmark, 'visibility'>, visibilityMin: number): number {
  return landmark.visibility >= visibilityMin ? 1 : DIMMED_ALPHA;
}

export interface MirrorBone {
  readonly from: number;
  readonly to: number;
  readonly alpha: number;
}

/** Colour of the skeleton: the Shadow's pale lavender, never red. */
export const MIRROR_SKELETON_COLOUR = SHADOW_COLOUR;

/**
 * One entry per `SHADOW_BONES` pair, in the same order. A bone is dimmed when
 * either of its joints is dimmed. `jointAlphas` holds one alpha per Shadow joint;
 * a missing entry counts as dimmed.
 */
export function mirrorBones(jointAlphas: ReadonlyArray<number>): ReadonlyArray<MirrorBone> {
  return SHADOW_BONES.map(([from, to]) => {
    const a = jointAlphas[from] ?? DIMMED_ALPHA;
    const b = jointAlphas[to] ?? DIMMED_ALPHA;
    return { from, to, alpha: a < 1 || b < 1 ? DIMMED_ALPHA : 1 };
  });
}

/** The landmark each of the 13 skeleton joints comes from, in `SHADOW_BONES` joint order (the head is the nose). */
const JOINT_LANDMARKS = [
  LM.NOSE,
  LM.LEFT_SHOULDER,
  LM.RIGHT_SHOULDER,
  LM.LEFT_ELBOW,
  LM.RIGHT_ELBOW,
  LM.LEFT_WRIST,
  LM.RIGHT_WRIST,
  LM.LEFT_HIP,
  LM.RIGHT_HIP,
  LM.LEFT_KNEE,
  LM.RIGHT_KNEE,
  LM.LEFT_ANKLE,
  LM.RIGHT_ANKLE,
] as const;

/** The joints of the Live_Frame in the camera image, already mirrored left to right, with one alpha each. */
export interface MirrorSkeleton {
  readonly points: ReadonlyArray<ShadowPoint>;
  /** One per joint: 1, or 0.35 below the visibility threshold; times 0.3 while tracking is lost. */
  readonly jointAlphas: ReadonlyArray<number>;
}

/**
 * The Skeleton_Overlay's joints for a frame that arrived `ageMs` ago (Requirement 2.1, 2.2).
 * Each joint is dimmed by its own landmark's visibility; a lost track dims the whole skeleton.
 * `undefined` when the frame has too few joints. Reads normalised landmarks only.
 */
export function mirrorSkeleton(
  frame: PoseFrame | undefined,
  ageMs: number,
  visibilityMin: number,
): MirrorSkeleton | undefined {
  const joints = shadowFromPoseFrame(frame, ageMs);
  if (frame === undefined || joints === undefined) return undefined;
  const lost = joints.tracking === 'lost' ? SHADOW_LOST_BRIGHTNESS : 1;
  const jointAlphas = JOINT_LANDMARKS.map((index) => {
    const lm = frame.image[index];
    return (lm === undefined ? DIMMED_ALPHA : jointAlpha(lm, visibilityMin)) * lost;
  });
  return { points: joints.points, jointAlphas };
}
