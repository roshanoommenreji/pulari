import { describe, expect, it } from 'vitest';
import { sunProgress } from './progress';
import { BREATH_WEIGHT, ROUTINE, TOTAL_WEIGHT } from './routine';

const at = (w: number) => sunProgress({ completedOrSkippedWeight: w });
const weightOf = (phase: 'kalari' | 'yoga') =>
  ROUTINE.filter((r) => r.phase === phase).reduce((s, r) => s + r.weight, 0);

describe('sunProgress', () => {
  it('is 0 at the start', () => {
    expect(at(0)).toBe(0);
  });

  it('is the credited weight over 26 at each phase boundary', () => {
    const kalari = weightOf('kalari');
    const yoga = weightOf('yoga');
    expect(TOTAL_WEIGHT).toBe(26);
    expect(at(kalari)).toBeCloseTo(kalari / 26, 12);
    expect(at(kalari + yoga)).toBeCloseTo((kalari + yoga) / 26, 12);
    expect(at(kalari + yoga + BREATH_WEIGHT)).toBe(1);
  });

  it('clamps below 0 and above 1', () => {
    expect(at(-3)).toBe(0);
    expect(at(TOTAL_WEIGHT + 5)).toBe(1);
    expect(at(Number.NaN)).toBe(0);
  });

  it('credits half for the first side of a sided hold, then the rest', () => {
    const vriksha = ROUTINE.find((r) => r.moveId === 'vrikshasana')!;
    const before = 10;
    const half = vriksha.weight / 2;
    const afterFirst = at(before + half);
    const afterSecond = at(before + half + (vriksha.weight - half));
    expect(afterFirst).toBeCloseTo((before + 2) / 26, 12);
    expect(afterSecond).toBeCloseTo((before + 4) / 26, 12);
    expect(afterFirst).toBeGreaterThan(at(before));
    expect(afterSecond).toBeGreaterThan(afterFirst);
  });

  it('credits the remainder when a sided hold is skipped after the first side', () => {
    const w = ROUTINE.find((r) => r.moveId === 'virabhadrasana-ii')!.weight;
    expect(at(w / 2 + w / 2)).toBeCloseTo(w / 26, 12);
  });
});
