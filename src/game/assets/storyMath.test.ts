import { describe, expect, it } from 'vitest';
import {
  GHOST_MAX_ALPHA,
  LAMP_SCALE_MAX,
  LAMP_SCALE_MIN,
  SKY_DAWN,
  SKY_NIGHT,
  SUN_Y_HIDDEN,
  SUN_Y_HIGH,
  ghostAlpha,
  lampScale,
  skyColor,
  sunY,
} from './storyMath';

describe('sunY', () => {
  it('maps 0 to below the horizon and 1 to high', () => {
    expect(sunY(0)).toBe(SUN_Y_HIDDEN);
    expect(sunY(1)).toBe(SUN_Y_HIGH);
    expect(sunY(0.5)).toBe((SUN_Y_HIDDEN + SUN_Y_HIGH) / 2);
  });
  it('clamps out-of-range and non-finite input', () => {
    expect(sunY(-3)).toBe(SUN_Y_HIDDEN);
    expect(sunY(7)).toBe(SUN_Y_HIGH);
    expect(sunY(Number.NaN)).toBe(SUN_Y_HIDDEN);
  });
  it('never moves down as the height rises', () => {
    let prev = sunY(0);
    for (let i = 1; i <= 20; i++) {
      const y = sunY(i / 20);
      expect(y).toBeLessThanOrEqual(prev);
      prev = y;
    }
  });
});

describe('skyColor', () => {
  it('runs from night to dawn and clamps', () => {
    expect(skyColor(0)).toBe(SKY_NIGHT);
    expect(skyColor(1)).toBe(SKY_DAWN);
    expect(skyColor(-1)).toBe(SKY_NIGHT);
    expect(skyColor(9)).toBe(SKY_DAWN);
  });
});

describe('ghostAlpha', () => {
  it('is invisible at presence 0 and at the maximum at 1', () => {
    expect(ghostAlpha(0)).toBe(0);
    expect(ghostAlpha(1)).toBe(GHOST_MAX_ALPHA);
  });
  it('clamps out-of-range presence', () => {
    expect(ghostAlpha(-1)).toBe(0);
    expect(ghostAlpha(2)).toBe(GHOST_MAX_ALPHA);
  });
});

describe('lampScale', () => {
  it('starts at the minimum, peaks at 4 s and is back at the minimum at 10 s', () => {
    expect(lampScale(0)).toBeCloseTo(LAMP_SCALE_MIN, 10);
    expect(lampScale(4000)).toBeCloseTo(LAMP_SCALE_MAX, 10);
    expect(lampScale(10000)).toBeCloseTo(LAMP_SCALE_MIN, 10);
  });
  it('grows during the 4 s in-breath and shrinks during the 6 s out-breath', () => {
    expect(lampScale(2000)).toBeGreaterThan(lampScale(1000));
    expect(lampScale(3999)).toBeGreaterThan(lampScale(2000));
    expect(lampScale(5000)).toBeLessThan(lampScale(4000));
    expect(lampScale(9000)).toBeLessThan(lampScale(7000));
  });
  it('repeats every 10 s and stays within its bounds', () => {
    expect(lampScale(2500)).toBeCloseTo(lampScale(12500), 10);
    expect(lampScale(57000)).toBeCloseTo(lampScale(7000), 10);
    for (let ms = 0; ms <= 60000; ms += 250) {
      const s = lampScale(ms);
      expect(s).toBeGreaterThanOrEqual(LAMP_SCALE_MIN - 1e-9);
      expect(s).toBeLessThanOrEqual(LAMP_SCALE_MAX + 1e-9);
    }
  });
  it('treats negative or non-finite time as the start', () => {
    expect(lampScale(-5)).toBeCloseTo(LAMP_SCALE_MIN, 10);
    expect(lampScale(Number.NaN)).toBeCloseTo(LAMP_SCALE_MIN, 10);
  });
});
