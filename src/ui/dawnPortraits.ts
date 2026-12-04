import { BLOCK_GAP_VH, MIN_TEXT_PX, PADDING_VH, planRegions } from './hudLayout';
import { LINE_HEIGHT_EM, estimateRegion, glyphWidthEm } from './layoutEstimate';
import type { DisplayViewModel } from './overlayLogic';

/**
 * The Ghost_Portraits of the dawn Dock_Panel (haunted-story Requirement 6.4 and 6.9, design decisions D1,
 * D3, S4 and S7). Three small placeholder shapes, one per ghost in the order Yakshi, Odiyan, Chathan, each
 * with the text "Banished" or "Slipped away" beside it. Drawn in SVG by the overlay, no image file, no
 * sacred symbol, no red. Whether the row is shown is decided here, from the same estimate the overflow
 * tests use, so the tests check what the player gets.
 */

export type PortraitGhost = 'yakshi' | 'odiyan' | 'chathan';

/**
 * One portrait: the ghost it stands for, its fate (which only changes the line style of the shape, since
 * the label carries the meaning) and its label text (from `DAWN_PORTRAIT_LABEL`).
 */
export interface DawnPortrait {
  readonly ghost: PortraitGhost;
  readonly fate: 'banished' | 'escaped';
  readonly label: string;
}

/** The three ghosts' placeholder shapes, abstract on purpose, in a 24 by 24 box. */
export type PortraitShape =
  | { readonly kind: 'ellipse'; readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number }
  | { readonly kind: 'circle'; readonly cx: number; readonly cy: number; readonly r: number }
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number };

export const PORTRAIT_VIEWBOX = 24;
export const PORTRAIT_SHAPES: Readonly<Record<PortraitGhost, PortraitShape>> = Object.freeze({
  yakshi: Object.freeze({ kind: 'ellipse', cx: 12, cy: 12, rx: 6, ry: 10 }),
  odiyan: Object.freeze({ kind: 'circle', cx: 12, cy: 12, r: 8.5 }),
  chathan: Object.freeze({ kind: 'rect', x: 7, y: 2.5, w: 10, h: 19 }),
});

/** The label type size in px: the smallest text size of the game (Requirement 24, criterion 3 of game-session). */
export const PORTRAIT_LABEL_PX = MIN_TEXT_PX;
/** A row is one text line high, and the shape is as high as the line. */
export const PORTRAIT_ROW_PX = LINE_HEIGHT_EM * PORTRAIT_LABEL_PX;
/** The gap between a shape and its label, and between two portraits, in em of the label size. */
export const PORTRAIT_INNER_GAP_EM = 0.5;
export const PORTRAIT_OUTER_GAP_EM = 1.5;
/**
 * The row is omitted below this viewport height. Measured against the dawn Dock_Panel's worst case over
 * the eight Dawn_Result texts: at 1366x650 and 1280x670 it leaves 38 and 41 px under the content, and the
 * row needs 45; at the next size up, 1536x730, it leaves 50 (design decision D3).
 */
export const PORTRAITS_MIN_VIEWPORT_H = 700;

/** The estimated width of the row, in px. */
export function portraitRowWidthPx(portraits: ReadonlyArray<DawnPortrait>): number {
  const em = PORTRAIT_LABEL_PX;
  const items = portraits.map(
    (p) => PORTRAIT_ROW_PX + PORTRAIT_INNER_GAP_EM * em + p.label.length * glyphWidthEm(false) * em,
  );
  return items.reduce((sum, w) => sum + w, 0) + Math.max(0, items.length - 1) * PORTRAIT_OUTER_GAP_EM * em;
}

/**
 * Whether the portraits row fits in the dawn Dock_Panel under what the screen already shows. It needs the
 * viewport to be at least `PORTRAITS_MIN_VIEWPORT_H` high, the dock's estimated height plus one block gap
 * plus the row to stay within the dock's height limit, and the row to be no wider than the dock's inner width.
 * `vm` is the display view model with the Dawn_Result already in it.
 */
export function portraitsFit(
  vm: DisplayViewModel,
  portraits: ReadonlyArray<DawnPortrait>,
  viewportW: number,
  viewportH: number,
): boolean {
  if (vm.screen !== 'dawn' || portraits.length === 0 || viewportH < PORTRAITS_MIN_VIEWPORT_H) return false;
  const plan = planRegions(vm).find((p) => p.region === 'dock');
  if (plan === undefined) return false;
  const est = estimateRegion('dock', plan, viewportW, viewportH, 'dawn');
  const gap = (BLOCK_GAP_VH / 100) * viewportH;
  const heightOk = est.heightPx + gap + PORTRAIT_ROW_PX <= est.availableHeightPx;
  const innerWidth = est.availableWidthPx - 2 * ((PADDING_VH / 100) * viewportH);
  return heightOk && portraitRowWidthPx(portraits) <= innerWidth;
}
