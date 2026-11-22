/**
 * Pose_Frame validation and sanitizing (Requirement 1).
 * Pure functions. A rejected frame produces no move events.
 */
import { LANDMARK_COUNT } from './landmarks';
import type { Landmark, PoseFrame } from './types';

export type FrameRejection =
  | 'landmark-count'
  | 'world-count'
  | 'image-size'
  | 'timestamp-invalid'
  | 'timestamp-order';

export type FrameCheck =
  | { readonly ok: true; readonly frame: PoseFrame }
  | { readonly ok: false; readonly reason: FrameRejection };

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * Copies a landmark. A landmark with a non-finite coordinate or visibility gets
 * a Visibility_Score of 0 and zeroed coordinates, so no NaN or Infinity reaches
 * later arithmetic (1.6).
 */
export function sanitizeLandmark(lm: Landmark): Landmark {
  const finite =
    Number.isFinite(lm.x) &&
    Number.isFinite(lm.y) &&
    Number.isFinite(lm.z) &&
    Number.isFinite(lm.visibility);
  if (!finite) return { x: 0, y: 0, z: 0, visibility: 0 };
  return { x: lm.x, y: lm.y, z: lm.z, visibility: lm.visibility };
}

/**
 * Validates a frame against the previous accepted timestamp (1.4, 1.5, 1.9) and
 * returns a sanitized copy (1.6). The input is not modified.
 */
export function validateFrame(frame: PoseFrame, previousTimestampMs?: number): FrameCheck {
  if (!Number.isFinite(frame.timestampMs)) return { ok: false, reason: 'timestamp-invalid' };
  if (previousTimestampMs !== undefined && frame.timestampMs <= previousTimestampMs) {
    return { ok: false, reason: 'timestamp-order' };
  }
  if (!isPositiveFinite(frame.imageSize.width) || !isPositiveFinite(frame.imageSize.height)) {
    return { ok: false, reason: 'image-size' };
  }
  if (frame.image.length !== LANDMARK_COUNT) return { ok: false, reason: 'landmark-count' };
  if (frame.world !== undefined && frame.world.length !== LANDMARK_COUNT) {
    return { ok: false, reason: 'world-count' };
  }
  const sanitized: PoseFrame = {
    timestampMs: frame.timestampMs,
    imageSize: { width: frame.imageSize.width, height: frame.imageSize.height },
    image: frame.image.map(sanitizeLandmark),
    ...(frame.world !== undefined ? { world: frame.world.map(sanitizeLandmark) } : {}),
  };
  return { ok: true, frame: sanitized };
}
