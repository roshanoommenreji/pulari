/** Fireflies and mist (haunted-ui-and-audio, Requirements 4.2, 4.3, 17.1). */
import { describe, expect, it } from 'vitest';
import { GHOST_BOXES, SUN_PATH_BOX } from './assets/storyMath';
import { EFFECTS_LEVELS, particleCap } from './effectsLevel';
import {
  FIREFLIES,
  FIREFLIES_MAX,
  FIREFLY_GLOW_MAX_HZ,
  FIREFLY_GLOW_MIN_HZ,
  fireflyBudget,
  fireflyDraws,
  fireflyFade,
  fireflyMaxStepChangePct,
  MIST_PEAK,
  MIST_TEXTURE,
  mistAlpha,
  mistDraws,
  mistFade,
  nightParticleCount,
} from './fireflies';
import { FLASH_CHANGE_PCT, FLASH_EFFECTS, flashRate, isFlash } from './flashBudget';

const SUN_SWEEP = Array.from({ length: 21 }, (_, i) => i / 20);
const TIMES = [0, 1234, 5000, 20000, 90000];

describe('firefly and mist counts', () => {
  it('never exceed the cap together with stars and smoke, at every level', () => {
    for (const level of EFFECTS_LEVELS) {
      expect(nightParticleCount(level), level).toBeLessThanOrEqual(particleCap(level));
      expect(fireflyBudget(level), level).toBeLessThanOrEqual(FIREFLIES_MAX[level]);
    }
  });

  it('draws 14 at full, at most 6 at reduced, none at minimal and still', () => {
    expect(fireflyBudget('full')).toBe(14);
    expect(fireflyBudget('reduced')).toBeLessThanOrEqual(6);
    expect(fireflyBudget('minimal')).toBe(0);
    expect(fireflyBudget('still')).toBe(0);
    for (const t of TIMES) {
      expect(fireflyDraws(t, 0, 'full').length).toBeLessThanOrEqual(14);
      expect(fireflyDraws(t, 0, 'minimal')).toHaveLength(0);
      expect(fireflyDraws(t, 0, 'still')).toHaveLength(0);
    }
  });
});

