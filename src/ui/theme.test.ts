import { describe, expect, it } from 'vitest';
import { MIN_TEXT_PX, TYPE_SCALE, typePx } from './hudLayout';
import {
  COLORS,
  MIN_CONTRAST_RATIO,
  TEXT_PAIRS,
  WOOD,
  WOOD_BACKGROUND,
  WOOD_BORDER,
  WOOD_SHADOW,
  WOOD_STOPS,
  contrastRatio,
  relativeLuminance,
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

describe('carved-wood tokens (sanity; the required contrast test is task 4.4)', () => {
  it('no gradient stop is lighter than the stated lightest colour', () => {
    for (const stop of WOOD_STOPS) {
      expect(relativeLuminance(stop)).toBeLessThanOrEqual(relativeLuminance(WOOD.lightest));
    }
  });

  it('uses CSS gradients only, with no image or network reference', () => {
    expect(WOOD_BACKGROUND).toContain('linear-gradient');
    expect(`${WOOD_BACKGROUND}${WOOD_BORDER}${WOOD_SHADOW}`).not.toMatch(/url\(|https?:/i);
  });
});

// Requirement 14, criterion 2 (task 4.4). The panels are opaque, so the check is a colour-pair test against the
// lightest colour any layer of the panel can paint. The layers are parsed from the real token strings.
describe('carved-wood contrast (R14.2)', () => {
  const HEX = /#[0-9a-f]{6}\b/gi;
  const RGBA = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/gi;
  const hexesOf = (css: string): string[] => css.match(HEX) ?? [];
  const rgbasOf = (css: string) =>
    [...css.matchAll(RGBA)].map((m) => ({ r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4]) }));
  const TEXT_COLOURS = [COLORS.text, COLORS.countdownText];

  it('the background paints no colour lighter than WOOD.lightest, and its stripes only darken', () => {
    const hexes = hexesOf(WOOD_BACKGROUND);
    expect(hexes.length).toBeGreaterThan(0);
    for (const hex of hexes) {
      expect(relativeLuminance(hex)).toBeLessThanOrEqual(relativeLuminance(WOOD.lightest));
    }
    const stripes = rgbasOf(WOOD_BACKGROUND);
    expect(stripes.length).toBeGreaterThan(0);
    for (const s of stripes) {
      // Black at any alpha moves a pixel towards black, never towards white.
      expect([s.r, s.g, s.b]).toEqual([0, 0, 0]);
      expect(s.a).toBeGreaterThanOrEqual(0);
      expect(s.a).toBeLessThanOrEqual(1);
    }
    expect(WOOD_BACKGROUND).not.toMatch(/\b(?:hsla?\(|rgb\(|color-mix|white)|#[0-9a-f]{3}\b/i);
  });

  it('every parsed background colour is a declared WOOD stop', () => {
    const declared = WOOD_STOPS.map((s) => s.toLowerCase());
    for (const hex of hexesOf(WOOD_BACKGROUND)) expect(declared).toContain(hex.toLowerCase());
  });

  it('every text colour is at least 7:1 against every wood stop and the lightest colour', () => {
    for (const fg of TEXT_COLOURS) {
      for (const bg of [...WOOD_STOPS, WOOD.lightest, ...hexesOf(WOOD_BACKGROUND)]) {
        expect(contrastRatio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(MIN_CONTRAST_RATIO);
      }
    }
  });

  it('the wood text pairs are in TEXT_PAIRS and use the lightest colour', () => {
    const onWood = TEXT_PAIRS.filter((p) => p.background === WOOD.lightest);
    expect(onWood.map((p) => p.foreground).sort()).toEqual([...TEXT_COLOURS].sort());
  });

  it('the shadow adds only black or the inner gold line, and the gold edge is never a text background', () => {
    for (const hex of hexesOf(WOOD_SHADOW)) expect(hex.toLowerCase()).toBe(WOOD.edgeInner.toLowerCase());
    for (const s of rgbasOf(WOOD_SHADOW)) expect([s.r, s.g, s.b]).toEqual([0, 0, 0]);
    expect(hexesOf(WOOD_BORDER).map((h) => h.toLowerCase())).toEqual([WOOD.edge.toLowerCase()]);
    for (const p of TEXT_PAIRS) {
      expect(p.background.toLowerCase()).not.toBe(WOOD.edge.toLowerCase());
      expect(p.background.toLowerCase()).not.toBe(WOOD.edgeInner.toLowerCase());
    }
  });
});
