// Feature: game-session, Property 4: Streak rules hold across midnight and missed days
// **Validates: Requirements 18.6, 18.7, 18.8, 18.11**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  parseStreakRecord,
  readStreakRecord,
  recordSessionFinished,
  type DateClock,
  type StreakStore,
} from '../../src/session/streak';

/** In-memory store. No real localStorage. */
class MemoryStore implements StreakStore {
  value: string | null = null;
  read(): string | null {
    return this.value;
  }
  write(value: string): void {
    this.value = value;
  }
}

/** Injected clock. No Date.now. */
class FakeClock implements DateClock {
  current = new Date(2000, 0, 1);
  now(): Date {
    return new Date(this.current.getTime());
  }
}

/** Start days: ordinary dates plus dates next to common DST changes and a leap day. */
const START_DATES: ReadonlyArray<readonly [number, number, number]> = [
  [2026, 0, 1],
  [2026, 1, 27], // before the end of February
  [2028, 1, 28], // leap year, next day is 29 February
  [2026, 2, 7], // US spring forward is 8 March 2026
  [2026, 2, 28], // EU spring forward is 29 March 2026
  [2026, 9, 24], // EU fall back is 25 October 2026
  [2026, 9, 31], // US fall back is 1 November 2026
  [2026, 11, 31], // year boundary
];

/** Times of day in ms, including the minutes either side of local midnight. */
const timeOfDay = fc.oneof(
  fc.constantFrom(
    0, // 00:00:00.000
    1, // 00:00:00.001
    60_000, // 00:01
    12 * 3_600_000, // noon
    23 * 3_600_000 + 59 * 60_000 + 59_000, // 23:59:59.000
    23 * 3_600_000 + 59 * 60_000 + 59_999, // 23:59:59.999
  ),
  fc.integer({ min: 0, max: 24 * 3_600_000 - 1 }),
);

/** Gaps in whole local days: same day, next day, a short gap, and a long gap. */
const gap = fc.oneof(
  fc.constantFrom(0, 1, 2),
  fc.integer({ min: 0, max: 5 }),
  fc.integer({ min: 2, max: 800 }),
);

const scenario = fc.record({
  start: fc.constantFrom(...START_DATES),
  steps: fc.array(fc.record({ gap, time: timeOfDay }), { minLength: 1, maxLength: 40 }),
});

/** Local calendar day number from the Date's local fields (independent of localDateString). */
function dayNumber(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** Local date at the given calendar day offset and time of day, by calendar arithmetic. */
function localDateAt(start: readonly [number, number, number], dayOffset: number, ms: number): Date {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const msPart = ms % 1000;
  return new Date(start[0], start[1], start[2] + dayOffset, h, m, s, msPart);
}

describe('Property 4: Streak rules hold across midnight and missed days', () => {
  it('follows the model and always stores a record that re-parses', () => {
    fc.assert(
      fc.property(scenario, ({ start, steps }) => {
        const store = new MemoryStore();
        const clock = new FakeClock();
        let offset = 0;
        let lastDay: number | undefined;
        let expected = 0;

        for (const step of steps) {
          offset += step.gap;
          clock.current = localDateAt(start, offset, step.time);
          const day = dayNumber(clock.current);

          // The controller reads the stored record, then records the finish.
          const previous = readStreakRecord(store, clock);
          const result = recordSessionFinished(store, clock, previous);

          if (lastDay === undefined) expected = 1;
          else if (day === lastDay + 1) expected += 1;
          else if (day !== lastDay) expected = 1;
          lastDay = day;

          expect(result.currentStreak).toBe(expected);
          expect(result.version).toBe(1);

          // The stored text always re-parses, and matches what was returned.
          expect(store.value).not.toBeNull();
          const today = `${String(clock.current.getFullYear()).padStart(4, '0')}-${String(clock.current.getMonth() + 1).padStart(2, '0')}-${String(clock.current.getDate()).padStart(2, '0')}`;
          const reparsed = parseStreakRecord(store.value, today);
          expect(reparsed).toEqual(result);
          expect(reparsed?.lastCompletedDate).toBe(today);
        }
      }),
    );
  });

  it('a same-day repeat leaves the stored text unchanged', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...START_DATES),
        timeOfDay,
        timeOfDay,
        (start, t1, t2) => {
          const store = new MemoryStore();
          const clock = new FakeClock();
          clock.current = localDateAt(start, 0, t1);
          const first = recordSessionFinished(store, clock, readStreakRecord(store, clock));
          const stored = store.value;
          clock.current = localDateAt(start, 0, t2);
          const second = recordSessionFinished(store, clock, readStreakRecord(store, clock));
          expect(second).toEqual(first);
          expect(store.value).toBe(stored);
        },
      ),
    );
  });
});
