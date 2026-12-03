// Haunted UI and audio, task 4.5 (Requirements 13.6, 14.7): the Mute_Button's box (top right, a
// 1.9 em square at the button label size, 2vh from the edges) stays clear of the Sun_Path, the three
// Ghost_Boxes, the three Caption_Plaque boxes, the Compact_Band, the Intro_Card_Region, the centred
// card and the three Dock_Panels, at the eight Fit_Sizes and at aspects 1.53 and 2.25. Pure, node environment.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SUN_PATH_BOX,
  captionBox,
  coverTransform,
  logicalToViewport,
  visibleRect,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { largeTextRects, mirrorRect } from '../../src/game/mirrorLayout';
import { renderOf } from '../../src/game/mirrorView.testSupport';
import type { RenderScreen, MoveRenderSubState } from '../../src/session/renderState';
import { toViewModel } from '../../src/session/viewModel';
import {
  BUTTON_MIN_HEIGHT_EM,
  MUTE_INSET_VH,
  cameraViewRect,
  cardRect,
  compactBandRect,
  dockRect,
  introRegionRect,
  muteRect,
  typePx,
} from '../../src/ui/hudLayout';

function largeScreen(screen: RenderScreen, subState: MoveRenderSubState = 'playing') {
  return renderOf(screen, subState);
}

const SIZES: ReadonlyArray<readonly [string, number, number]> = [
  ['1366 by 768 (16:9)', 1366, 768],
  ['1920 by 1080 (16:9)', 1920, 1080],
  ['1280 by 800 (16:10)', 1280, 800],
  ['1600 by 800 (2:1)', 1600, 800],
  ['1366 by 650', 1366, 650],
  ['1536 by 730', 1536, 730],
  ['1920 by 945', 1920, 945],
  ['1280 by 670', 1280, 670],
  ['1530 by 1000 (aspect 1.53)', 1530, 1000],
  ['1800 by 800 (aspect 2.25)', 1800, 800],
];

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

const SUN_COLUMN = { x0: 840, x1: 1080 } as const;
const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

/** The Caption_Plaque of a ghost: the real captionBox of storyMath.ts, with no Mute_Button given, so the test proves the clearance. */
function plaque(ghost: GhostName, w: number, h: number): Box {
  return captionBox(ghost, visibleRect(w, h));
}

describe('muteRect', () => {
  it('is a 1.9 em square at the button label size, 2vh from the top and right edges', () => {
    for (const [, w, h] of SIZES) {
      const r = muteRect(w, h);
      const side = BUTTON_MIN_HEIGHT_EM * typePx('button', h);
      expect(r.x1 - r.x0).toBeCloseTo(side, 6);
      expect(r.y1 - r.y0).toBeCloseTo(side, 6);
      expect(w - r.x1).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
      expect(r.y0).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
    }
  });

  it('is at least 32 px wide at the smallest size (the button label floor, times 1.9)', () => {
    const r = muteRect(1280, 670);
    expect(r.x1 - r.x0).toBeGreaterThanOrEqual(32);
  });
});

