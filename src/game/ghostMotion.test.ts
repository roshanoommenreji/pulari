import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GHOST_BOXES, GHOST_CENTRES, GHOST_ANCHOR_Y, GHOST_MOTION } from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import { EFFECTS_LEVELS, particleCap } from './effectsLevel';
import type { EffectsLevel } from './effectsLevel';
import { FLASH_EFFECTS, MAX_FLASHES_PER_SECOND, flashRate } from './flashBudget';
import {
  BODY_LIMITS,
  PUFF_PARTICLES_MAX,
  STOMP_PERIOD_MS,
  countedParticles,
  ghostOffset,
  smokeBudget,
  smokePuff,
} from './ghostMotion';
import { STARS, STAR_AREA, STAR_COUNT, TWINKLE_AMPLITUDE, TWINKLE_MAX_HZ, starAlpha, starFade, starParticleCount } from './stars';

const GHOSTS: readonly GhostName[] = ['yakshi', 'odiyan', 'chathan'];
const levelArb = fc.constantFrom<EffectsLevel>(...EFFECTS_LEVELS);
const ghostArb = fc.constantFrom<GhostName>(...GHOSTS);
const timeArb = fc.double({ min: 0, max: 3_600_000, noNaN: true });

describe('ghostOffset', () => {
  it('stays inside the documented largest motion of each ghost, at every level and time', () => {
    fc.assert(
      fc.property(ghostArb, timeArb, levelArb, (ghost, t, level) => {
        const o = ghostOffset(ghost, t, level);
        const lim = BODY_LIMITS[ghost];
        expect(Math.abs(o.dx)).toBeLessThanOrEqual(lim.dxMax);
        expect(o.dy).toBeGreaterThanOrEqual(lim.dyMin);
        expect(o.dy).toBeLessThanOrEqual(lim.dyMax);
      }),
    );
  });

  it('keeps every body offset inside the box that GHOST_BOXES is built from', () => {
    for (const g of GHOSTS) {
      const lim = BODY_LIMITS[g];
      const m = GHOST_MOTION[g];
      expect(lim.dxMax).toBeLessThanOrEqual(Math.min(m.left, m.right));
      expect(-lim.dyMin).toBeLessThanOrEqual(m.up);
      expect(lim.dyMax).toBeLessThanOrEqual(m.down);
    }
  });

  it('gives exactly zero at the still level', () => {
    fc.assert(
      fc.property(ghostArb, timeArb, (ghost, t) => {
        expect(ghostOffset(ghost, t, 'still')).toEqual({ dx: 0, dy: 0 });
      }),
    );
  });

  it('moves each ghost at the other levels (it is not frozen)', () => {
    for (const g of GHOSTS) {
      const seen = new Set<string>();
      for (let t = 0; t < 20_000; t += 250) {
        const o = ghostOffset(g, t, 'full');
        seen.add(`${o.dx.toFixed(2)},${o.dy.toFixed(2)}`);
      }
      expect(seen.size).toBeGreaterThan(5);
    }
  });

  it('stomps Odiyan on the ground and up to 10 px, landing every 1.8 s', () => {
    expect(ghostOffset('odiyan', 0, 'full').dy).toBeCloseTo(0, 6);
    expect(ghostOffset('odiyan', STOMP_PERIOD_MS, 'full').dy).toBeCloseTo(0, 6);
    expect(ghostOffset('odiyan', STOMP_PERIOD_MS / 2, 'full').dy).toBeCloseTo(-10, 6);
    expect(ghostOffset('odiyan', 700, 'full').dx).toBe(0);
  });

  it('is deterministic and survives bad times', () => {
    expect(ghostOffset('chathan', 12_345, 'full')).toEqual(ghostOffset('chathan', 12_345, 'full'));
    for (const t of [NaN, -5, Infinity]) expect(ghostOffset('yakshi', t, 'full')).toEqual({ dx: 0, dy: 0 });
  });

  it('moves Chathan quickly but not instantly (no jump over 40 px in one 16 ms frame)', () => {
    for (let t = 0; t < 60_000; t += 16) {
      const a = ghostOffset('chathan', t, 'full');
      const b = ghostOffset('chathan', t + 16, 'full');
      expect(Math.hypot(b.dx - a.dx, b.dy - a.dy)).toBeLessThan(8);
    }
  });
});

