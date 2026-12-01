import { describe, expect, it } from 'vitest';
import { MIN_TEXT_PX, TYPE_SCALE, typePx } from './hudLayout';
import { MIN_CONTRAST_RATIO, TEXT_PAIRS, contrastRatio } from './theme';

describe('theme contrast (R24.4)', () => {
  it('matches the known WCAG extremes', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });

  it.each(TEXT_PAIRS.map((p) => [p.name, p] as const))('%s is at least 7:1', (_name, pair) => {
    expect(contrastRatio(pair.foreground, pair.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_RATIO);
  });
});

describe('theme sizes (R24.1 to R24.3, R24.10), values now in hudLayout', () => {
  it('headline, body and count have the new sizes at 1080 px', () => {
    expect(typePx('headline', 1080)).toBeCloseTo(97.2, 5);
    expect(typePx('body', 1080)).toBe(54);
    expect(typePx('count', 1080)).toBeCloseTo(129.6, 5);
  });

  it('no role is under 32 px at any viewport height', () => {
    for (const h of [0, 100, 300, 480, 720, 768, 1080, 1440, 2160, 4000]) {
      for (const role of Object.keys(TYPE_SCALE) as Array<keyof typeof TYPE_SCALE>) {
        expect(typePx(role, h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
      }
    }
  });
});
