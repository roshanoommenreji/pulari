import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { openingFadeMul } from './storyOpening';

describe('openingFadeMul (the scene multiplier of the opening, design S12)', () => {
  it('starts at `from`, rises linearly and is 1 at the end of the fade', () => {
    expect(openingFadeMul(0, 0, 1500)).toBe(0);
    expect(openingFadeMul(0, 750, 1500)).toBeCloseTo(0.5, 9);
    expect(openingFadeMul(0, 1500, 1500)).toBe(1);
    expect(openingFadeMul(0.4, 750, 1500)).toBeCloseTo(0.7, 9);
  });

  it('is 1 once the fade is over, so the normal ghost drawing takes over with no jump', () => {
    expect(openingFadeMul(0.2, 99999, 1500)).toBe(1);
  });

  it('**Validates: Requirements 2.4, 2.6** is monotone and stays in [from, 1] for any fade', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 0, max: 10000 }),
        fc.integer({ min: 0, max: 100 }),
        (from, durationMs, elapsed, step) => {
          const a = openingFadeMul(from, elapsed, durationMs);
          const b = openingFadeMul(from, elapsed + step, durationMs);
          expect(a).toBeGreaterThanOrEqual(from - 1e-12);
          expect(a).toBeLessThanOrEqual(1);
          expect(b).toBeGreaterThanOrEqual(a);
        },
      ),
      { numRuns: 150 },
    );
  });
});
