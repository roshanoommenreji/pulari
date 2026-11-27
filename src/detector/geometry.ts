/**
 * Pure geometry helpers. No DOM, no Phaser, no MediaPipe.
 * Image-space callers set z = 0 and use Aspect_Corrected_Space (see toAspectCorrected).
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** Degrees in a half turn. Radians to degrees is DEG_PER_RAD. */
const HALF_TURN_DEG = 180;
export const DEG_PER_RAD = HALF_TURN_DEG / Math.PI;

export function vec3(x: number, y: number, z = 0): Vec3 {
  return { x, y, z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale(a: Vec3, k: number): Vec3 {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function length(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function distance(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

/** Shortest distance from point `p` to the segment `a`-`b`. A zero-length segment is the point `a`. */
export function distanceToSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const lenSq = dot(ab, ab);
  if (lenSq === 0) return distance(p, a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / lenSq));
  return distance(p, add(a, scale(ab, t)));
}

/**
 * Interior angle at `b` between arms b->a and b->c, in degrees, range [0, 180].
 * Returns undefined when either arm has length at most `minArm`
 * (config geometry.minArmLength), or when an input is not finite.
 */
export function angleAt(a: Vec3, b: Vec3, c: Vec3, minArm: number): number | undefined {
  const ba = sub(a, b);
  const bc = sub(c, b);
  const lenBa = length(ba);
  const lenBc = length(bc);
  if (!Number.isFinite(lenBa) || !Number.isFinite(lenBc)) return undefined;
  if (lenBa <= minArm || lenBc <= minArm) return undefined;
  return Math.atan2(length(cross(ba, bc)), dot(ba, bc)) * DEG_PER_RAD;
}

/** Normalised image point to pixel space, so angles and distances are not distorted by aspect ratio. */
export function toAspectCorrected(p: Vec2, size: ImageSize): Vec2 {
  return { x: p.x * size.width, y: p.y * size.height };
}
