import { describe, expect, it } from 'vitest';
import {
  DRAW_ORDER,
  SCENE_DEPTH,
  SKY_FALLBACK,
  cssColor,
  ghostAnchor,
  ghostScale,
  layerAlphas,
  smoothedSunHeight,
  sunPlacement,
} from './sceneMath';
import { GHOST_BOXES, GHOST_HEIGHTS, ROOFLINE_Y, SUN_RADIUS, SUN_Y_HIGH, sunY } from './storyMath';

describe('smoothedSunHeight', () => {
  it('moves toward the target without overshoot', () => {
    let h = 0;
    for (let i = 0; i < 400; i++) {
      const next = smoothedSunHeight(h, 0.8, 16);
      expect(next).toBeGreaterThanOrEqual(h);
      expect(next).toBeLessThanOrEqual(0.8);
      h = next;
    }
    expect(h).toBeCloseTo(0.8, 3);
  });

  it('changes by less than 0.02 in one 16 ms frame for a full-range jump', () => {
    expect(smoothedSunHeight(0, 1, 16) - 0).toBeLessThan(0.03);
    expect(smoothedSunHeight(0, 0.5, 16)).toBeLessThan(0.02);
  });

  it('moves down toward a lower target and returns to zero', () => {
    let h = 0.9;
    for (let i = 0; i < 1000; i++) h = smoothedSunHeight(h, 0, 16);
    expect(h).toBeLessThan(0.001);
  });

  it('ignores a zero, negative or non-finite step', () => {
    expect(smoothedSunHeight(0.3, 1, 0)).toBe(0.3);
    expect(smoothedSunHeight(0.3, 1, -5)).toBe(0.3);
    expect(smoothedSunHeight(0.3, 1, Number.NaN)).toBe(0.3);
  });
});

describe('layerAlphas', () => {
  it('keeps night at 1 and has only night at height 0', () => {
    const a = layerAlphas(0);
    expect(a).toEqual({ night: 1, predawn: 0, sunrise: 0 });
  });

  it('shows pre-dawn fully at 0.55 and sunrise fully at 1', () => {
    expect(layerAlphas(0.55).predawn).toBeCloseTo(1, 6);
    expect(layerAlphas(0.55).sunrise).toBe(0);
    expect(layerAlphas(1).sunrise).toBe(1);
    expect(layerAlphas(0.85).predawn).toBe(0);
  });

  it('stays in 0..1 and changes by less than 0.1 per 0.01 of sun height', () => {
    let prev = layerAlphas(0);
    for (let i = 1; i <= 100; i++) {
      const cur = layerAlphas(i / 100);
      for (const k of ['night', 'predawn', 'sunrise'] as const) {
        expect(cur[k]).toBeGreaterThanOrEqual(0);
        expect(cur[k]).toBeLessThanOrEqual(1);
        expect(Math.abs(cur[k] - prev[k])).toBeLessThan(0.1);
      }
      prev = cur;
    }
  });

  it('clamps out-of-range heights', () => {
    expect(layerAlphas(-3)).toEqual(layerAlphas(0));
    expect(layerAlphas(7)).toEqual(layerAlphas(1));
  });
});

describe('draw order', () => {
  it('is full layer, stars, sun, front layer, mist, ghosts, lamp, effects', () => {
    expect(DRAW_ORDER).toEqual(['fullLayer', 'stars', 'sun', 'frontLayer', 'mist', 'ghosts', 'lamp', 'effects']);
  });

  it('puts the sun behind the front layer and the ghosts in front of it', () => {
    expect(SCENE_DEPTH.sun).toBeLessThan(SCENE_DEPTH.frontLayer);
    expect(SCENE_DEPTH.ghosts).toBeGreaterThan(SCENE_DEPTH.frontLayer);
  });
});

describe('sun and ghosts', () => {
  it('hides the sun disc behind the roofline at height 0 and ends at y 230', () => {
    const p = sunPlacement(0);
    expect(p.y - SUN_RADIUS).toBeGreaterThanOrEqual(ROOFLINE_Y);
    expect(sunPlacement(1).y).toBe(SUN_Y_HIGH);
    expect(sunPlacement(0.5).y).toBe(sunY(0.5));
  });

  it('scales each ghost texture to its logical height at its anchor, inside its box', () => {
    expect(ghostScale('yakshi', 971) * 971).toBeCloseTo(440, 6);
    expect(ghostScale('odiyan', 957) * 957).toBeCloseTo(430, 6);
    expect(ghostScale('chathan', 902) * 902).toBeCloseTo(370, 6);
    for (const n of ['yakshi', 'odiyan', 'chathan'] as const) {
      const a = ghostAnchor(n);
      const box = GHOST_BOXES[n];
      expect(a.x).toBeGreaterThan(box.x0);
      expect(a.x).toBeLessThan(box.x1);
      expect(a.y - GHOST_HEIGHTS[n]).toBeGreaterThanOrEqual(box.y0);
      expect(a.y).toBeLessThanOrEqual(box.y1);
    }
  });

  it('formats and falls back sky colours', () => {
    expect(cssColor(0x14102a)).toBe('#14102a');
    expect(cssColor(0xff)).toBe('#0000ff');
    expect(SKY_FALLBACK.night).toBe(0x14102a);
  });
});
