/**
 * Flash limit (haunted-ui-and-audio, Requirements 16.3 and 16.4).
 * The combined check over the Cue vocabulary needs `cues()` from task 2.1 and is
 * left as a todo below.
 */
import { describe, expect, it } from 'vitest';
import { EFFECTS_LEVELS, particleCap } from './effectsLevel';
import { FLASH_CHANGE_PCT, FLASH_EFFECTS, MAX_FLASHES_PER_SECOND, flashRate, isFlash } from './flashBudget';

/** The most events inside any window of `windowMs` (start inclusive, end exclusive). */
function maxInWindow(timesMs: readonly number[], windowMs: number): number {
  const sorted = [...timesMs].sort((a, b) => a - b);
  let best = 0;
  let from = 0;
  for (let to = 0; to < sorted.length; to++) {
    while ((sorted[to] ?? 0) - (sorted[from] ?? 0) >= windowMs) from++;
    best = Math.max(best, to - from + 1);
  }
  return best;
}

/** Event times of one effect repeating at its fastest rate for `seconds`. */
function atRate(ratePerSecond: number, seconds: number): number[] {
  if (ratePerSecond <= 0) return [];
  const gap = 1000 / ratePerSecond;
  const out: number[] = [];
  for (let t = 0; t < seconds * 1000; t += gap) out.push(t);
  return out;
}

describe('flash limit, per effect (16.3)', () => {
  it('the thresholds are the ones in the requirement', () => {
    expect(FLASH_CHANGE_PCT).toBe(10);
    expect(MAX_FLASHES_PER_SECOND).toBe(3);
  });

  it('lists each effect once, with a rate at every level', () => {
    expect(new Set(FLASH_EFFECTS.map((e) => e.id)).size).toBe(FLASH_EFFECTS.length);
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) {
        expect(Number.isFinite(effect.ratePerSecond[level])).toBe(true);
        expect(effect.ratePerSecond[level]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('every effect that changes brightness by more than 10% flashes at most 3 times per second at every level', () => {
    for (const effect of FLASH_EFFECTS.filter(isFlash)) {
      for (const level of EFFECTS_LEVELS) {
        expect(flashRate(effect, level), `${effect.id} at ${level}`).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      }
    }
  });

  it('an effect of 10% or less does not count as a flash, whatever its rate', () => {
    const lamp = FLASH_EFFECTS.find((e) => e.id === 'lampFlicker');
    expect(lamp).toBeDefined();
    if (!lamp) return;
    expect(isFlash(lamp)).toBe(false);
    expect(flashRate(lamp, 'full')).toBe(0);
  });

  it('at the fastest rate, no 1 s window holds more than 3 starts of one effect', () => {
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) {
        const times = atRate(flashRate(effect, level), 10);
        expect(maxInWindow(times, 1000), `${effect.id} at ${level}`).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      }
    }
  });
});

describe('flash limit, still level and Reduced_Motion (16.2)', () => {
  it('the still level has no shaking, flickering or twinkling, and no particles', () => {
    for (const id of ['ghostFlinch', 'lampFlicker', 'starTwinkle']) {
      const effect = FLASH_EFFECTS.find((e) => e.id === id);
      expect(effect, id).toBeDefined();
      if (effect) expect(effect.ratePerSecond.still, id).toBe(0);
    }
    expect(particleCap('still')).toBe(0);
  });

  it('only gentle one-off fades remain at the still level, each within the limit', () => {
    const remaining = FLASH_EFFECTS.filter((e) => e.ratePerSecond.still > 0).map((e) => e.id);
    expect(remaining).toEqual(['captionAppear', 'ghostDissolve', 'dawnGlowSwell']);
    for (const effect of FLASH_EFFECTS) {
      expect(flashRate(effect, 'still')).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    }
  });

  it('never runs faster at a calmer level', () => {
    for (const effect of FLASH_EFFECTS) {
      for (let i = 1; i < EFFECTS_LEVELS.length; i++) {
        const richerLevel = EFFECTS_LEVELS[i - 1];
        const calmerLevel = EFFECTS_LEVELS[i];
        if (!richerLevel || !calmerLevel) throw new Error('level missing');
        expect(effect.ratePerSecond[calmerLevel], `${effect.id} at ${calmerLevel}`).toBeLessThanOrEqual(
          effect.ratePerSecond[richerLevel],
        );
      }
    }
  });
});

describe('flash limit, window helper', () => {
  it('counts the densest 1 s window', () => {
    expect(maxInWindow([0, 300, 600, 900, 1000], 1000)).toBe(4);
    expect(maxInWindow([0, 1000, 2000], 1000)).toBe(1);
    expect(maxInWindow([], 1000)).toBe(0);
  });
});

describe('flash limit, combined over the Cue vocabulary (16.4)', () => {
  // Pending task 2.1: `cues(prev, next)` in src/game/cues.ts. Feed every Cue kind through it
  // at the fastest cadence the session machine can produce (400 ms rep minimum, hold ticks),
  // map each Cue to the flashBudget effect it triggers, and assert maxInWindow(...) <= 3.
  it.todo('no 1 s window holds more than 3 qualifying flashes system-wide, for any Cue sequence');
});
