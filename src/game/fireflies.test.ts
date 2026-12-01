/** Fireflies and mist (haunted-ui-and-audio, Requirements 4.2, 4.3, 17.1). */
import { describe, expect, it } from 'vitest';
import { GHOST_BOXES, SUN_PATH_BOX } from './assets/storyMath';
import { EFFECTS_LEVELS, particleCap } from './effectsLevel';
import {
  FIREFLIES,
  FIREFLIES_MAX,
  fireflyBudget,
  fireflyDraws,
  fireflyFade,
  mistDraws,
  mistFade,
  nightParticleCount,
} from './fireflies';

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
