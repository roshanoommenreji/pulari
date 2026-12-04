import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import { ROUTINE } from '../session/routine';
import { GHOST_BOXES, LOGICAL_WIDTH, leanGhostBox } from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import { EFFECTS_LEVELS } from './effectsLevel';
import type { EffectsLevel } from './effectsLevel';
import {
  BALANCE_HOLD_MOVES,
  LEAN_DRONE_MAX_DB,
  LEAN_DURATION_BALANCE_MS,
  LEAN_DURATION_MS,
  LEAN_EASE_BACK_MS,
  LEAN_GROWTH_MAX,
  LEAN_LAMP_FLICKER_MAX_PCT,
  LEAN_LIMITS,
  LEAN_OPACITY_DIP_MAX,
  LEAN_REST,
  LEAN_SHIFT_EASE_BACK_CAP,
  LEAN_SHIFT_MAX_FRACTION,
  LEAN_SHIFT_MULTIPLIER,
  LEAN_SPEED_CAP_PER_S,
  LEAN_WAIT_MS,
  easeBackTo,
  leanDurationMs,
  leanIn,
  leanLimit,
  leanPoseFor,
  leanProgress,
} from './leanIn';
import type { LeanInPose } from './leanIn';

const GHOSTS: readonly GhostName[] = ['yakshi', 'odiyan', 'chathan'];
const MOVES: readonly MoveId[] = ROUTINE.map((r) => r.moveId);
const moveArb = fc.constantFrom<MoveId>(...MOVES);
const levelArb = fc.constantFrom<EffectsLevel>(...EFFECTS_LEVELS);
const ghostArb = fc.constantFrom<GhostName>(...GHOSTS);
const sinceArb = fc.double({ min: 0, max: 60_000, noNaN: true });
const FIELDS = ['growth', 'shiftFraction', 'droneDb', 'lampFlickerPct'] as const;

/** Distance of a pose from rest, per field, so that "closer to rest" is a comparison of numbers. */
function dist(p: LeanInPose): Record<(typeof FIELDS)[number] | 'opacityMul', number> {
  return {
    growth: p.growth,
    shiftFraction: p.shiftFraction,
    droneDb: p.droneDb,
    lampFlickerPct: p.lampFlickerPct,
    opacityMul: 1 - p.opacityMul,
  };
}

describe('the constants of the design', () => {
  it('are the values of Requirement 5', () => {
    expect(LEAN_WAIT_MS).toBe(8000);
    expect(LEAN_DURATION_MS).toBe(6000);
    expect(LEAN_DURATION_BALANCE_MS).toBe(12000);
    expect(LEAN_EASE_BACK_MS).toBe(1500);
    expect(LEAN_GROWTH_MAX).toBe(0.25);
    expect(LEAN_SHIFT_MAX_FRACTION).toBe(0.15);
    expect(LEAN_SPEED_CAP_PER_S).toBe(0.04);
    expect(LEAN_DRONE_MAX_DB).toBe(3);
    expect(LEAN_LAMP_FLICKER_MAX_PCT).toBe(10);
    expect(LEAN_OPACITY_DIP_MAX).toBe(0.1);
  });

  it('give Odiyan no sideways shift and the other two the full multiplier', () => {
    expect(LEAN_SHIFT_MULTIPLIER).toEqual({ yakshi: 1, odiyan: 0, chathan: 1 });
  });

  it('name exactly Vrikshasana and Virabhadrasana II as the Balance_Holds', () => {
    expect([...BALANCE_HOLD_MOVES].sort()).toEqual(['virabhadrasana-ii', 'vrikshasana']);
    for (const m of MOVES) expect(leanDurationMs(m)).toBe(BALANCE_HOLD_MOVES.includes(m) ? 12000 : 6000);
  });
});

