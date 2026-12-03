import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_STREAK } from '../session/streak';
import type { StreakRecordV1 } from '../session/types';
import { useShortOpening } from './storyOpening';

const RUNS = { numRuns: 150 };

const validRecord = (currentStreak: number): StreakRecordV1 => ({
  version: 1,
  lastCompletedDate: '2026-03-04',
  currentStreak,
});

describe('useShortOpening', () => {
  it('is false for a missing record', () => {
    expect(useShortOpening(undefined)).toBe(false);
  });

  it('is true for a valid record with a streak of 1', () => {
    expect(useShortOpening(validRecord(1))).toBe(true);
  });

  it('is false for invalid records', () => {
    const bad: unknown[] = [
      { version: 2, lastCompletedDate: '2026-03-04', currentStreak: 3 },
      { version: 1, lastCompletedDate: '2026-02-30', currentStreak: 3 },
      { version: 1, lastCompletedDate: '2026-03-04', currentStreak: 0 },
      { version: 1, lastCompletedDate: '2026-03-04', currentStreak: 1.5 },
      { version: 1, lastCompletedDate: '2026-03-04', currentStreak: MAX_STREAK + 1 },
      { version: 1, currentStreak: 3 },
      null,
    ];
    for (const record of bad) {
      expect(useShortOpening(record as StreakRecordV1 | undefined)).toBe(false);
    }
  });
});

describe('Property 4: the Short_Opening is chosen exactly when the streak qualifies', () => {
  it('Feature: haunted-story, Property 4', () => {
    const anyRecord = fc.oneof(
      fc.constant(undefined),
      fc.integer({ min: -5, max: MAX_STREAK + 5 }).map(validRecord),
      fc
        .record({
          version: fc.constantFrom(0, 1, 2),
          lastCompletedDate: fc.constantFrom('2026-03-04', '2026-13-01', 'bad', ''),
          currentStreak: fc.oneof(
            fc.integer({ min: -3, max: 20 }),
            fc.double({ min: -3, max: 20, noNaN: true }),
            fc.constant('4' as unknown as number),
          ),
        })
        .map((r) => r as unknown as StreakRecordV1),
    );
    fc.assert(
      fc.property(anyRecord, (record) => {
        const valid =
          record !== undefined &&
          record.version === 1 &&
          record.lastCompletedDate === '2026-03-04' &&
          typeof record.currentStreak === 'number' &&
          Number.isInteger(record.currentStreak) &&
          record.currentStreak >= 1 &&
          record.currentStreak <= MAX_STREAK;
        expect(useShortOpening(record)).toBe(valid);
      }),
      RUNS,
    );
  });
});
