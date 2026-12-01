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
  compactBandRect,
  introRegionRect,
  toPixels,
} from '../../src/ui/hudLayout';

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

describe('controls: the checks can fail', () => {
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
