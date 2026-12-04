/**
 * Where the dawn Captions go, now that the dawn Dock_Panel is 92vw by 58vh (haunted-story task 2.6,
 * design "Dawn layout"). Pure. The panel is bottom-centred and as wide as the viewport nearly allows,
 * so its top edge is the line the plaques and the upper part of each ghost must stay above.
 */
import { captionBox, coverTransform, visibleRect } from './assets/storyMath';
import type { Box, GhostName } from './assets/storyMath';
import { DOCK_INSET_BOTTOM_VH, DOCK_PANEL_DAWN } from '../ui/hudLayout';

/** The top edge of the largest dawn Dock_Panel as a share of the viewport height (0.40). */
export const DAWN_PANEL_TOP_FRACTION = 1 - (DOCK_INSET_BOTTOM_VH + DOCK_PANEL_DAWN.maxHeightVh) / 100;

/** The top edge of the largest dawn Dock_Panel, in logical scene px, for a window of this size. */
export function dawnPanelTopY(viewportW: number, viewportH: number): number {
  const t = coverTransform(viewportW, viewportH);
  return (DAWN_PANEL_TOP_FRACTION * viewportH - t.offsetY) / t.scale;
}

/** The Caption_Plaque of a ghost at dawn: `captionBox` kept above the dawn Dock_Panel. */
export function dawnCaptionBox(ghost: GhostName, viewportW: number, viewportH: number): Box {
  return captionBox(ghost, visibleRect(viewportW, viewportH), undefined, dawnPanelTopY(viewportW, viewportH));
}