describe('firefly glow is a gentle fade, not a flash (design A19)', () => {
  it('no firefly changes by more than 10% of full brightness in one update, and the table row agrees', () => {
    for (const stepMs of [16, 34, 100]) {
      for (let t = 0; t < 120000; t += 250) {
        const now = fireflyDraws(t, 0, 'full');
        const next = fireflyDraws(t + stepMs, 0, 'full');
        expect(next).toHaveLength(now.length);
        now.forEach((d, i) => {
          expect(Math.abs((next[i]?.alpha ?? Number.NaN) - d.alpha) * 100, `step ${stepMs} at ${t}`).toBeLessThanOrEqual(
            fireflyMaxStepChangePct(stepMs) + 1e-9,
          );
        });
      }
    }
    expect(fireflyMaxStepChangePct(100)).toBeLessThanOrEqual(FLASH_CHANGE_PCT);
    const row = FLASH_EFFECTS.find((e) => e.id === 'fireflyGlow');
    expect(row).toBeDefined();
    if (!row) return;
    expect(row.maxChangePct).toBeGreaterThanOrEqual(fireflyMaxStepChangePct(100));
    expect(isFlash(row)).toBe(false);
    for (const level of EFFECTS_LEVELS) expect(flashRate(row, level)).toBe(0);
  });

  it('is slow and desynchronised, so the fireflies still read as fireflies', () => {
    for (const f of FIREFLIES) {
      expect(f.hz).toBeGreaterThanOrEqual(FIREFLY_GLOW_MIN_HZ);
      expect(f.hz).toBeLessThanOrEqual(FIREFLY_GLOW_MAX_HZ);
    }
    expect(new Set(FIREFLIES.map((f) => f.phase.toFixed(3))).size).toBe(FIREFLIES.length);
    const alphas = (t: number): number[] => fireflyDraws(t, 0, 'full').map((d) => d.alpha);
    const range = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);
    expect(range(alphas(0))).toBeGreaterThan(0.05);
    const seen = new Set<number>();
    for (let t = 0; t < 60000; t += 500) seen.add(Math.round(range(alphas(t)) * 20));
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('fade with sun height', () => {
  it('fireflies are full to 0.2 and gone from 0.7, falling in between', () => {
    expect(fireflyFade(0.2)).toBe(1);
    expect(fireflyFade(0.7)).toBe(0);
    expect(fireflyDraws(1000, 0.7, 'full')).toHaveLength(0);
    let prev = 1;
    for (const h of SUN_SWEEP) {
      const f = fireflyFade(h);
      expect(f).toBeLessThanOrEqual(prev);
      prev = f;
    }
  });

  it('mist is full to 0.3 and gone from 0.8, and absent at minimal', () => {
    expect(mistFade(0.3)).toBe(1);
    expect(mistFade(0.8)).toBe(0);
    expect(mistDraws(1000, 0.8, 'full')).toHaveLength(0);
    expect(mistDraws(1000, 0, 'minimal')).toHaveLength(0);
    expect(mistDraws(1000, 0, 'full').length).toBeGreaterThan(0);
  });
});

describe('mistAlpha feathering (Requirement 4.9)', () => {
  const grid = Array.from({ length: 3001 }, (_, i) => i / 1000); // 0 to 3 in steps of 0.001

  it('is 0 at u = 1 and for every u above 1', () => {
    expect(mistAlpha(1)).toBe(0);
    for (const u of grid) if (u >= 1) expect(mistAlpha(u)).toBe(0);
    expect(mistAlpha(1e9)).toBe(0);
  });

  it('stays between 0 and MIST_PEAK, with MIST_PEAK at most 0.18, and never rises', () => {
    expect(MIST_PEAK).toBeLessThanOrEqual(0.18);
    expect(mistAlpha(0)).toBe(MIST_PEAK);
    let prev = Infinity;
    for (const u of grid) {
      const a = mistAlpha(u);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(MIST_PEAK);
      expect(a).toBeLessThanOrEqual(prev);
      prev = a;
    }
  });

  it('is continuous: two values 0.001 apart differ by under 0.01, including across the boundary', () => {
    for (let u = 0; u <= 3; u += 0.0005) {
      expect(Math.abs(mistAlpha(u + 0.001) - mistAlpha(u))).toBeLessThan(0.01);
    }
    expect(Math.abs(mistAlpha(1.0005) - mistAlpha(0.9995))).toBeLessThan(0.01);
  });

  it('has a texture with transparent padding around the falloff ellipse', () => {
    expect(MIST_TEXTURE.halfW).toBeLessThan(MIST_TEXTURE.width / 2);
    expect(MIST_TEXTURE.halfH).toBeLessThan(MIST_TEXTURE.height / 2);
  });
});

describe('mist motion', () => {
  it('drifts at full, and is fixed at reduced and still', () => {
    expect(mistDraws(0, 0, 'full')[0]?.x).not.toBe(mistDraws(30000, 0, 'full')[0]?.x);
    for (const level of ['reduced', 'still'] as const) {
      expect(mistDraws(0, 0, level)).toEqual(mistDraws(30000, 0, level));
      expect(mistDraws(0, 0, level).length).toBeGreaterThan(0);
    }
  });
});

describe('firefly placement', () => {
  it('stays off the Sun_Path and below the ghosts heads at all times', () => {
    const lowestHeadTop = Math.max(...Object.values(GHOST_BOXES).map((b) => b.y0));
    for (const f of FIREFLIES) expect(f.homeY).toBeGreaterThan(lowestHeadTop);
    for (let t = 0; t < 120000; t += 997) {
      for (const d of fireflyDraws(t, 0, 'full')) {
        expect(d.x < SUN_PATH_BOX.x0 || d.x > SUN_PATH_BOX.x1, `x ${d.x}`).toBe(true);
        expect(d.y).toBeGreaterThan(lowestHeadTop);
      }
    }
  });
});
