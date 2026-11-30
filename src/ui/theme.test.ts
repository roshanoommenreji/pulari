import { describe, expect, it } from 'vitest';
import {
  BODY_SIZE,
  HEADLINE_SIZE,
  MIN_BODY_AT_REFERENCE_PX,
  MIN_CONTRAST_RATIO,
  MIN_HEADLINE_AT_REFERENCE_PX,
  MIN_TEXT_PX,
  REFERENCE_VIEWPORT_HEIGHT_PX,
  TEXT_PAIRS,
  clampCss,
  contrastRatio,
  sizeAtViewportHeight,
} from './theme';

describe('theme contrast (R24.4)', () => {
  it('matches the known WCAG extremes', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });

  it.each(TEXT_PAIRS.map((p) => [p.name, p] as const))('%s is at least 7:1', (_name, pair) => {
    expect(contrastRatio(pair.foreground, pair.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_RATIO);
  });
});

describe('theme sizes (R24.1 to R24.3)', () => {
  it('headline is at least 64 px at a 1080 px viewport height', () => {
    expect(sizeAtViewportHeight(HEADLINE_SIZE, REFERENCE_VIEWPORT_HEIGHT_PX)).toBeGreaterThanOrEqual(
      MIN_HEADLINE_AT_REFERENCE_PX,
    );
  });

  it('body text is at least 32 px at a 1080 px viewport height', () => {
    expect(sizeAtViewportHeight(BODY_SIZE, REFERENCE_VIEWPORT_HEIGHT_PX)).toBeGreaterThanOrEqual(
      MIN_BODY_AT_REFERENCE_PX,
    );
  });

  it('no text is under 22 px at any viewport height', () => {
    for (const h of [0, 100, 300, 480, 720, 1080, 1440, 2160, 4000]) {
      expect(sizeAtViewportHeight(HEADLINE_SIZE, h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
      expect(sizeAtViewportHeight(BODY_SIZE, h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
    }
  });

  it('writes the exact clamp() values from the requirement', () => {
    expect(clampCss(HEADLINE_SIZE)).toBe('clamp(40px, 6vh, 96px)');
    expect(clampCss(BODY_SIZE)).toBe('clamp(22px, 3.2vh, 48px)');
  });
});
