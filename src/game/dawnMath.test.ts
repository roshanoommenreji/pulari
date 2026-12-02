import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EFFECTS_LEVELS } from './effectsLevel';
import {
  BIRD_CAPS,
  BIRD_SPAN,
  BIRD_Y_MAX,
  BIRD_Y_MIN,
  GLOW_SCALE_FROM,
  GLOW_SCALE_TO,
  GLOW_SWELL_GENTLE_MS,
  GLOW_SWELL_MS,
  birdDraws,
  glowSwellMs,
  glowSwellScale,
} from './dawnMath';

const VIEW = { x0: 133.8, y0: 120, x1: 1786.2, y1: 1080 };

describe('glow swell', () => {
  it('goes from 1.0 to 1.6 over 3 s and holds', () => {
    expect(glowSwellScale(0, GLOW_SWELL_MS)).toBe(GLOW_SCALE_FROM);
    expect(glowSwellScale(GLOW_SWELL_MS, GLOW_SWELL_MS)).toBeCloseTo(GLOW_SCALE_TO, 10);
    expect(glowSwellScale(10 * GLOW_SWELL_MS, GLOW_SWELL_MS)).toBeCloseTo(GLOW_SCALE_TO, 10);
    expect(glowSwellScale(-5, GLOW_SWELL_MS)).toBe(GLOW_SCALE_FROM);
  });

  it('rises monotonically and by under 2% of the range per 16 ms frame', () => {
    let prev = glowSwellScale(0, GLOW_SWELL_MS);
    for (let t = 16; t <= GLOW_SWELL_MS + 160; t += 16) {
      const s = glowSwellScale(t, GLOW_SWELL_MS);
      expect(s).toBeGreaterThanOrEqual(prev);
      expect(s - prev).toBeLessThan(0.02 * (GLOW_SCALE_TO - GLOW_SCALE_FROM) * 3);
      prev = s;
    }
  });

  it('takes the gentle 6 s when the limiter refuses it or at the still level', () => {
    expect(glowSwellMs(true, 'full')).toBe(GLOW_SWELL_MS);
    expect(glowSwellMs(true, 'minimal')).toBe(GLOW_SWELL_MS);
    expect(glowSwellMs(false, 'full')).toBe(GLOW_SWELL_GENTLE_MS);
    expect(glowSwellMs(true, 'still')).toBe(GLOW_SWELL_GENTLE_MS);
  });
});

describe('birds', () => {
  it('has the caps 6, 3, 0, 0', () => {
    expect(EFFECTS_LEVELS.map((l) => BIRD_CAPS[l])).toEqual([6, 3, 0, 0]);
  });

  it('draws no bird before the dawn, at minimal or at still', () => {
    expect(birdDraws(-1, 'full', VIEW)).toEqual([]);
    expect(birdDraws(60000, 'minimal', VIEW)).toEqual([]);
    expect(birdDraws(60000, 'still', VIEW)).toEqual([]);
  });

  it('draws at most the cap, inside the visible width and the sky band, for any time', () => {
    fc.assert(
      fc.property(fc.constantFrom(...EFFECTS_LEVELS), fc.integer({ min: 0, max: 600000 }), (level, t) => {
        const birds = birdDraws(t, level, VIEW);
        expect(birds.length).toBeLessThanOrEqual(BIRD_CAPS[level]);
        for (const b of birds) {
          expect(b.x - BIRD_SPAN).toBeGreaterThanOrEqual(VIEW.x0);
          expect(b.x + BIRD_SPAN).toBeLessThanOrEqual(VIEW.x1);
          expect(b.y).toBeGreaterThanOrEqual(BIRD_Y_MIN - 1e-9);
          expect(b.y).toBeLessThanOrEqual(BIRD_Y_MAX + 1e-9);
          expect(b.alpha).toBeGreaterThanOrEqual(0);
          expect(b.alpha).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it('fades in rather than appearing at full strength', () => {
    const early = birdDraws(100, 'full', VIEW);
    expect(early.every((b) => b.alpha < 0.1)).toBe(true);
  });

  it('keeps the wings still at the reduced level', () => {
    const flaps = new Set(birdDraws(20000, 'reduced', VIEW).map((b) => b.flap));
    expect([...flaps]).toEqual([0.5]);
  });
});