describe('Odiyan smoke', () => {
  it('counts against the particle cap together with the stars, at every level', () => {
    for (const level of EFFECTS_LEVELS) {
      expect(countedParticles(level)).toBeLessThanOrEqual(particleCap(level));
      expect(smokeBudget(level)).toBeLessThanOrEqual(PUFF_PARTICLES_MAX);
    }
    expect(smokeBudget('full')).toBe(PUFF_PARTICLES_MAX);
    expect(smokeBudget('reduced')).toBe(PUFF_PARTICLES_MAX);
  });

  it('draws no smoke at minimal or still', () => {
    for (const level of ['minimal', 'still'] as const) {
      for (let t = 0; t < 5000; t += 100) expect(smokePuff(t, level)).toEqual([]);
    }
  });

  it('never has more particles than the budget, and keeps each one inside Odiyan\'s box', () => {
    const box = GHOST_BOXES.odiyan;
    const anchor = GHOST_ANCHOR_Y.odiyan;
    fc.assert(
      fc.property(timeArb, fc.constantFrom<EffectsLevel>('full', 'reduced'), (t, level) => {
        const puff = smokePuff(t, level);
        expect(puff.length).toBeLessThanOrEqual(smokeBudget(level));
        const feet = ghostOffset('odiyan', t, level);
        for (const p of puff) {
          const x = GHOST_CENTRES.odiyan.x + feet.dx + p.dx;
          const y = anchor + feet.dy + p.dy;
          expect(x - p.radius).toBeGreaterThanOrEqual(box.x0);
          expect(x + p.radius).toBeLessThanOrEqual(box.x1);
          expect(y + p.radius).toBeLessThanOrEqual(box.y1);
          expect(y - p.radius).toBeGreaterThanOrEqual(box.y0);
          expect(p.alpha).toBeGreaterThanOrEqual(0);
          expect(p.alpha).toBeLessThanOrEqual(0.5);
        }
      }),
    );
  });

  it('starts a puff at each landing and has none in the second half of the period', () => {
    expect(smokePuff(10, 'full').length).toBeGreaterThan(0);
    expect(smokePuff(STOMP_PERIOD_MS + 10, 'full').length).toBeGreaterThan(0);
    expect(smokePuff(1200, 'full')).toEqual([]);
  });
});

describe('stars', () => {
  it('has 40 seeded stars inside the sky area, above the roofline', () => {
    expect(STARS).toHaveLength(STAR_COUNT);
    for (const s of STARS) {
      expect(s.x).toBeGreaterThanOrEqual(STAR_AREA.x0);
      expect(s.x).toBeLessThanOrEqual(STAR_AREA.x1);
      expect(s.y).toBeGreaterThanOrEqual(STAR_AREA.y0);
      expect(s.y).toBeLessThanOrEqual(STAR_AREA.y1);
      expect(s.hz).toBeLessThanOrEqual(TWINKLE_MAX_HZ);
    }
    expect(STAR_AREA.y1).toBeLessThan(562);
  });

  it('shows no star at sun height 0.9 or above, and all of them at night', () => {
    for (const h of [0.9, 0.95, 1, 5]) {
      for (const s of STARS) expect(starAlpha(s, 1234, h, 'full')).toBe(0);
    }
    for (const s of STARS) expect(starAlpha(s, 1234, 0, 'full')).toBeGreaterThan(0.5);
  });

  it('fades monotonically with the sun height', () => {
    let prev = 1;
    for (let h = 0; h <= 1.0001; h += 0.01) {
      const f = starFade(h);
      expect(f).toBeLessThanOrEqual(prev + 1e-12);
      prev = f;
    }
  });

  it('twinkles by at most 10% of the star\'s brightness and at most once a second', () => {
    for (const s of STARS) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let t = 0; t < 10_000; t += 10) {
        const a = starAlpha(s, t, 0, 'full');
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      expect(hi - lo).toBeLessThanOrEqual(TWINKLE_AMPLITUDE * s.base + 1e-9);
      expect(hi - lo).toBeLessThanOrEqual(0.1);
    }
    const row = FLASH_EFFECTS.find((e) => e.id === 'starTwinkle');
    expect(row).toBeDefined();
    for (const level of EFFECTS_LEVELS) {
      expect(flashRate(row!, level)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    }
  });

  it('does not twinkle at still', () => {
    for (const s of STARS) {
      expect(starAlpha(s, 0, 0, 'still')).toBe(starAlpha(s, 7777, 0, 'still'));
    }
  });

  it('counts within the particle cap at every level', () => {
    for (const level of EFFECTS_LEVELS) expect(starParticleCount(level)).toBeLessThanOrEqual(particleCap(level));
    expect(starParticleCount('full')).toBe(STAR_COUNT);
    expect(starParticleCount('reduced')).toBe(STAR_COUNT);
    expect(starParticleCount('still')).toBe(0);
  });
});
