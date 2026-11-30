import { describe, expect, it } from 'vitest';
import { shouldOfferKeyboard } from './calibrationPolicy';

describe('shouldOfferKeyboard', () => {
  it.each([0, 1, 2])('is false for %i failures', (n) => {
    expect(shouldOfferKeyboard(n)).toBe(false);
  });

  it('is true for 3 failures', () => {
    expect(shouldOfferKeyboard(3)).toBe(true);
  });
});
