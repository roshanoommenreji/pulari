import type { OverlayViewModel } from '../session/viewModel';
import { BLOCK_GAP_VH, COMPACT_FIGURE_MAX_VH, COMPACT_FIGURE_MIN_VH, planRegions } from './hudLayout';
import { estimateRegion } from './layoutEstimate';

const PERCENT = 100;

/**
 * The height in pixels of the small move figure above the count of a
 * Compact_Step, or 0 when it does not fit (the figure is then left out).
 * Pure. The room is what the Right_Panel's estimated content leaves free in
 * the Compact_Band, with the figure and one block gap added to the panel. No
 * text shrinks and nothing else moves for the figure.
 */
export function compactFigureHeightPx(vm: OverlayViewModel, viewportW: number, viewportH: number): number {
  if (vm.moveFigure?.size !== 'compact') return 0;
  const plan = planRegions(vm).find((p) => p.region === 'right');
  if (plan === undefined) return 0;
  const estimate = estimateRegion(vm.layout, plan, viewportW, viewportH);
  const gap = (BLOCK_GAP_VH / PERCENT) * viewportH;
  const room = estimate.availableHeightPx - estimate.heightPx - gap;
  const height = Math.min(room, (COMPACT_FIGURE_MAX_VH / PERCENT) * viewportH);
  return height >= (COMPACT_FIGURE_MIN_VH / PERCENT) * viewportH ? Math.floor(height) : 0;
}
