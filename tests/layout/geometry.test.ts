// haunted-ui-and-audio task 1.4: geometry of the cover transform, the sun, the ghosts and the lamp.
// Requirements 2.6, 2.11, 3.3, 4.7, 5.3, 5.6. Pure, node environment. Complements
// src/game/assets/storyMath.test.ts (worked values, identity, boxes) and hud-region.test.ts.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  LAMP,
  ROOFLINE_Y,
  SUN_PATH_BOX,
  SUN_RADIUS,
  canvasCss,
  coverTransform,
  sunY,
} from '../../src/game/assets/storyMath';
import { ROUTINE, TOTAL_WEIGHT } from '../../src/session/routine';
import type { Box, CoverTransform } from '../../src/game/assets/storyMath';

const FIT_SIZES: ReadonlyArray<readonly [string, number, number]> = [
  ['1366 by 768', 1366, 768],
  ['1920 by 1080', 1920, 1080],
  ['1280 by 800', 1280, 800],
  ['1600 by 800', 1600, 800],
  ['1366 by 650', 1366, 650],
  ['1536 by 730', 1536, 730],
  ['1920 by 945', 1920, 945],
  ['1280 by 670', 1280, 670],
];
const RANGE_ENDS: ReadonlyArray<readonly [string, number, number]> = [
  ['aspect 1.53 (1530 by 1000)', 1530, 1000],
  ['aspect 2.25 (1800 by 800)', 1800, 800],
];
const IN_RANGE = [...FIT_SIZES, ...RANGE_ENDS];
const OUTSIDE: ReadonlyArray<readonly [string, number, number]> = [
  ['aspect 1.40 (1400 by 1000)', 1400, 1000],
  ['aspect 2.40 (1920 by 800)', 1920, 800],
];

const HOUSE_X0 = 0.08 * 1920; // 153.6
const HOUSE_X1 = 0.93 * 1920; // 1785.6

function visibleX(w: number, t: CoverTransform): readonly [number, number] {
  return [-t.offsetX / t.scale, (w - t.offsetX) / t.scale];
}
function visibleY(t: CoverTransform): readonly [number, number] {
  return [t.cropTop, 1080 - t.cropBottom];
}

describe.each(IN_RANGE)('cover transform at %s', (_label, w, h) => {
  const t = coverTransform(w, h);
  const [vx0, vx1] = visibleX(w, t);
  const [vy0, vy1] = visibleY(t);

  it('shows the house x 153.6 to 1785.6 and crops the top by at most 120 (R2.6)', () => {
    expect(vx0).toBeLessThanOrEqual(HOUSE_X0 + 1e-6);
    expect(vx1).toBeGreaterThanOrEqual(HOUSE_X1 - 1e-6);
    expect(t.cropTop).toBeLessThanOrEqual(120 + 1e-6);
    expect(t.gapTop).toBe(0);
  });

  it('shows every logical y from 120 to 960 (R2.6)', () => {
    expect(vy0).toBeLessThanOrEqual(120 + 1e-6);
    expect(vy1).toBeGreaterThanOrEqual(960);
  });

  it('shows y 460 to 960 and the lamp box and its glow across x (R4.7)', () => {
    expect(vy0).toBeLessThanOrEqual(460);
    expect(vy1).toBeGreaterThanOrEqual(960);
    expect(vx0).toBeLessThanOrEqual(LAMP.centreX - LAMP.glowRadius);
    expect(vx1).toBeGreaterThanOrEqual(LAMP.centreX + LAMP.glowRadius);
    expect(vx0).toBeLessThanOrEqual(LAMP.box.x0);
    expect(vx1).toBeGreaterThanOrEqual(LAMP.box.x1);
  });

  it('keeps the lamp and its glow clear of the breath Dock_Panel (R4.7)', () => {
    // The panel is at most 50vw wide and centred on the viewport, so its right edge is at 960 + 0.25 * visible width.
    const panelRight = 960 + 0.25 * (vx1 - vx0);
    expect(LAMP.box.x0).toBeGreaterThanOrEqual(panelRight + 92 - 1e-6);
    expect(LAMP.centreX - LAMP.glowRadius).toBeGreaterThan(panelRight);
  });

  it('keeps every ghost box within y 125 to 645 and in the visible x range (R5.3, R5.6)', () => {
    for (const box of Object.values(GHOST_BOXES)) {
      expect(box.y0).toBeGreaterThanOrEqual(125);
      expect(box.y1).toBeLessThanOrEqual(645);
      expect(box.x0).toBeGreaterThanOrEqual(vx0);
      expect(box.x1).toBeLessThanOrEqual(vx1);
      expect(box.y0).toBeGreaterThanOrEqual(vy0);
      expect(box.y1).toBeLessThanOrEqual(vy1);
    }
  });

  it('keeps the whole Sun_Path box visible (R3.3)', () => {
    expect(SUN_PATH_BOX.y0).toBeGreaterThanOrEqual(vy0 - 1e-6);
    expect(SUN_PATH_BOX.x0).toBeGreaterThanOrEqual(vx0);
    expect(SUN_PATH_BOX.x1).toBeLessThanOrEqual(vx1);
  });

  it('gives a canvas CSS box that matches the transform', () => {
    const css = canvasCss(t);
    expect(css.left).toBeCloseTo(t.offsetX, 9);
    expect(css.top).toBeCloseTo(t.offsetY, 9);
    expect(css.width).toBeCloseTo(1920 * t.scale, 6);
    expect(css.height).toBeCloseTo(1080 * t.scale, 6);
    // The bottom of the canvas sits at the viewport bottom whenever the scene is cropped.
    if (t.cropTop + t.cropBottom > 0) expect(css.top + css.height - t.cropBottom * t.scale).toBeCloseTo(h, 6);
  });
});

