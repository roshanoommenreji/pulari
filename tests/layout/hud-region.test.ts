// Requirement 24, criteria 11 to 14 (design: Overlay layout, Layout tests). Pure, node environment.
// The Sun_Path box and the three Ghost_Boxes are mapped from the 1920 by 1080 logical canvas to
// the viewport with the cover transform (coverTransform) and compared with the Compact_Band. The Intro_Card_Region
// is exempt from the comparison (R24.12, R24.13): it may cover the sun and the ghosts.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  SUN_PATH_BOX,
  coverTransform,
  logicalToViewport,
} from '../../src/game/assets/storyMath';
import type { Box } from '../../src/game/assets/storyMath';
import {
  COMPACT_BAND,
  INTRO_CARD_REGION,
  MIN_TEXT_PX,
  compactBandRect,
  introRegionRect,
  meterSpaceFor,
  panelMaxWidth,
  planRegions,
  toPixels,
  typePx,
} from '../../src/ui/hudLayout';
import type { PlanSource, RegionPlan } from '../../src/ui/hudLayout';
import { estimateRegion } from '../../src/ui/layoutEstimate';
import { mirrorRect } from '../../src/game/mirrorLayout';
import type { MoveId } from '../../src/detector';
import type { RenderState } from '../../src/session/renderState';
import { ROUTINE } from '../../src/session/routine';
import type { RoutineItem } from '../../src/session/routine';
import { INTRO_TEXTS } from '../../src/session/texts';
import { toViewModel } from '../../src/session/viewModel';

/**
 * The eight Fit_Sizes plus the two ends of the supported aspect range, 1.53 and 2.25
 * (haunted-ui-and-audio, Requirement 2). 4:3 is below the range and no longer tested here.
 * The band is 0.38 of the height (y0 0.60).
 */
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

/** Two rectangles intersect when they overlap by more than a shared edge. */
function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

const EPS = 1e-6;

function inside(box: Box, w: number, h: number): boolean {
  return box.x0 >= -EPS && box.y0 >= -EPS && box.x1 <= w + EPS && box.y1 <= h + EPS;
}

function sceneBoxes(w: number, h: number): Record<string, Box> {
  const t = coverTransform(w, h);
  return {
    sun: logicalToViewport(SUN_PATH_BOX, t),
    yakshi: logicalToViewport(GHOST_BOXES.yakshi, t),
    odiyan: logicalToViewport(GHOST_BOXES.odiyan, t),
    chathan: logicalToViewport(GHOST_BOXES.chathan, t),
  };
}

describe.each(SIZES)('layout at %s', (_label, w, h) => {
  const boxes = sceneBoxes(w, h);
  const band = compactBandRect(w, h);

  it.each(Object.entries(boxes))('the %s box does not intersect the Compact_Band (R24.11, R24.13)', (_name, box) => {
    expect(intersects(box, band)).toBe(false);
  });

  it.each(Object.entries(boxes))('the %s box lies inside the viewport (R24.14)', (_name, box) => {
    expect(inside(box, w, h)).toBe(true);
  });

  it('the Compact_Band and the Intro_Card_Region lie inside the viewport', () => {
    expect(inside(band, w, h)).toBe(true);
    expect(inside(introRegionRect(w, h), w, h)).toBe(true);
  });

  it('the Intro_Card_Region is exempt: it may cover the sun, and the test does not compare it', () => {
    // The full-width card reaches up to 18% of the height, above the lowest sun edge.
    expect(intersects(boxes['sun'] as Box, introRegionRect(w, h))).toBe(true);
  });
});

describe('the Compact_Band is not higher than the sun allows (R24.13)', () => {
  it('has its top edge below the lowest sun edge at every tested size, with room to spare', () => {
    for (const [, w, h] of SIZES) {
      const sun = sceneBoxes(w, h)['sun'] as Box;
      expect(compactBandRect(w, h).y0).toBeGreaterThan(sun.y1);
    }
  });
});

// The Right_Panel with the Form_Meter (player-feedback R2.9, R4.1, R4.3, R4.5, task 3.5). The panel sits in the
// bottom-right corner of the Compact_Band, as wide as its widest line (at most 34%) and as tall as its estimate.
function rightPanelRect(vm: PlanSource, w: number, h: number): Box {
  const band = compactBandRect(w, h);
  const plan = planRegions(vm).find((p) => p.region === 'right') as RegionPlan;
  const e = estimateRegion('compact', plan, w, h);
  const width = Math.min(panelMaxWidth('right', w, h), e.widestLinePx);
  return { x0: band.x1 - width, x1: band.x1, y0: band.y1 - e.heightPx, y1: band.y1 };
}

/** A playing step of a move, as the real view model sees it. */
function playingState(moveId: MoveId): RenderState {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(moveId);
  return {
    screen: 'move',
    mode: 'camera',
    story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
    gentler: false,
    supportAid: false,
    move: {
      moveId,
      displayName: INTRO_TEXTS[moveId].displayName,
      position: { index: 0, of: 9 },
      subState: 'playing',
      side: undefined,
      progressFraction: 0.5,
      reps: item.kind === 'reps' ? { done: 5, target: 5 } : undefined,
      hold: item.kind === 'hold' ? { heldMs: 10000, targetMs: 10000 } : undefined,
      introCountdownS: undefined,
      getReadyCountdownS: undefined,
      movingOnCountdownS: undefined,
      showSupportToggle: false,
    },
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: true,
    stoppedNotice: false,
  };
}

