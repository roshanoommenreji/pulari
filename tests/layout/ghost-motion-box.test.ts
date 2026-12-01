// Haunted UI and audio, task 1.7 (Requirements 5.3, 5.6): the ghost's image, moved by ghostOffset over a long
// time span at every effects level, never leaves its Ghost_Box, y 125 to 645, the Sun_Path (x 850 to 1070)
// or the Compact_Band at the eight Fit_Sizes and at aspects 1.53 and 2.25. Odiyan's smoke and the clamp
// itself are tested in src/game/ghostMotion.test.ts; the static boxes in geometry.test.ts and hud-region.test.ts.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  GHOST_MOTION,
  SUN_PATH_BOX,
  coverTransform,
  logicalToViewport,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { EFFECTS_LEVELS } from '../../src/game/effectsLevel';
import { ghostOffset } from '../../src/game/ghostMotion';
import { compactBandRect } from '../../src/ui/hudLayout';

const GHOSTS: readonly GhostName[] = ['yakshi', 'odiyan', 'chathan'];

const SIZES: ReadonlyArray<readonly [number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
  [1530, 1000],
  [1800, 800],
];

/** The resting image: the box without its largest motion. */
function restingImage(g: GhostName): Box {
  const b = GHOST_BOXES[g];
  const m = GHOST_MOTION[g];
  return { x0: b.x0 + m.left, y0: b.y0 + m.up, x1: b.x1 - m.right, y1: b.y1 - m.down };
}

function moved(g: GhostName, tMs: number, level: (typeof EFFECTS_LEVELS)[number]): Box {
  const img = restingImage(g);
  const o = ghostOffset(g, tMs, level);
  return { x0: img.x0 + o.dx, y0: img.y0 + o.dy, x1: img.x1 + o.dx, y1: img.y1 + o.dy };
}

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe('the moving ghost image stays inside its box (R5.3, R5.6)', () => {
  it.each(GHOSTS)('%s, over ten minutes at every level, at 16 ms steps', (g) => {
    const box = GHOST_BOXES[g];
    for (const level of EFFECTS_LEVELS) {
      for (let t = 0; t <= 600_000; t += 16) {
        const r = moved(g, t, level);
        expect(r.x0).toBeGreaterThanOrEqual(box.x0);
        expect(r.x1).toBeLessThanOrEqual(box.x1);
        expect(r.y0).toBeGreaterThanOrEqual(box.y0);
        expect(r.y1).toBeLessThanOrEqual(box.y1);
        expect(r.y0).toBeGreaterThanOrEqual(125);
        expect(r.y1).toBeLessThanOrEqual(645);
        const clearOfSun = r.x1 <= SUN_PATH_BOX.x0 || r.x0 >= SUN_PATH_BOX.x1;
        expect(clearOfSun).toBe(true);
      }
    }
  });

  it.each(GHOSTS)('%s does not move at the still level', (g) => {
    const img = restingImage(g);
    for (let t = 0; t <= 60_000; t += 250) expect(moved(g, t, 'still')).toEqual(img);
  });

  it.each(SIZES)('the moving ghosts stay above the Compact_Band at %i by %i', (w, h) => {
    const band = compactBandRect(w, h);
    const tr = coverTransform(w, h);
    for (const g of GHOSTS) {
      for (let t = 0; t <= 120_000; t += 40) {
        const r = logicalToViewport(moved(g, t, 'full'), tr);
        expect(intersects(r, band)).toBe(false);
        expect(r.y1).toBeLessThanOrEqual(band.y0 + 1e-6);
      }
    }
  });

  it('control: a ghost pushed 200 px down would cross the Compact_Band', () => {
    const tr = coverTransform(1366, 768);
    const r = logicalToViewport({ ...restingImage('chathan'), y0: 700, y1: 845 }, tr);
    expect(intersects(r, compactBandRect(1366, 768))).toBe(true);
  });
});
