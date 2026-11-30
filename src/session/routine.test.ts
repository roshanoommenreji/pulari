import { describe, expect, it } from 'vitest';
import {
  AUTO_SKIP_MS,
  BREATH_MS,
  CALIBRATION_RETRY_MS,
  GET_READY_MS,
  INPUT_GUARD_MS,
  INTRO_AUTO_MS,
  KEYBOARD_HOLD_GRACE_MS,
  KEYBOARD_SUPPORTED_GRACE_MS,
  NO_PROGRESS_MS,
} from './constants';
import { BREATH_WEIGHT, ROUTINE, TOTAL_WEIGHT, routineItemFor, targetsFor } from './routine';

describe('routine table', () => {
  it('has the nine Moves in the fixed order', () => {
    expect(ROUTINE.map((r) => r.moveId)).toEqual([
      'gaja-vadivu',
      'ashva-vadivu',
      'kalari-leg-swing',
      'side-dodge',
      'pranamasana',
      'hasta-uttanasana',
      'standing-forward-bend',
      'virabhadrasana-ii',
      'vrikshasana',
    ]);
    expect(ROUTINE.slice(0, 4).every((r) => r.phase === 'kalari')).toBe(true);
    expect(ROUTINE.slice(4).every((r) => r.phase === 'yoga')).toBe(true);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(ROUTINE)).toBe(true);
    expect(Object.isFrozen(ROUTINE[0])).toBe(true);
  });

  it('sets the normal targets', () => {
    expect(targetsFor('gaja-vadivu', false)).toEqual({ kind: 'reps', totalReps: 5, perSideReps: undefined });
    for (const id of ['ashva-vadivu', 'kalari-leg-swing', 'side-dodge'] as const) {
      expect(targetsFor(id, false)).toEqual({ kind: 'reps', totalReps: 4, perSideReps: 2 });
    }
    for (const id of ['pranamasana', 'hasta-uttanasana', 'standing-forward-bend'] as const) {
      expect(targetsFor(id, false)).toEqual({ kind: 'hold', targetMs: 10000, holds: 1 });
    }
    for (const id of ['virabhadrasana-ii', 'vrikshasana'] as const) {
      expect(targetsFor(id, false)).toEqual({ kind: 'hold', targetMs: 10000, holds: 2 });
    }
  });

  it('sets the gentler targets', () => {
    expect(targetsFor('gaja-vadivu', true)).toEqual({ kind: 'reps', totalReps: 3, perSideReps: undefined });
    for (const id of ['ashva-vadivu', 'kalari-leg-swing', 'side-dodge'] as const) {
      expect(targetsFor(id, true)).toEqual({ kind: 'reps', totalReps: 2, perSideReps: 1 });
    }
    for (const id of ['pranamasana', 'hasta-uttanasana', 'standing-forward-bend'] as const) {
      expect(targetsFor(id, true)).toEqual({ kind: 'hold', targetMs: 5000, holds: 1 });
    }
    for (const id of ['virabhadrasana-ii', 'vrikshasana'] as const) {
      expect(targetsFor(id, true)).toEqual({ kind: 'hold', targetMs: 5000, holds: 2 });
    }
  });

  it('never has a gentler target above the normal target', () => {
    for (const r of ROUTINE) {
      if (r.normal.kind === 'reps' && r.gentler.kind === 'reps') {
        expect(r.gentler.totalReps).toBeLessThanOrEqual(r.normal.totalReps);
        expect(r.gentler.perSideReps ?? 0).toBeLessThanOrEqual(r.normal.perSideReps ?? 0);
      } else if (r.normal.kind === 'hold' && r.gentler.kind === 'hold') {
        expect(r.gentler.targetMs).toBeLessThanOrEqual(r.normal.targetMs);
        expect(r.gentler.holds).toBe(r.normal.holds);
      } else {
        throw new Error(`kind mismatch for ${r.moveId}`);
      }
    }
  });

  it('keeps every hold targetMs whole and at least 1000', () => {
    for (const r of ROUTINE) {
      for (const t of [r.normal, r.gentler]) {
        if (t.kind === 'hold') {
          expect(Number.isInteger(t.targetMs)).toBe(true);
          expect(t.targetMs).toBeGreaterThanOrEqual(1000);
        }
      }
    }
  });

  it('orders sides left then right for sided moves only', () => {
    const sided = ROUTINE.filter((r) => r.sides.length > 0).map((r) => r.moveId);
    expect(sided).toEqual(['ashva-vadivu', 'kalari-leg-swing', 'side-dodge', 'virabhadrasana-ii', 'vrikshasana']);
    for (const r of ROUTINE) {
      if (r.sides.length > 0) expect(r.sides).toEqual(['left', 'right']);
      expect(r.sideMeaning === undefined).toBe(r.sides.length === 0);
    }
  });

  it('defines the side meanings to match the detector', () => {
    expect(routineItemFor('virabhadrasana-ii').sideMeaning).toContain('front knee');
    expect(routineItemFor('vrikshasana').sideMeaning).toContain('standing leg');
    expect(routineItemFor('ashva-vadivu').sideMeaning).toContain('front knee');
    expect(routineItemFor('kalari-leg-swing').sideMeaning).toContain('swinging leg');
    expect(routineItemFor('side-dodge').sideMeaning).toContain('direction');
  });

  it('flags only the two balance holds', () => {
    expect(ROUTINE.filter((r) => r.balance).map((r) => r.moveId)).toEqual(['virabhadrasana-ii', 'vrikshasana']);
  });

  it('has Weights that sum to 26 with the Breath item', () => {
    expect(ROUTINE.map((r) => r.weight)).toEqual([2, 2, 2, 2, 2, 2, 2, 4, 4]);
    expect(BREATH_WEIGHT).toBe(4);
    expect(TOTAL_WEIGHT).toBe(26);
    expect(ROUTINE.reduce((s, r) => s + r.weight, 0) + BREATH_WEIGHT).toBe(TOTAL_WEIGHT);
  });

  it('does not change Weights with the gentler option', () => {
    // Weight is a property of the item; targetsFor never touches it.
    const before = ROUTINE.map((r) => r.weight);
    for (const r of ROUTINE) targetsFor(r.moveId, true);
    expect(ROUTINE.map((r) => r.weight)).toEqual(before);
  });

  it('throws for a move that is not in the routine', () => {
    // @ts-expect-error not a MoveId
    expect(() => targetsFor('nope', false)).toThrow();
  });
});

describe('session constants', () => {
  it('has the hands-free timers', () => {
    expect(INTRO_AUTO_MS).toBe(8000);
    expect(GET_READY_MS).toBe(2500);
    expect(CALIBRATION_RETRY_MS).toBe(3000);
    expect(NO_PROGRESS_MS).toBe(45000);
    expect(AUTO_SKIP_MS).toBe(10000);
    expect(BREATH_MS).toBe(60000);
    expect(INPUT_GUARD_MS).toBe(400);
  });

  it('has the keyboard hold grace values (compared with the detector in Property 6, task 5.2)', () => {
    expect(KEYBOARD_HOLD_GRACE_MS).toBe(800);
    expect(KEYBOARD_SUPPORTED_GRACE_MS).toBe(1500);
  });
});