describe.each(SIZES)('the Mute_Button box at %s', (_label, w, h) => {
  const mute = muteRect(w, h);
  const t = coverTransform(w, h);

  it('lies inside the viewport', () => {
    expect(mute.x0).toBeGreaterThanOrEqual(0);
    expect(mute.y0).toBeGreaterThanOrEqual(0);
    expect(mute.x1).toBeLessThanOrEqual(w);
    expect(mute.y1).toBeLessThanOrEqual(h);
  });

  it('is clear of the Sun_Path box', () => {
    expect(intersects(mute, logicalToViewport(SUN_PATH_BOX, t))).toBe(false);
  });

  it.each(GHOSTS)('is clear of the %s box', (g) => {
    expect(intersects(mute, logicalToViewport(GHOST_BOXES[g], t))).toBe(false);
  });

  it.each(GHOSTS)('is clear of the %s Caption_Plaque, which lies outside x 840 to 1080', (g) => {
    const p = plaque(g, w, h);
    expect(p.x1 <= SUN_COLUMN.x0 || p.x0 >= SUN_COLUMN.x1).toBe(true);
    expect(intersects(mute, logicalToViewport(p, t))).toBe(false);
  });

  it('is clear of the Compact_Band and the Intro_Card_Region', () => {
    expect(intersects(mute, compactBandRect(w, h))).toBe(false);
    expect(intersects(mute, introRegionRect(w, h))).toBe(false);
  });

  it('is clear of the centred card and of the title, breath and dawn Dock_Panels', () => {
    expect(intersects(mute, cardRect(w, h))).toBe(false);
    expect(intersects(mute, dockRect('title', w, h))).toBe(false);
    expect(intersects(mute, dockRect('breath', w, h))).toBe(false);
    expect(intersects(mute, dockRect('dawn', w, h))).toBe(false);
  });
});

// player-feedback task 1.3 (Requirements 2.7, 2.9; design D3, D11): the Camera view button is the
// Mute_Button's size, one block gap below it in the same right-hand column.
describe.each(SIZES)('the Camera view button box at %s', (_label, w, h) => {
  const box = cameraViewRect(w, h);
  const mute = muteRect(w, h);
  const t = coverTransform(w, h);

  it('is the Mute_Button\'s size, 2vh from the top and left edges, inside the viewport', () => {
    expect(box.x1 - box.x0).toBeCloseTo(mute.x1 - mute.x0, 6);
    expect(box.y1 - box.y0).toBeCloseTo(mute.y1 - mute.y0, 6);
    expect(box.x0).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
    expect(box.y0).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
    expect(box.x1).toBeLessThanOrEqual(w);
    expect(box.y1).toBeLessThanOrEqual(h);
  });

  it('does not overlap the Mute_Button', () => {
    expect(intersects(box, mute)).toBe(false);
  });

  it('is clear of the Sun_Path, the three Ghost_Boxes and the three Caption_Plaques', () => {
    expect(intersects(box, logicalToViewport(SUN_PATH_BOX, t))).toBe(false);
    for (const g of GHOSTS) {
      expect(intersects(box, logicalToViewport(GHOST_BOXES[g], t))).toBe(false);
      expect(intersects(box, logicalToViewport(plaque(g, w, h), t))).toBe(false);
    }
  });

  it('is clear of the Compact_Band, the Intro_Card_Region, the centred card and the Dock_Panels', () => {
    expect(intersects(box, compactBandRect(w, h))).toBe(false);
    expect(intersects(box, introRegionRect(w, h))).toBe(false);
    expect(intersects(box, cardRect(w, h))).toBe(false);
    expect(intersects(box, dockRect('title', w, h))).toBe(false);
    expect(intersects(box, dockRect('breath', w, h))).toBe(false);
    expect(intersects(box, dockRect('dawn', w, h))).toBe(false);
  });

  it('is clear of the Mirror_View in Large_Mode and of the top-anchored text of a large screen', () => {
    const viewModels = [
      toViewModel(largeScreen('framing')),
      toViewModel(largeScreen('calibrating')),
      toViewModel(largeScreen('move', 'getReady')),
    ];
    for (const vm of viewModels) {
      const plan = mirrorRect(vm.screen, vm, w, h);
      expect(plan.mode).toBe('large');
      if (plan.box !== undefined) expect(intersects(box, plan.box)).toBe(false);
      for (const r of largeTextRects(vm, w, h)) expect(intersects(box, r)).toBe(false);
    }
  });
});

describe('the logical scene is the one the boxes are mapped from', () => {
  it('is 1920 by 1080', () => {
    expect([LOGICAL_WIDTH, LOGICAL_HEIGHT]).toEqual([1920, 1080]);
  });
});