describe('Property 9: the lean-in amount is zero under the wait and within [0, 1] after', () => {
  // Feature: haunted-story, Property 9: the lean-in amount is zero under the wait and bounded within [0, 1] after
  // **Validates: Requirements 5.1, 5.3, 5.4, 5.14**
  it('f is 0 for any time up to Lean_Wait and in [0, 1] for every input', () => {
    fc.assert(
      fc.property(fc.oneof(sinceArb, fc.double({ noNaN: false })), moveArb, (since, move) => {
        const f = leanProgress(since, move);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(1);
        if (!(since > LEAN_WAIT_MS)) expect(f).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('every field of the pose is at rest under the wait, at every level and Reduced_Motion setting', () => {
    fc.assert(
      fc.property(fc.double({ min: -5000, max: LEAN_WAIT_MS, noNaN: true }), moveArb, levelArb, fc.boolean(), (since, move, level, reduced) => {
        expect(leanIn(since, move, level, reduced)).toEqual(LEAN_REST);
      }),
      { numRuns: 200 },
    );
  });

  it('the pose stays within the documented maxima and is non-decreasing in time', () => {
    fc.assert(
      fc.property(moveArb, levelArb, fc.boolean(), (move, level, reduced) => {
        let prev = leanIn(0, move, level, reduced);
        for (let t = 0; t <= 30_000; t += 50) {
          const p = leanIn(t, move, level, reduced);
          expect(p.growth).toBeGreaterThanOrEqual(0);
          expect(p.growth).toBeLessThanOrEqual(LEAN_GROWTH_MAX);
          expect(p.shiftFraction).toBeLessThanOrEqual(LEAN_SHIFT_MAX_FRACTION);
          expect(p.droneDb).toBeLessThanOrEqual(LEAN_DRONE_MAX_DB);
          expect(p.lampFlickerPct).toBeLessThanOrEqual(LEAN_LAMP_FLICKER_MAX_PCT);
          expect(p.opacityMul).toBeGreaterThanOrEqual(1 - LEAN_OPACITY_DIP_MAX - 1e-12);
          expect(p.opacityMul).toBeLessThanOrEqual(1);
          for (const k of FIELDS) expect(p[k]).toBeGreaterThanOrEqual(prev[k]);
          expect(p.opacityMul).toBeLessThanOrEqual(prev.opacityMul);
          prev = p;
        }
      }),
      { numRuns: 20 },
    );
  });

  it('reaches the full pose at Lean_Wait plus Lean_Duration and holds it', () => {
    const p = leanIn(LEAN_WAIT_MS + LEAN_DURATION_MS, 'gaja-vadivu', 'full', false);
    expect(p).toEqual({ growth: 0.25, shiftFraction: 0.15, droneDb: 3, lampFlickerPct: 10, opacityMul: 1 });
    expect(leanIn(10 * 60_000, 'gaja-vadivu', 'full', false)).toEqual(p);
    expect(leanProgress(Infinity, 'gaja-vadivu')).toBe(1);
    expect(leanProgress(NaN, 'gaja-vadivu')).toBe(0);
  });
});

describe('Property 10: a Progress_Event eases the lean back to rest within 1.5 s', () => {
  // Feature: haunted-story, Property 10: a Progress_Event always eases the lean back to rest within 1.5 s
  // **Validates: Requirements 5.2**
  it('is at rest at LEAN_EASE_BACK_MS and each field is closer to rest at every step before it', () => {
    fc.assert(
      fc.property(sinceArb, moveArb, levelArb, fc.boolean(), (since, move, level, reduced) => {
        const pose = leanIn(since, move, level, reduced);
        expect(easeBackTo(pose, 0)).toEqual(pose);
        let prev = dist(pose);
        for (let e = 10; e <= LEAN_EASE_BACK_MS; e += 10) {
          const d = dist(easeBackTo(pose, e));
          for (const k of [...FIELDS, 'opacityMul'] as const) expect(d[k]).toBeLessThanOrEqual(prev[k] + 1e-12);
          prev = d;
        }
        const end = easeBackTo(pose, LEAN_EASE_BACK_MS);
        for (const k of FIELDS) expect(end[k]).toBe(0);
        expect(end.opacityMul).toBe(1);
        expect(easeBackTo(pose, LEAN_EASE_BACK_MS + 5000)).toEqual(LEAN_REST);
      }),
      { numRuns: 100 },
    );
  });

  it('a pose at rest stays at rest', () => {
    for (let e = 0; e <= 3000; e += 100) expect(easeBackTo(LEAN_REST, e)).toEqual(LEAN_REST);
  });

  it('a time before the event leaves the pose as it was', () => {
    const pose = leanIn(12_000, 'gaja-vadivu', 'full', false);
    expect(easeBackTo(pose, -100)).toEqual(pose);
  });
});

describe('Property 11: the lean-in position never exceeds the speed cap', () => {
  // Feature: haunted-story, Property 11: lean-in position never exceeds the speed cap
  // **Validates: Requirements 5.9**
  const capPx = LEAN_SPEED_CAP_PER_S * LOGICAL_WIDTH;

  it('over any 1000 ms of the full-speed ramp the shift moves at most 4% of the scene width', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 40_000, noNaN: true }), moveArb, (t, move) => {
        const a = leanIn(t, move, 'full', false).shiftFraction * LOGICAL_WIDTH;
        const b = leanIn(t + 1000, move, 'full', false).shiftFraction * LOGICAL_WIDTH;
        expect(Math.abs(b - a)).toBeLessThanOrEqual(capPx);
      }),
      { numRuns: 300 },
    );
  });

  it('measures the peak speed of the ramp: 0.0375 per second at 6 s, half of it for a Balance_Hold', () => {
    const peak = (move: MoveId): number => {
      let best = 0;
      for (let t = 0; t < 30_000; t += 1) {
        const dx = leanIn(t + 1, move, 'full', false).shiftFraction - leanIn(t, move, 'full', false).shiftFraction;
        best = Math.max(best, dx * 1000);
      }
      return best;
    };
    const full = peak('gaja-vadivu');
    const balance = peak('vrikshasana');
    expect(full).toBeCloseTo((1.5 * LEAN_SHIFT_MAX_FRACTION) / (LEAN_DURATION_MS / 1000), 4);
    expect(full).toBeLessThan(LEAN_SPEED_CAP_PER_S);
    expect(balance).toBeCloseTo(full / 2, 4);
    expect(balance).toBeLessThan(LEAN_SPEED_CAP_PER_S / 2);
  });

  it('a Balance_Hold at time t has the amount of the full-speed ramp at the matching earlier time (half speed)', () => {
    for (let d = 0; d <= LEAN_DURATION_MS; d += 250) {
      const normal = leanProgress(LEAN_WAIT_MS + d, 'gaja-vadivu');
      for (const m of BALANCE_HOLD_MOVES) expect(leanProgress(LEAN_WAIT_MS + 2 * d, m)).toBeCloseTo(normal, 12);
    }
    expect(leanProgress(LEAN_WAIT_MS + LEAN_DURATION_MS, 'vrikshasana')).toBeCloseTo(0.5, 12);
    expect(leanProgress(LEAN_WAIT_MS + LEAN_DURATION_BALANCE_MS, 'virabhadrasana-ii')).toBe(1);
  });

  it('the ease-back of 15% over 1.5 s would break the cap, and the 4% shift limit does not', () => {
    const peakBack = (shift: number): number => {
      const pose: LeanInPose = { ...LEAN_REST, shiftFraction: shift };
      let best = 0;
      for (let e = 0; e < LEAN_EASE_BACK_MS; e += 1) {
        best = Math.max(best, (easeBackTo(pose, e).shiftFraction - easeBackTo(pose, e + 1).shiftFraction) * 1000);
      }
      return best;
    };
    expect(LEAN_SHIFT_EASE_BACK_CAP).toBeCloseTo(0.04, 12);
    expect(peakBack(LEAN_SHIFT_MAX_FRACTION)).toBeGreaterThan(LEAN_SPEED_CAP_PER_S);
    expect(peakBack(LEAN_SHIFT_EASE_BACK_CAP)).toBeLessThanOrEqual(LEAN_SPEED_CAP_PER_S + 1e-6);
  });

  it('every drawn pose (ramp and ease-back from any point of it) of every ghost stays under the cap per second', () => {
    fc.assert(
      fc.property(ghostArb, moveArb, fc.double({ min: 8000, max: 26_000, noNaN: true }), (ghost, move, since) => {
        for (const [w, h] of [[1366, 768], [1280, 800], [1530, 1000], [1000, 600]] as const) {
          const drawn = (s: number): LeanInPose => leanPoseFor(ghost, leanIn(s, move, 'full', false), w, h);
          const pose = drawn(since);
          // Ramp: 1000 ms apart.
          expect(Math.abs(drawn(since + 1000).shiftFraction - pose.shiftFraction)).toBeLessThanOrEqual(LEAN_SPEED_CAP_PER_S + 1e-12);
          // Ease-back: any 1000 ms window of it.
          for (let e = 0; e <= LEAN_EASE_BACK_MS; e += 100) {
            const a = easeBackTo(pose, e).shiftFraction;
            const b = easeBackTo(pose, e + 1000).shiftFraction;
            expect(Math.abs(a - b)).toBeLessThanOrEqual(LEAN_SPEED_CAP_PER_S + 1e-12);
          }
          // The instantaneous speed too, per millisecond.
          for (let e = 0; e < LEAN_EASE_BACK_MS; e += 25) {
            const v = (easeBackTo(pose, e).shiftFraction - easeBackTo(pose, e + 1).shiftFraction) * 1000;
            expect(v).toBeLessThanOrEqual(LEAN_SPEED_CAP_PER_S + 1e-6);
          }
        }
      }),
      { numRuns: 60 },
    );
  });
});

