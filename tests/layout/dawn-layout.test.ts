// Haunted UI and audio, task 4.7 (Requirements 6.5, 15.1, 15.3): the captionBox rule at the eight
// Fit_Sizes and at aspects 1.53 and 2.25, and the birds' sky band against the dawn Dock_Panel.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  PLAQUE_H,
  PLAQUE_W,
  captionBox,
  coverTransform,
  logicalToViewport,
  visibleRect,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { BIRD_BOB, BIRD_Y_MAX, birdDraws } from '../../src/game/dawnMath';
import { compactBandRect, dockRect, muteRect } from '../../src/ui/hudLayout';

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
const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

const intersects = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

describe.each(SIZES)('dawn layout at %i by %i', (w, h) => {
  const t = coverTransform(w, h);
  const view = visibleRect(w, h);

  it.each(GHOSTS)('puts the %s plaque inside the visible scene, off the sun column, above the band', (g) => {
    const p = captionBox(g, view);
    expect(p.x1 - p.x0).toBe(PLAQUE_W);
    expect(p.y1 - p.y0).toBe(PLAQUE_H);
    expect(p.x0).toBeGreaterThanOrEqual(view.x0);
    expect(p.x1).toBeLessThanOrEqual(view.x1);
    expect(p.y0).toBeGreaterThanOrEqual(view.y0);
    expect(p.y1).toBeLessThanOrEqual(view.y1);
    expect(p.x1 <= 840 || p.x0 >= 1080).toBe(true);
    const vp = logicalToViewport(p, t);
    expect(intersects(vp, compactBandRect(w, h))).toBe(false);
    expect(intersects(vp, muteRect(w, h))).toBe(false);
  });

  it.each(GHOSTS)('keeps the %s plaque at least 32 screen px of text (48 logical px)', () => {
    expect(48 * t.scale).toBeGreaterThanOrEqual(32 - 1e-9);
  });

  it('keeps every bird in the visible sky and clear of the dawn Dock_Panel', () => {
    const dock = dockRect('dawn', w, h);
    for (let ms = 0; ms <= 120000; ms += 500) {
      for (const level of ['full', 'reduced'] as const) {
        for (const b of birdDraws(ms, level, view)) {
          const bird = {
            x0: b.x - b.span,
            x1: b.x + b.span,
            y0: b.y - BIRD_BOB,
            y1: b.y + BIRD_BOB,
          };
          expect(bird.x0).toBeGreaterThanOrEqual(view.x0);
          expect(bird.x1).toBeLessThanOrEqual(view.x1);
          expect(bird.y0).toBeGreaterThanOrEqual(view.y0);
          expect(intersects(logicalToViewport(bird, t), dock)).toBe(false);
        }
      }
    }
    expect(BIRD_Y_MAX + 2 * BIRD_BOB).toBeLessThan(450);
  });
});

describe('captionBox', () => {
  const wide = { x0: 0, y0: 0, x1: 1920, y1: 1080 };

  it('gives the resting boxes of the design at 16:9', () => {
    const y = captionBox('yakshi', wide);
    const o = captionBox('odiyan', wide);
    const c = captionBox('chathan', wide);
    expect([y.x0, y.x1]).toEqual([80, 580]);
    expect([o.x0, o.x1]).toEqual([340, 840]);
    expect([c.x0, c.x1]).toEqual([1200, 1700]);
    expect(y.y0).toBe((GHOST_BOXES.yakshi.y0 + GHOST_BOXES.yakshi.y1) / 2 - PLAQUE_H / 2);
  });

  it('clamps Yakshi to x 150 to 650 at aspect 1.53', () => {
    const p = captionBox('yakshi', visibleRect(1530, 1000));
    expect(p.x0).toBeGreaterThanOrEqual(133.8);
    expect(p.x0).toBeCloseTo(150, 0);
  });

  it('moves down out of a Mute_Button box when one is given', () => {
    const mute = { x0: 100, y0: 280, x1: 200, y1: 340 };
    const p = captionBox('yakshi', wide, mute);
    expect(intersects(p, mute)).toBe(false);
  });
});
