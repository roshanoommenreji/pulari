import type { RenderScreen } from '../session/renderState';
import {
  BLOCK_GAP_VH,
  CALIBRATION_FIGURE_VH,
  PADDING_VH,
  cameraViewRect,
  compactBandRect,
  muteRect,
  panelMaxWidth,
  planRegions,
  regionRect,
} from '../ui/hudLayout';
import type { PlanSource, Rect } from '../ui/hudLayout';
import { estimateRegion } from '../ui/layoutEstimate';
import {
  GHOST_BOXES,
  SUN_PATH_BOX,
  captionBox,
  coverTransform,
  logicalToViewport,
  visibleRect,
} from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import { shadowGapRect } from './shadowLayout';

/**
 * Where the Mirror_View goes (player-feedback Requirement 2, design "Mirror view"). Pure: no Phaser,
 * no DOM, no clock. Every rectangle is in viewport pixels.
 *
 * The joint-only Shadow's helpers keep their names and are re-exported here, so a caller has one
 * import site for the Mirror_View's layout and the skeleton's maths.
 */
export { shadowFits, shadowFromPoseFrame, shadowGapRect } from './shadowLayout';
export { SHADOW_BONES, planShadow, shadowBox } from './shadowDraw';

export type MirrorMode = 'large' | 'step' | 'hidden';

export interface MirrorPlan {
  readonly mode: MirrorMode;
  /** Viewport pixels. `undefined` when `mode` is `hidden`. */
  readonly box: Rect | undefined;
}

/** The Mirror_View shows the camera's own frame, 4:3 (design D1). */
export const MIRROR_ASPECT = 4 / 3;
/** Large_Mode height, as a share of the viewport height (R2.4: 45vh, tolerance 5vh). */
export const LARGE_HEIGHT_FRACTION = 0.45;
export const LARGE_HEIGHT_TOLERANCE = 0.05;
/** Step_Mode height, as a share of the viewport height (R2.5: 30vh, tolerance 3vh). */
export const STEP_HEIGHT_FRACTION = 0.3;
export const STEP_HEIGHT_TOLERANCE = 0.03;
/** Below this height share the Mirror_View is hidden rather than shrunk further (D2). */
export const MIRROR_MIN_HEIGHT_FRACTION = 0.15;
/** Kept free around a Step_Mode box inside the Shadow_Gap, as a share of the gap's smaller side. */
export const STEP_MARGIN_FRACTION = 0.04;
/** Large_Mode keeps this gap, in vh, between its bottom edge and the viewport's bottom edge. */
export const LARGE_INSET_BOTTOM_VH = PADDING_VH;
/** In Large_Mode the screen's text is anchored this far from the top edge, in vh (design: Large_Mode text placement). */
export const LARGE_TEXT_TOP_VH = PADDING_VH;

const PERCENT = 100;
const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

/** A view model as `mirrorRect` reads it: the plan source plus the get-ready figure flag. */
export type MirrorSource = PlanSource & { readonly figure?: 'calibration' | undefined };

/**
 * Where the text of a Large_Mode screen sits while the Mirror_View is large (layout-only decision,
 * design "Large_Mode text placement"): the card, or the get-ready panels, anchored to the top
 * of the viewport, so the strip under the scene stays free for the Mirror_View.
 */
export function largeTextRects(vm: MirrorSource, viewportW: number, viewportH: number): Rect[] {
  const top = (LARGE_TEXT_TOP_VH / PERCENT) * viewportH;
  const pad = (PADDING_VH / PERCENT) * viewportH;
  const gap = (BLOCK_GAP_VH / PERCENT) * viewportH;
  const rects: Rect[] = [];
  for (const plan of planRegions(vm)) {
    const estimate = estimateRegion(vm.layout, plan, viewportW, viewportH);
    if (plan.region === 'card') {
      const area = regionRect('card', viewportW, viewportH);
      const figureH = vm.figure === 'calibration' ? (CALIBRATION_FIGURE_VH / PERCENT) * viewportH + 2 * pad : 0;
      // The card keeps its full allowed width: the calibration figure and the buttons widen it.
      rects.push({ x0: area.x0, x1: area.x1, y0: top, y1: top + Math.max(estimate.heightPx, figureH) });
    } else if (plan.region === 'left' || plan.region === 'right') {
      const band = compactBandRect(viewportW, viewportH);
      const width = Math.min(panelMaxWidth(plan.region, viewportW, viewportH), estimate.widestLinePx);
      // At the top of the viewport the panels keep clear of the two corner buttons: the Left_Panel
      // starts after the Camera view button, the Right_Panel ends before the Mute_Button.
      const x0 =
        plan.region === 'left'
          ? Math.max(band.x0, cameraViewRect(viewportW, viewportH).x1 + gap)
          : Math.min(band.x1, muteRect(viewportW, viewportH).x0 - gap) - width;
      const figureH = vm.figure === 'calibration' && plan.region === 'left' ? (CALIBRATION_FIGURE_VH / PERCENT) * viewportH + 2 * pad : 0;
      rects.push({ x0, x1: x0 + width, y0: top, y1: top + Math.max(estimate.heightPx, figureH) });
    }
  }
  return rects;
}

/**
 * The lowest edge, in viewport pixels, of everything the Mirror_View must stay clear of in Large_Mode:
 * the Sun_Path, the three Ghost_Boxes, the three Caption_Plaques and the Mute_Button.
 */