describe('Property 12: Reduced_Motion changes only opacity, by a bounded step', () => {
  // Feature: haunted-story, Property 12: Reduced_Motion changes only opacity, by a bounded step
  // **Validates: Requirements 5.11**
  it('growth and shift are 0 and opacity changes by at most 10% over any 16 ms, at every level', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 40_000, noNaN: true }), moveArb, levelArb, (t, move, level) => {
        const a = leanIn(t, move, level, true);
        const b = leanIn(t + 16, move, level, true);
        for (const p of [a, b]) {
          expect(p.growth).toBe(0);
          expect(p.shiftFraction).toBe(0);
          expect(p.lampFlickerPct).toBe(0);
          expect(p.opacityMul).toBeGreaterThanOrEqual(1 - LEAN_OPACITY_DIP_MAX - 1e-12);
          expect(p.opacityMul).toBeLessThanOrEqual(1);
        }
        expect(Math.abs(b.opacityMul - a.opacityMul)).toBeLessThanOrEqual(LEAN_OPACITY_DIP_MAX);
      }),
      { numRuns: 300 },
    );
  });

  it('the still effects level behaves as Reduced_Motion even when Reduced_Motion is off', () => {
    for (const m of ['gaja-vadivu', 'vrikshasana'] as const) {
      for (let t = 0; t <= 30_000; t += 500) {
        const still = leanIn(t, m, 'still', false);
        expect(still.growth).toBe(0);
        expect(still.shiftFraction).toBe(0);
        expect(still).toEqual(leanIn(t, m, 'full', true));
      }
    }
  });

  it('the opacity step per 16 ms is far under the bound, measured (peak 0.1 x 1.5 / 6 s x 16 ms)', () => {
    let best = 0;
    for (let t = 0; t < 30_000; t += 1) best = Math.max(best, Math.abs(leanIn(t + 16, 'gaja-vadivu', 'full', true).opacityMul - leanIn(t, 'gaja-vadivu', 'full', true).opacityMul));
    expect(best).toBeCloseTo((LEAN_OPACITY_DIP_MAX * 1.5 * 16) / LEAN_DURATION_MS, 4);
    expect(best).toBeLessThan(LEAN_OPACITY_DIP_MAX / 100);
  });
});

