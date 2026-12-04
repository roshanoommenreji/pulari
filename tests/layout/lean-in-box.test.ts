// Haunted story, task 2.3 (Requirements 5.7, 5.8, Property 13): a leaning ghost's grown and shifted box never
// meets the Sun_Path, the Compact_Band (both bottom panels and the Form_Meter), the Mute_Button, the Camera view
// button, the Step_Mode Mirror_View or another ghost's resting box, at the eight Fit_Sizes and the two aspect ends,
// for every point of the ramp up to the limits in LEAN_LIMITS. The limits are recomputed here from the geometry
// and must equal the table (design.md, "Lean-in limits (task 2.3)"). Pure, node environment.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GHOST_BOXES, SUN_PATH_BOX, coverTransform, logicalToViewport } from '../../src/game/assets/storyMath';
import {
  LEAN_GROWTH_MAX,
  LEAN_LIMITS,
  LEAN_SHIFT_EASE_BACK_CAP,
  LEAN_SHIFT_MAX_FRACTION,
  LEAN_SHIFT_MULTIPLIER,
  LEAN_SIZES,
  leanLimit,
} from '../../src/game/leanIn';
import { compactBandRect } from '../../src/ui/hudLayout';
import {
  GHOSTS,
  NOT_ON_SCREEN_DURING_LEAN,
  allRegions,
  boxAt,
  boxFor,
  hitsAt,
  intersects,
  largestSafe,
  measuredRegions,
  mirrorBoxes,
  overlapAtRest,
  rampClear,
  SIZES,
} from './leanInRegions';

describe('the size lists agree', () => {
  it('LEAN_SIZES is the list the layout test measures', () => {
    expect(LEAN_SIZES).toEqual(SIZES);
  });
});

describe.each(SIZES)('the leaning ghost box at %i by %i', (w, h) => {
  it('at rest, only the Dock_Panels and the Caption_Plaques meet a ghost, and they are not on screen during a lean', () => {
    for (const g of GHOSTS) {
      const names = overlapAtRest(g, w, h);
      for (const n of names) {
        expect(
          NOT_ON_SCREEN_DURING_LEAN.some((family) => n.startsWith(family)),
          `${g} at rest meets ${n}`,
        ).toBe(true);
      }
      expect(measuredRegions(g, w, h).some((r) => intersects(boxAt(g, 0, w, h), r.box))).toBe(false);
    }
  });

  it('measures every region: the Sun_Path, the Compact_Band, the Mute_Button, the Camera view button, a Mirror_View and the other ghosts', () => {
    for (const g of GHOSTS) {
      const names = measuredRegions(g, w, h).map((r) => r.name);
      expect(names).toContain('Sun_Path');
      expect(names.some((n) => n.startsWith('Compact_Band'))).toBe(true);
      expect(names).toContain('Mute_Button');
      expect(names).toContain('Camera view button');
      expect(names).toHaveLength(new Set(names).size);
      for (const other of GHOSTS.filter((o) => o !== g)) expect(names).toContain(`${other} resting box`);
    }
    // Step_Mode Mirror_View boxes exist for the moves at this size (spec 5 is present).
    expect(mirrorBoxes(w, h).length).toBeGreaterThan(0);
  });

  it.each(GHOSTS)('%s: the limit in LEAN_LIMITS is the largest safe growth, then shift, at this size', (g) => {
    const tabled = LEAN_LIMITS[g][`${w}x${h}`];
    expect(tabled, `no entry for ${g} at ${w}x${h}`).toBeDefined();
    const maxShift = Math.min(LEAN_SHIFT_MAX_FRACTION * LEAN_SHIFT_MULTIPLIER[g], LEAN_SHIFT_EASE_BACK_CAP);
    const measured = largestSafe(g, LEAN_GROWTH_MAX, maxShift, w, h);
    expect(tabled).toEqual(measured);
  });

  it.each(GHOSTS)('%s: Property 13, every point of the ramp up to the limit is clear of every region', (g) => {
    const limit = leanLimit(g, w, h);
    expect(rampClear(g, limit.growth, limit.shift, w, h)).toBe(true);
    expect(hitsAt(g, limit.growth, limit.shift, w, h)).toEqual([]);
  });

  it.each(GHOSTS)('%s: Property 13 for any point of the ramp, random fractions and the end point', (g) => {
    const limit = leanLimit(g, w, h);
    const regions = measuredRegions(g, w, h);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (f) => {
        const box = boxFor(g, limit.growth * f, limit.shift * f, w, h);
        for (const r of regions) expect(intersects(box, r.box), `${g} meets ${r.name} at ${f}`).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it.each(GHOSTS)('%s: control, the full 25% and 15% (the unreduced pose) would meet a region unless the ghost is Chathan with the 4% shift', (g) => {
    const shift = LEAN_SHIFT_MAX_FRACTION * LEAN_SHIFT_MULTIPLIER[g];
    const full = hitsAt(g, LEAN_GROWTH_MAX, shift, w, h);
    if (g === 'odiyan') expect(full.length).toBeGreaterThan(0);
    if (g === 'yakshi') expect(full.length).toBeGreaterThan(0);
    if (g === 'chathan') {
      expect(full).toContain('Sun_Path');
      expect(hitsAt(g, LEAN_GROWTH_MAX, LEAN_SHIFT_EASE_BACK_CAP, w, h)).toEqual([]);
    }
  });

  it('the leaning boxes stay above the Compact_Band and clear of the Sun_Path in viewport pixels', () => {
    const band = compactBandRect(w, h);
    const t = coverTransform(w, h);
    const sun = logicalToViewport(SUN_PATH_BOX, t);
    for (const g of GHOSTS) {
      const limit = leanLimit(g, w, h);
      const box = boxFor(g, limit.growth, limit.shift, w, h);
      expect(box.y1).toBeLessThanOrEqual(band.y0 + 1e-6);
      expect(box.x1 <= sun.x0 + 1e-6 || box.x0 >= sun.x1 - 1e-6).toBe(true);
      // The feet stay where the resting box ends.
      expect(box.y1).toBeCloseTo(logicalToViewport(GHOST_BOXES[g], t).y1, 6);
    }
  });
});

describe('control: the region list does catch an overlap', () => {
  it('Odiyan grown by 25% meets Yakshi, and a ghost pushed far toward the centre meets the Sun_Path', () => {
    expect(hitsAt('odiyan', 0.25, 0, 1366, 768)).toContain('yakshi resting box');
    expect(hitsAt('chathan', 0, 0.15, 1366, 768)).toContain('Sun_Path');
    expect(allRegions('yakshi', 1366, 768).length).toBeGreaterThan(measuredRegions('yakshi', 1366, 768).length);
  });
});
