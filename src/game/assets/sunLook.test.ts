/** The sun's dawn look (haunted-ui-and-audio, Requirements 3.8 to 3.11, 16.6). */
import { describe, expect, it } from 'vitest';
import { FLASH_EFFECTS, isFlash } from '../flashBudget';
import { HALO_PEAK, haloAlphaAt, sunColour, sunExtent } from './sunLook';

const CHANNELS = ['r', 'g', 'b'] as const;

describe('sunColour', () => {
  it('is deep orange at 0 and warm yellow at 1', () => {
    expect(sunColour(0)).toEqual({ r: 0xd9, g: 0x48, b: 0x0f });
    expect(sunColour(1)).toEqual({ r: 0xff, g: 0xd6, b: 0x5c });
  });

  it('clamps outside 0 to 1', () => {
    expect(sunColour(-3)).toEqual(sunColour(0));
    expect(sunColour(7)).toEqual(sunColour(1));
  });

  it('has integer, monotone channels that change by at most 3% of full scale per 0.02 of height', () => {
    for (let i = 0; i < 50; i++) {
      const a = sunColour(i * 0.02);
      const b = sunColour((i + 1) * 0.02);
      for (const ch of CHANNELS) {
        expect(Number.isInteger(b[ch])).toBe(true);
        expect(b[ch]).toBeGreaterThanOrEqual(a[ch]);
        expect((b[ch] - a[ch]) / 255).toBeLessThanOrEqual(0.03);
      }
    }
  });
});

describe('halo and extent', () => {
  it('is 0 at 350 px before the swell and visible after it', () => {
    expect(haloAlphaAt(350, 1)).toBe(0);
    expect(haloAlphaAt(350, 1.6)).toBeGreaterThanOrEqual(0.05);
  });

  it('is flat inside the disc, falls without a jump and is 0 at its radius', () => {
    expect(haloAlphaAt(0, 1)).toBe(HALO_PEAK);
    expect(haloAlphaAt(275, 1)).toBe(0);
    let prev = haloAlphaAt(0, 1);
    for (let d = 1; d <= 300; d++) {
      const a = haloAlphaAt(d, 1);
      expect(a).toBeLessThanOrEqual(prev);
      expect(prev - a).toBeLessThan(0.01);
      prev = a;
    }
  });

  it('gives the disc and halo radii at the dawn swell', () => {
    expect(sunExtent(1.6).disc).toBeCloseTo(176, 9);
    expect(sunExtent(1.6).halo).toBeCloseTo(440, 9);
    expect(sunExtent(1)).toEqual({ disc: 110, halo: 275 });
  });
});

describe('flash rows', () => {
  it('lists sunColour, sunHalo and sunSwell as non-flashes of at most 3% per update', () => {
    for (const id of ['sunColour', 'sunHalo', 'sunSwell']) {
      const row = FLASH_EFFECTS.find((e) => e.id === id);
      expect(row).toBeDefined();
      expect(row!.maxChangePct).toBeLessThanOrEqual(3);
      expect(isFlash(row!)).toBe(false);
    }
  });
});