describe('crop values at the range ends and outside them (R2.11)', () => {
  it('at 1.53 the scene fits exactly: no crop, no gap, scale 0.9259, canvas 1777.8 by 1000', () => {
    const t = coverTransform(1530, 1000);
    expect(t.cropTop).toBeCloseTo(0, 6);
    expect(t.cropBottom).toBeCloseTo(0, 6);
    expect(t.gapTop).toBeCloseTo(0, 6);
    const css = canvasCss(t);
    expect(css.top).toBeCloseTo(0, 6);
    expect(css.width).toBeCloseTo(1920 * (1530 / 1652.4), 6);
    expect(css.height).toBeCloseTo(1080 * (1530 / 1652.4), 6);
    expect(css.left).toBeCloseTo((1530 - css.width) / 2, 6);
  });

  it('at 2.25 the top crop is 120 and the bottom crop is 106.7; canvas left is 0', () => {
    const t = coverTransform(1800, 800);
    const css = canvasCss(t);
    expect(css.left).toBeCloseTo(0, 6);
    expect(css.top).toBeCloseTo(-112.5, 6);
    expect(css.width).toBeCloseTo(1800, 6);
    expect(css.height).toBeCloseTo(1012.5, 6);
    expect(t.cropBottom).toBeCloseTo(106.67, 1);
  });

  it('at 1.40 the house-fit scale is used: the whole house shows, nothing is cropped, a gap of 85 px is left above', () => {
    const t = coverTransform(1400, 1000);
    expect(t.scale).toBeCloseTo(1400 / 1652.4, 9);
    const [vx0, vx1] = visibleX(1400, t);
    expect(vx0).toBeCloseTo(133.8, 1);
    expect(vx1).toBeCloseTo(1786.2, 1);
    expect(vx0).toBeLessThanOrEqual(HOUSE_X0);
    expect(vx1).toBeGreaterThanOrEqual(HOUSE_X1);
    expect(t.cropTop).toBe(0);
    expect(t.cropBottom).toBe(0);
    expect(t.gapTop).toBeCloseTo(1000 - 1080 * t.scale, 6);
    expect(canvasCss(t).top).toBeCloseTo(t.gapTop, 6);
  });

  it('at 2.40 the top crop is 120, the bottom crop 160, and the house x range shows whole', () => {
    const t = coverTransform(1920, 800);
    expect(t.scale).toBe(1);
    expect(t.cropTop).toBeCloseTo(120, 6);
    expect(t.cropBottom).toBeCloseTo(160, 6);
    const [vx0, vx1] = visibleX(1920, t);
    expect(vx0).toBeCloseTo(0, 6);
    expect(vx1).toBeCloseTo(1920, 6);
  });

  it.each(OUTSIDE)('at %s the house x range is inside the view and the top crop never exceeds 120', (_l, w, h) => {
    const t = coverTransform(w, h);
    const [vx0, vx1] = visibleX(w, t);
    expect(vx0).toBeLessThanOrEqual(HOUSE_X0 + 1e-6);
    expect(vx1).toBeGreaterThanOrEqual(HOUSE_X1 - 1e-6);
    expect(t.cropTop).toBeLessThanOrEqual(120 + 1e-6);
  });

  it('is continuous in scale, top crop and bottom crop at both range ends', () => {
    const pairs: ReadonlyArray<readonly [CoverTransform, CoverTransform]> = [
      [coverTransform(1530 - 1e-6, 1000), coverTransform(1530 + 1e-6, 1000)],
      [coverTransform(1800 - 1e-6, 800), coverTransform(1800 + 1e-6, 800)],
    ];
    for (const [a, b] of pairs) {
      expect(a.scale).toBeCloseTo(b.scale, 5);
      expect(a.cropTop).toBeCloseTo(b.cropTop, 3);
      expect(a.cropBottom).toBeCloseTo(b.cropBottom, 3);
      expect(a.offsetX).toBeCloseTo(b.offsetX, 3);
    }
  });

  it('never crops the top by more than 120 over a sweep of aspects from 1.2 to 3.0', () => {
    for (let a = 1.2; a <= 3.0; a += 0.01) {
      const t = coverTransform(800 * a, 800);
      expect(t.cropTop).toBeLessThanOrEqual(120 + 1e-6);
      const [vx0, vx1] = visibleX(800 * a, t);
      expect(vx0).toBeLessThanOrEqual(HOUSE_X0 + 1e-6);
      expect(vx1).toBeGreaterThanOrEqual(HOUSE_X1 - 1e-6);
    }
  });

  it('never crops the bottom at aspects up to 1.53 and up to 2.25 by no more than 120 (y 960 stays visible)', () => {
    for (let a = 1.2; a <= 2.25; a += 0.01) {
      const t = coverTransform(800 * a, 800);
      expect(t.cropBottom).toBeLessThanOrEqual(120 + 1e-6);
    }
    expect(coverTransform(1400, 1000).cropBottom).toBe(0);
  });
});

