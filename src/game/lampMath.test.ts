import { describe, expect, it } from 'vitest';
import { BREATH_MS } from '../session/constants';
import { GHOST_MAX_ALPHA, LAMP, ghostAlpha, lampScale } from './assets/storyMath';
import { EFFECTS_LEVELS } from './effectsLevel';
import { FLASH_EFFECTS } from './flashBudget';
import { FLICKER_AMPLITUDE, FLICKER_HZ, GLOW_CENTRE_Y, flickerFactor, glowBaseAlpha, lampGlow } from './lampMath';

const lampRow = FLASH_EFFECTS.find((e) => e.id === 'lampFlicker');

describe('lampGlow', () => {
  it('swells over the in-breath and fades over the out-breath', () => {
    const at = (ms: number) => lampGlow(ms / BREATH_MS, 0, 'still');
    expect(at(4000).radius).toBeGreaterThan(at(1000).radius);
    expect(at(4000).alpha).toBeGreaterThan(at(1000).alpha);
    expect(at(9000).radius).toBeLessThan(at(5000).radius);
    expect(at(9000).alpha).toBeLessThan(at(5000).alpha);
  });

  it('keeps the radius at or under 140 and the glow centre on the lamp', () => {
    for (let p = -0.5; p <= 1.5; p += 0.01) {
      const g = lampGlow(p, 1234, 'full');
      expect(g.radius).toBeLessThanOrEqual(LAMP.glowRadius);
      expect(g.radius).toBeGreaterThan(0);
      expect(g.x).toBe(LAMP.centreX);
      expect(g.y).toBeGreaterThanOrEqual(LAMP.box.y0);
      expect(g.y).toBeLessThan(LAMP.box.y1);
    }
    expect(GLOW_CENTRE_Y - LAMP.glowRadius).toBeGreaterThan(0);
  });

  it('follows lampScale of the breath time', () => {
    expect(lampGlow(0.4, 0, 'still').radius).toBeCloseTo(LAMP.glowRadius * lampScale(0.4 * BREATH_MS), 10);
  });
});

describe('flickerFactor', () => {
  it('stays within 8% of the unflickered alpha at every level', () => {
    for (const level of EFFECTS_LEVELS) {
      for (let ms = 0; ms <= 20000; ms += 7) {
        const f = flickerFactor(ms, level);
        expect(f).toBeLessThanOrEqual(1);
        expect(f).toBeGreaterThanOrEqual(1 - FLICKER_AMPLITUDE - 1e-12);
      }
    }
  });

  it('changes the alpha by at most 8% of full brightness, so it is not a flash', () => {
    let lo = 1;
    let hi = 0;
    for (let ms = 0; ms <= 20000; ms += 5) {
      const a = lampGlow(0.4, ms, 'full').alpha / glowBaseAlpha(0.4 * BREATH_MS);
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
    }
    expect(hi - lo).toBeLessThanOrEqual(0.08 + 1e-9);
    expect(lampRow?.maxChangePct).toBe(8);
    expect(Math.max(...FLICKER_HZ)).toBeLessThanOrEqual(lampRow?.ratePerSecond.full ?? 0);
  });

  it('does not flicker at still', () => {
    const values = new Set<number>();
    for (let ms = 0; ms <= 5000; ms += 50) values.add(lampGlow(0.3, ms, 'still').alpha);
    expect(values.size).toBe(1);
    expect(lampRow?.ratePerSecond.still).toBe(0);
  });

  it('treats negative or non-finite time as the start', () => {
    expect(flickerFactor(-5, 'full')).toBe(flickerFactor(0, 'full'));
    expect(flickerFactor(Number.NaN, 'full')).toBe(flickerFactor(0, 'full'));
  });
});

describe('ghost opacity from presence (Requirement 5.4)', () => {
  it('is 0 at presence 0 and 0.8 at presence 1', () => {
    expect(ghostAlpha(0)).toBe(0);
    expect(ghostAlpha(1)).toBe(GHOST_MAX_ALPHA);
  });

  it('is monotone and inside 0..1', () => {
    let prev = -1;
    for (let p = -0.2; p <= 1.2; p += 0.01) {
      const a = ghostAlpha(p);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
      prev = a;
    }
  });
});
