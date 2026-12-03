import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LARGE_MEASURED_MIN_FRACTION, LARGE_TEXT_GAP_VH, MIRROR_ASPECT, fitBelow } from './mirrorLayout';

/** Design D18: a Large_Mode box refitted below the measured text bottom. */
const planned = (w: number, h: number) => {
  const height = 0.45 * h;
  const width = height * MIRROR_ASPECT;
  return { x0: w / 2 - width / 2, x1: w / 2 + width / 2, y0: 0.98 * h - height, y1: 0.98 * h };
};

describe('fitBelow (D18)', () => {
  it('keeps the planned box when the text is high enough', () => {
    const box = planned(1920, 1080);
    expect(fitBelow(box, 100, 1920, 1080)).toEqual(box);
  });

  it('shrinks below a taller card at 1262x648', () => {
    const fitted = fitBelow(planned(1262, 648), 250, 1262, 648);
    expect(fitted).toBeDefined();
    expect(fitted!.y0).toBeGreaterThanOrEqual(250 + (LARGE_TEXT_GAP_VH / 100) * 648 - 1e-9);
  });

  it('falls back (undefined) when under 0.30H is left', () => {
    expect(fitBelow(planned(1366, 650), 600, 1366, 650)).toBeUndefined();
  });

  it('never intersects the text, stays 4:3, centred, no taller than planned, or falls back', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 900, max: 2200 }),
        fc.integer({ min: 600, max: 1200 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (w, h, share) => {
          const box = planned(w, h);
          const textBottom = share * h;
          const fitted = fitBelow(box, textBottom, w, h);
          if (fitted === undefined) {
            const room = 0.98 * h - (textBottom + 0.015 * h);
            expect(Math.min(box.y1 - box.y0, room)).toBeLessThan(LARGE_MEASURED_MIN_FRACTION * h);
            return;
          }
          const fw = fitted.x1 - fitted.x0;
          const fh = fitted.y1 - fitted.y0;
          expect(fitted.y0).toBeGreaterThanOrEqual(textBottom);
          expect(fw / fh).toBeCloseTo(MIRROR_ASPECT, 9);
          expect((fitted.x0 + fitted.x1) / 2).toBeCloseTo(w / 2, 9);
          expect(fh).toBeLessThanOrEqual(box.y1 - box.y0 + 1e-9);
          expect(fh).toBeGreaterThanOrEqual(LARGE_MEASURED_MIN_FRACTION * h - 1e-9);
        },
      ),
    );
  });
});