function counted(): RenderState {
  return playingState('gaja-vadivu');
}

describe.each(SIZES)('the Right_Panel with the meter at %s', (_label, w, h) => {
  const meterCases = [
    ['a rep move with the Lunge_Hint', 'ashva-vadivu'],
    ['a rep move without a hint', 'gaja-vadivu'],
    ['a hold move', 'vrikshasana'],
  ] as const;

  it.each(meterCases)('%s: fits its 34%% width, stays in the band and clear of the sun, the ghosts and the Mirror_View', (_n, moveId) => {
    const item = ROUTINE.find((r) => r.moveId === moveId) as RoutineItem;
    const state = playingState(moveId);
    const vm: PlanSource = { ...toViewModel(state), meter: meterSpaceFor(item.kind, moveId === 'ashva-vadivu') };
    const plan = planRegions(vm).find((p) => p.region === 'right') as RegionPlan;
    // The meter is part of what is measured.
    expect(plan.blocks.length).toBeGreaterThan(1);
    const e = estimateRegion('compact', plan, w, h);
    expect(e.fitsWidth, `widest line ${e.widestLinePx} of ${e.availableWidthPx}`).toBe(true);
    expect(e.fitsHeight, `height ${e.heightPx} of ${e.availableHeightPx}`).toBe(true);

    const panel = rightPanelRect(vm, w, h);
    expect(inside(panel, w, h)).toBe(true);
    for (const [name, box] of Object.entries(sceneBoxes(w, h))) {
      expect(intersects(panel, box), `Right_Panel meets the ${name} box`).toBe(false);
    }
    const mirror = mirrorRect('move', vm, w, h);
    expect(mirror.mode).toBe('step');
    if (mirror.box !== undefined) {
      expect(intersects(panel, mirror.box), 'Right_Panel meets the Mirror_View').toBe(false);
      for (const [name, box] of Object.entries(sceneBoxes(w, h))) {
        expect(intersects(mirror.box, box), `Mirror_View meets the ${name} box`).toBe(false);
      }
      // The Left_Panel text is also clear of the Mirror_View.
      const left = planRegions(vm).find((p) => p.region === 'left') as RegionPlan;
      const le = estimateRegion('compact', left, w, h);
      const band = compactBandRect(w, h);
      const leftBox: Box = {
        x0: band.x0,
        x1: band.x0 + Math.min(panelMaxWidth('left', w, h), le.widestLinePx),
        y0: band.y1 - le.heightPx,
        y1: band.y1,
      };
      expect(intersects(leftBox, mirror.box), 'Left_Panel meets the Mirror_View').toBe(false);
    }
  });

  it('text keeps the 32 px floor: no text shrinks to make the meter fit', () => {
    expect(typePx('body', h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
    expect(typePx('count', h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
  });
});

describe('controls: the checks can fail', () => {
  it('a Right_Panel made taller than the band is reported as not fitting', () => {
    const tall: PlanSource = { ...toViewModel(counted()), meter: { bar: true, lines: Array.from({ length: 12 }, () => 'Keep your back leg long.') } };
    const plan = planRegions(tall).find((p) => p.region === 'right') as RegionPlan;
    expect(estimateRegion('compact', plan, 1366, 768).fitsHeight).toBe(false);
  });

  it('a band that starts too high (0.40) intersects the sun at 1366 by 768 and at every other size', () => {
    for (const [, w, h] of SIZES) {
      const tooHigh = toPixels({ ...COMPACT_BAND, y0: 0.4 }, w, h);
      expect(intersects(sceneBoxes(w, h)['sun'] as Box, tooHigh)).toBe(true);
    }
  });

  it('a band that starts at 0.45 still intersects the sun at 1600 by 800, where the roofline is at 46%', () => {
    const tooHigh = toPixels({ ...COMPACT_BAND, y0: 0.45 }, 1600, 800);
    expect(intersects(sceneBoxes(1600, 800)['sun'] as Box, tooHigh)).toBe(true);
  });

  it('a band that starts too high also reaches the ghosts of the old layout (y 0.4)', () => {
    const tooHigh = toPixels({ ...COMPACT_BAND, y0: 0.4 }, 1366, 768);
    expect(intersects(sceneBoxes(1366, 768)['yakshi'] as Box, tooHigh)).toBe(true);
  });

  it('at 21:9 (2520 by 1080, beyond the range) the top crop stays 120 and the Sun_Path box is still whole', () => {
    const sun = sceneBoxes(2520, 1080)['sun'] as Box;
    expect(inside(sun, 2520, 1080)).toBe(true);
    const t = coverTransform(2520, 1080);
    expect(t.cropTop).toBeCloseTo(120, 6);
    expect(t.cropBottom).toBeGreaterThan(0);
  });

  it('the intersection check reports an overlap, and an edge that only touches is not one', () => {
    expect(intersects({ x0: 0, y0: 0, x1: 20, y1: 20 }, { x0: 10, y0: 10, x1: 30, y1: 30 })).toBe(true);
    expect(intersects({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 })).toBe(false);
  });

  it('the Intro_Card_Region constant is what the test treats as exempt', () => {
    expect(INTRO_CARD_REGION.y0).toBe(0.18);
  });
});
