import { LM } from '../detector/landmarks';
import type { Landmark, PoseFrame } from '../detector/types';
import { compactBandRect, panelMaxWidth, planRegions } from '../ui/hudLayout';
import type { PlanSource, Rect } from '../ui/hudLayout';
import { estimateRegion } from '../ui/layoutEstimate';

/**
 * The player Shadow (haunted-ui-and-audio Requirement 12). Pure: no Phaser, no
 * DOM, no clock. The SessionController builds `ShadowJoints` from the latest
 * PoseFrame and hands it to the scene beside the RenderState, so `src/session`
 * never sees pose data.
 */

/** No pose frame for this long, or a mean joint visibility under `SHADOW_MIN_VISIBILITY`, means tracking is lost (12.6). */
export const SHADOW_LOST_AFTER_MS = 600;
export const SHADOW_MIN_VISIBILITY = 0.5;
/** The Shadow is drawn only when the Shadow_Gap is at least this share of the viewport width (12.2, 12.3). */
export const SHADOW_MIN_GAP_FRACTION = 0.15;
/** The scene draws a lost Shadow at this share of its brightness (12.6). */
export const SHADOW_LOST_BRIGHTNESS = 0.3;
/** The synthesised head sits this many shoulder widths above the shoulder midpoint. */
const HEAD_RISE = 0.7;

/**
 * The 13 joints, in this order: head, then left and right (anatomical, before
 * mirroring) shoulder, elbow, wrist, hip, knee, ankle.
 */
export const SHADOW_JOINT_COUNT = 13;

export interface ShadowPoint {
  /** 0 to 1 across the camera image, already mirrored left to right. */
  readonly x: number;
  /** 0 to 1 down the camera image. */
  readonly y: number;
}

export interface ShadowJoints {
  readonly points: ReadonlyArray<ShadowPoint>;
  readonly tracking: 'ok' | 'lost';
}

const BODY_INDICES = [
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

function finite(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

function visibilityOf(lm: Landmark): number {
  return finite(lm.visibility);
}

/**
 * Builds the Shadow from a PoseFrame and the age of that frame in ms (now minus
 * the time it arrived). Only normalised joints are kept, so no pixel data
 * leaves the pose layer. Returns `undefined` when there is no frame.
 */
export function shadowFromPoseFrame(frame: PoseFrame | undefined, ageMs: number): ShadowJoints | undefined {
  if (frame === undefined || frame.image.length <= LM.RIGHT_ANKLE) return undefined;
  const ls = frame.image[LM.LEFT_SHOULDER];
  const rs = frame.image[LM.RIGHT_SHOULDER];
  const nose = frame.image[LM.NOSE];
  if (ls === undefined || rs === undefined || nose === undefined) return undefined;
  const midX = (finite(ls.x) + finite(rs.x)) / 2;
  const midY = (finite(ls.y) + finite(rs.y)) / 2;
  const width = Math.hypot(finite(ls.x) - finite(rs.x), finite(ls.y) - finite(rs.y));
  const points: ShadowPoint[] = [{ x: 1 - midX, y: midY - HEAD_RISE * width }];
  let visibilitySum = visibilityOf(nose);
  for (const index of BODY_INDICES) {
    const lm = frame.image[index];
    if (lm === undefined) return undefined;
    points.push({ x: 1 - finite(lm.x), y: finite(lm.y) });
    visibilitySum += visibilityOf(lm);
  }
  const meanVisibility = visibilitySum / SHADOW_JOINT_COUNT;
  const lost = !(ageMs < SHADOW_LOST_AFTER_MS) || meanVisibility < SHADOW_MIN_VISIBILITY;
  return { points, tracking: lost ? 'lost' : 'ok' };
}

/**
 * The Shadow_Gap in pixels: the space between the text-fitted Left_Panel and
 * Right_Panel of a Compact_Step (12.4). The panels sit in the bottom corners of
 * the Compact_Band, each as wide as its estimated text, at most its cap, so the
 * gap never overlaps either one. `undefined` when the view model is not a
 * Compact_Step.
 */
export function shadowGapRect(vm: PlanSource, viewportW: number, viewportH: number): Rect | undefined {
  if (vm.layout !== 'compact') return undefined;
  const band = compactBandRect(viewportW, viewportH);
  const plans = planRegions(vm);
  const fitted = (region: 'left' | 'right'): number => {
    const plan = plans.find((p) => p.region === region);
    if (plan === undefined) return 0;
    const estimate = estimateRegion('compact', plan, viewportW, viewportH);
    return Math.min(panelMaxWidth(region, viewportW, viewportH), estimate.widestLinePx);
  };
  const x0 = band.x0 + fitted('left');
  const x1 = band.x1 - fitted('right');
  return { x0, x1: Math.max(x0, x1), y0: band.y0, y1: band.y1 };
}

/** True when the Shadow may be drawn: the gap is at least 15% of the viewport width (12.2, 12.3). */
export function shadowFits(gap: Rect | undefined, viewportW: number): boolean {
  return gap !== undefined && gap.x1 - gap.x0 >= SHADOW_MIN_GAP_FRACTION * viewportW;
}

/** Brightness of the Shadow: 1 while tracking, 0.3 while lost. */
export function shadowBrightness(shadow: ShadowJoints): number {
  return shadow.tracking === 'lost' ? SHADOW_LOST_BRIGHTNESS : 1;
}