describe('the pose a ghost is drawn with', () => {
  it('Odiyan never shifts and the other two are scaled to their measured limit at the tested sizes', () => {
    const full = leanIn(LEAN_WAIT_MS + LEAN_DURATION_MS, 'gaja-vadivu', 'full', false);
    for (const ghost of GHOSTS) {
      for (const key of Object.keys(LEAN_LIMITS[ghost])) {
        const [w, h] = key.split('x').map(Number) as [number, number];
        const limit = LEAN_LIMITS[ghost][key];
        const drawn = leanPoseFor(ghost, full, w, h);
        expect(drawn.growth).toBeCloseTo(limit?.growth ?? NaN, 12);
        expect(drawn.shiftFraction).toBeCloseTo(ghost === 'odiyan' ? 0 : (limit?.shift ?? NaN), 12);
        expect(drawn.shiftFraction).toBeLessThanOrEqual(LEAN_SHIFT_EASE_BACK_CAP + 1e-12);
        expect(drawn.growth).toBeLessThanOrEqual(LEAN_GROWTH_MAX);
      }
    }
  });

  it('a size that is not tabled uses the smallest limit of the ghost', () => {
    expect(leanLimit('yakshi', 1111, 777).growth).toBe(0.085);
    expect(leanLimit('odiyan', 1111, 777)).toEqual({ growth: 0.09, shift: 0 });
    expect(leanLimit('chathan', 1111, 777)).toEqual({ growth: 0.25, shift: 0.04 });
  });

  it('leanGhostBox: rest returns the resting box, growth keeps the feet and shift goes toward the centre', () => {
    for (const g of GHOSTS) {
      const rest = GHOST_BOXES[g];
      const same = leanGhostBox(g, { growth: 0, shiftFraction: 0 });
      expect(same).toEqual(rest);
      const grown = leanGhostBox(g, { growth: 0.25, shiftFraction: 0 });
      expect(grown.y1).toBe(rest.y1);
      expect((grown.x0 + grown.x1) / 2).toBeCloseTo((rest.x0 + rest.x1) / 2, 9);
      expect(grown.x1 - grown.x0).toBeCloseTo(1.25 * (rest.x1 - rest.x0), 9);
      expect(grown.y1 - grown.y0).toBeCloseTo(1.25 * (rest.y1 - rest.y0), 9);
    }
    const left = leanGhostBox('yakshi', { growth: 0, shiftFraction: 0.1 });
    expect(left.x0 - GHOST_BOXES.yakshi.x0).toBeCloseTo(0.1 * LOGICAL_WIDTH, 9);
    const right = leanGhostBox('chathan', { growth: 0, shiftFraction: 0.1 });
    expect(GHOST_BOXES.chathan.x0 - right.x0).toBeCloseTo(0.1 * LOGICAL_WIDTH, 9);
  });

  it('leanGhostBox never moves a box past the scene centre and ignores a bad number', () => {
    const box = leanGhostBox('yakshi', { growth: 0, shiftFraction: 5 });
    expect((box.x0 + box.x1) / 2).toBeCloseTo(LOGICAL_WIDTH / 2, 9);
    expect(leanGhostBox('odiyan', { growth: NaN, shiftFraction: NaN })).toEqual(GHOST_BOXES.odiyan);
  });
});
