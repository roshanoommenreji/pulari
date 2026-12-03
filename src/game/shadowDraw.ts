import type { Rect } from '../ui/hudLayout';
import { shadowBrightness, shadowFits } from './shadowLayout';
import type { ShadowJoints } from './shadowLayout';

/**
 * Drawing maths for the player Shadow (haunted-ui-and-audio Requirement 12).
 * Pure: no Phaser, no DOM, no clock. Everything is in viewport pixels; the
 * scene converts to its logical space.
 */

/** The Shadow's pale lavender, shared with the Mirror_View skeleton. */
export const SHADOW_COLOUR = 0xd8d3e6;

/** The figure box is this wide for its height (width over height). */
export const SHADOW_ASPECT = 0.6;
/** Kept free around the figure inside the Shadow_Gap, as a share of the gap's smaller side. */
export const SHADOW_MARGIN_FRACTION = 0.04;

/**
 * The 14 bones as pairs of joint indices. Joints: 0 head, 1 left shoulder,
 * 2 right shoulder, 3 left elbow, 4 right elbow, 5 left wrist, 6 right wrist,
 * 7 left hip, 8 right hip, 9 left knee, 10 right knee, 11 left ankle, 12 right ankle.
 */
export const SHADOW_BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [3, 5],
  [2, 4],
  [4, 6],
  [1, 7],
  [2, 8],
  [7, 8],
  [7, 9],
  [9, 11],
  [8, 10],
  [10, 12],
];

export interface ShadowPixelPoint {
  readonly x: number;
  readonly y: number;
}

export interface ShadowPlan {
  /** The box the figure is drawn in; every joint lies inside it. */
  readonly box: Rect;
  readonly joints: ReadonlyArray<ShadowPixelPoint>;
  readonly bones: ReadonlyArray<readonly [number, number]>;
  /** 1 while tracking, 0.3 while lost. */
  readonly brightness: number;
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** The largest box of `SHADOW_ASPECT`, centred in the gap less its margin. */
export function shadowBox(gap: Rect): Rect {
  const w = gap.x1 - gap.x0;
  const h = gap.y1 - gap.y0;
  const margin = SHADOW_MARGIN_FRACTION * Math.min(w, h);
  const innerW = Math.max(0, w - 2 * margin);
  const innerH = Math.max(0, h - 2 * margin);
  const boxH = Math.min(innerH, innerW / SHADOW_ASPECT);
  const boxW = boxH * SHADOW_ASPECT;
  const cx = (gap.x0 + gap.x1) / 2;
  const cy = (gap.y0 + gap.y1) / 2;
  return { x0: cx - boxW / 2, x1: cx + boxW / 2, y0: cy - boxH / 2, y1: cy + boxH / 2 };
}

/**
 * Maps the joints (0 to 1 across the camera image, already mirrored) into the
 * box inside the gap. `undefined` when there is no Shadow, the joints are
 * incomplete, or the gap is under 15% of the viewport width (12.2, 12.3).
 */
export function planShadow(shadow: ShadowJoints | undefined, gap: Rect | undefined, viewportW: number): ShadowPlan | undefined {
  if (shadow === undefined || gap === undefined || !shadowFits(gap, viewportW)) return undefined;
  if (shadow.points.length !== 13) return undefined;
  const box = shadowBox(gap);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const joints = shadow.points.map((p) => ({ x: box.x0 + clamp01(p.x) * w, y: box.y0 + clamp01(p.y) * h }));
  return { box, joints, bones: SHADOW_BONES, brightness: shadowBrightness(shadow) };
}