describe('the sun path (R3.3)', () => {
  const disc = (h: number): Box => ({
    x0: 960 - SUN_RADIUS,
    x1: 960 + SUN_RADIUS,
    y0: sunY(h) - SUN_RADIUS,
    y1: sunY(h) + SUN_RADIUS,
  });
  /** Disc area above the roofline, as the depth of the disc above y 562 (monotone in the same way as the area). */
  const depthAbove = (h: number): number => Math.max(0, ROOFLINE_Y - disc(h).y0);

  it('is fully behind the roofline at height 0', () => {
    expect(disc(0).y0).toBeGreaterThanOrEqual(ROOFLINE_Y);
    expect(depthAbove(0)).toBe(0);
  });

  it('shows nothing at height 0 and at least 2 px after the smallest credit the game gives (decision A18)', () => {
    // Credit is per rep (weight over total reps) and per hold side (weight over holds), for normal and gentler targets.
    const credits: number[] = [];
    for (const r of ROUTINE) {
      for (const t of [r.normal, r.gentler]) {
        credits.push(r.weight / (t.kind === 'reps' ? t.totalReps : t.holds));
      }
    }
    const smallest = Math.min(...credits);
    expect(smallest).toBeCloseTo(0.4, 12);
    expect(depthAbove(0)).toBe(0);
    expect(depthAbove(smallest / TOTAL_WEIGHT)).toBeGreaterThanOrEqual(2);
  });

  it('only ever shows above the roofline inside the Sun_Path box, at every height', () => {
    for (let i = 0; i <= 100; i++) {
      const d = disc(i / 100);
      expect(d.y0).toBeGreaterThanOrEqual(SUN_PATH_BOX.y0);
      expect(d.x0).toBeGreaterThanOrEqual(SUN_PATH_BOX.x0);
      expect(d.x1).toBeLessThanOrEqual(SUN_PATH_BOX.x1);
      // the part above the roofline is within the box
      expect(Math.min(d.y1, ROOFLINE_Y)).toBeLessThanOrEqual(SUN_PATH_BOX.y1);
    }
  });

  it('moves up on every step of progress, and its visible depth grows once it clears the roofline', () => {
    let prevY = sunY(0);
    let prevDepth = depthAbove(0);
    for (let i = 1; i <= 1000; i++) {
      const h = i / 1000;
      expect(sunY(h)).toBeLessThan(prevY);
      expect(depthAbove(h)).toBeGreaterThanOrEqual(prevDepth);
      prevY = sunY(h);
      prevDepth = depthAbove(h);
    }
    expect(depthAbove(1)).toBeGreaterThan(depthAbove(0.5));
    expect(depthAbove(0.5)).toBeGreaterThan(depthAbove(0.1));
  });

  it('is entirely above the top crop and the roofline sits in the visible scene at every in-range size', () => {
    for (const [, w, h] of IN_RANGE) {
      const t = coverTransform(w, h);
      expect(disc(1).y0).toBeGreaterThanOrEqual(t.cropTop - 1e-6);
      expect(ROOFLINE_Y).toBeLessThanOrEqual(1080 - t.cropBottom);
    }
  });
});

describe('ghost boxes (R5.3, R5.6)', () => {
  const entries = Object.entries(GHOST_BOXES);

  it.each(entries)('the %s box, with its largest motion, stays within y 125 to 645', (_n, box) => {
    expect(box.y0).toBeGreaterThanOrEqual(125);
    expect(box.y1).toBeLessThanOrEqual(645);
  });

  it.each(entries)('the %s box does not meet the Sun_Path x 850 to 1070', (_n, box) => {
    const left = box.x1 <= SUN_PATH_BOX.x0;
    const right = box.x0 >= SUN_PATH_BOX.x1;
    expect(left || right).toBe(true);
  });
});