export function sceneBottom(viewportW: number, viewportH: number): number {
  const t = coverTransform(viewportW, viewportH);
  const visible = visibleRect(viewportW, viewportH);
  const bottoms = [
    logicalToViewport(SUN_PATH_BOX, t).y1,
    muteRect(viewportW, viewportH).y1,
    ...GHOSTS.flatMap((g) => [logicalToViewport(GHOST_BOXES[g], t).y1, logicalToViewport(captionBox(g, visible), t).y1]),
  ];
  return Math.max(...bottoms);
}

function large(vm: MirrorSource, viewportW: number, viewportH: number): MirrorPlan {
  const bottom = viewportH - (LARGE_INSET_BOTTOM_VH / PERCENT) * viewportH;
  const top = Math.max(sceneBottom(viewportW, viewportH), ...largeTextRects(vm, viewportW, viewportH).map((r) => r.y1));
  const wanted = LARGE_HEIGHT_FRACTION * viewportH;
  const height = Math.min(wanted, bottom - top, viewportW / MIRROR_ASPECT);
  if (!(height >= MIRROR_MIN_HEIGHT_FRACTION * viewportH)) return { mode: 'hidden', box: undefined };
  const width = height * MIRROR_ASPECT;
  const cx = viewportW / 2;
  return { mode: 'large', box: { x0: cx - width / 2, x1: cx + width / 2, y0: bottom - height, y1: bottom } };
}

function step(vm: MirrorSource, viewportW: number, viewportH: number): MirrorPlan {
  const gap = shadowGapRect(vm, viewportW, viewportH);
  if (gap === undefined) return { mode: 'hidden', box: undefined };
  const gapW = gap.x1 - gap.x0;
  const gapH = gap.y1 - gap.y0;
  const margin = STEP_MARGIN_FRACTION * Math.min(gapW, gapH);
  const innerW = Math.max(0, gapW - 2 * margin);
  const innerH = Math.max(0, gapH - 2 * margin);
  // D2: shrink the height to what the gap offers, down to the floor; never shrink text, never widen into a panel.
  const height = Math.min(STEP_HEIGHT_FRACTION * viewportH, innerH, innerW / MIRROR_ASPECT);
  if (!(height >= MIRROR_MIN_HEIGHT_FRACTION * viewportH)) return { mode: 'hidden', box: undefined };
  const width = height * MIRROR_ASPECT;
  const cx = (gap.x0 + gap.x1) / 2;
  const y1 = gap.y1 - margin;
  return { mode: 'step', box: { x0: cx - width / 2, x1: cx + width / 2, y0: y1 - height, y1 } };
}

/** Gap kept between the lowest visible text and a Large_Mode Mirror_View, in vh (design D18). */
export const LARGE_TEXT_GAP_VH = 1.5;
/** A measured Large_Mode box shorter than this share of the viewport height falls back to Step_Mode (D18). */
export const LARGE_MEASURED_MIN_FRACTION = 0.3;

/**
 * Refits a planned Large_Mode box below the text's real bottom edge, measured from the DOM
 * (`textBottomPx`, viewport pixels). Keeps the planned box's bottom edge, 4:3 and the horizontal centre; the
 * height is the planned height, or less when the space under the text plus the gap is smaller. Returns
 * `undefined` when that height is under 0.30H: the caller then uses the Step_Mode box (D18).
 */
export function fitBelow(box: Rect, textBottomPx: number, viewportW: number, viewportH: number): Rect | undefined {
  const bottom = viewportH - (LARGE_INSET_BOTTOM_VH / PERCENT) * viewportH;
  const top = textBottomPx + (LARGE_TEXT_GAP_VH / PERCENT) * viewportH;
  const height = Math.min(box.y1 - box.y0, bottom - top, viewportW / MIRROR_ASPECT);
  if (!(height >= LARGE_MEASURED_MIN_FRACTION * viewportH)) return undefined;
  const width = height * MIRROR_ASPECT;
  const cx = viewportW / 2;
  return { x0: cx - width / 2, x1: cx + width / 2, y0: bottom - height, y1: bottom };
}

/** The Step_Mode plan for a screen, used when a measured Large_Mode box does not fit (D18). */
export function stepPlan(vm: MirrorSource, viewportW: number, viewportH: number): MirrorPlan {
  return step(vm, viewportW, viewportH);
}

const HIDDEN: MirrorPlan = { mode: 'hidden', box: undefined };

/**
 * The Mirror_View's mode and box for a screen. `large` on cameraSetup, framing, calibrating and the
 * get-ready step; `step` on the other Compact_Steps; `hidden` on the Intro_Card, breath, dawn, title,
 * notice, mode choice, and always in Keyboard_Mode. The get-ready step is recognised by the
 * view model's calibration figure, which shows exactly while the get-ready line shows.
 */
export function mirrorRect(
  screen: RenderScreen,
  vm: MirrorSource,
  viewportW: number,
  viewportH: number,
  playMode: 'camera' | 'keyboard' = 'camera',
): MirrorPlan {
  if (playMode !== 'camera' || !(viewportW > 0) || !(viewportH > 0)) return HIDDEN;
  switch (screen) {
    case 'cameraSetup':
    case 'framing':
    case 'calibrating':
      return large(vm, viewportW, viewportH);
    case 'move':
      if (vm.layout !== 'compact') return HIDDEN;
      return vm.figure === 'calibration' ? large(vm, viewportW, viewportH) : step(vm, viewportW, viewportH);
    default:
      return HIDDEN;
  }
}
