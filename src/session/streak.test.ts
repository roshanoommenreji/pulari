import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  STREAK_STORAGE_KEY,
  localDateString,
  parseStreakRecord,
  readStreakRecord,
  recordSessionFinished,
  type DateClock,
  type StreakStore,
} from './streak';
import type { StreakRecordV1 } from './types';

function clockAt(y: number, m: number, d: number, h = 12, min = 0): DateClock {
  return { now: () => new Date(y, m - 1, d, h, min, 0, 0) };
}

function memoryStore(initial: string | null = null): StreakStore & { value: string | null; writes: number } {
  const store = {
    value: initial,
    writes: 0,
    read: () => store.value,
    write: (v: string) => {
      store.value = v;
      store.writes += 1;
    },
  };
  return store;
}

const rec = (date: string, streak: number): StreakRecordV1 => ({
  version: 1,
  lastCompletedDate: date,
  currentStreak: streak,
});

describe('storage key', () => {
  it('is pulari.streak.v1', () => {
    expect(STREAK_STORAGE_KEY).toBe('pulari.streak.v1');
  });

  it('does not reference localStorage in src/session', () => {
    const source = readFileSync(new URL('./streak.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/localStorage/);
    expect(source).not.toMatch(/Date\.now/);
  });
});

describe('localDateString', () => {
  it('zero-pads the local date', () => {
    expect(localDateString(new Date(2025, 0, 5, 9))).toBe('2025-01-05');
  });

  it('uses local getters, not UTC', () => {
    const fake = {
      getFullYear: () => 2025,
      getMonth: () => 5,
      getDate: () => 14,
      getUTCFullYear: () => 2030,
      getUTCMonth: () => 0,
      getUTCDate: () => 1,
    } as unknown as Date;
    expect(localDateString(fake)).toBe('2025-06-14');
  });
});

describe('recordSessionFinished', () => {
  it('starts at 1 with no previous record and writes it', () => {
    const store = memoryStore();
    const result = recordSessionFinished(store, clockAt(2025, 6, 14), undefined);
    expect(result).toEqual(rec('2025-06-14', 1));
    expect(JSON.parse(store.value as string)).toEqual(result);
  });

  it('leaves the streak unchanged for two sessions in one day', () => {
    const store = memoryStore();
    const first = recordSessionFinished(store, clockAt(2025, 6, 14, 7), undefined);
    const second = recordSessionFinished(store, clockAt(2025, 6, 14, 21), first);
    expect(second).toEqual(first);
    expect(store.writes).toBe(1);
  });

  it('adds 1 on the next day', () => {
    const store = memoryStore();
    const result = recordSessionFinished(store, clockAt(2025, 6, 15), rec('2025-06-14', 4));
    expect(result).toEqual(rec('2025-06-15', 5));
  });

  it('treats 11:59 PM and 12:01 AM as different days', () => {
    const store = memoryStore();
    const first = recordSessionFinished(store, clockAt(2025, 6, 14, 23, 59), undefined);
    const second = recordSessionFinished(store, clockAt(2025, 6, 15, 0, 1), first);
    expect(second.currentStreak).toBe(2);
  });

  it('restarts at 1 after a missed day', () => {
    const store = memoryStore();
    expect(recordSessionFinished(store, clockAt(2025, 6, 16), rec('2025-06-14', 9))).toEqual(
      rec('2025-06-16', 1),
    );
    expect(recordSessionFinished(store, clockAt(2025, 8, 1), rec('2025-06-14', 9))).toEqual(
      rec('2025-08-01', 1),
    );
  });

  it('restarts at 1 for a future-dated previous record', () => {
    const result = recordSessionFinished(memoryStore(), clockAt(2025, 6, 14), rec('2026-01-01', 5));
    expect(result).toEqual(rec('2025-06-14', 1));
  });

  it('restarts at 1 for an invalid previous record', () => {
    const bad = { version: 1, lastCompletedDate: '2025-02-30', currentStreak: 3 } as StreakRecordV1;
    expect(recordSessionFinished(memoryStore(), clockAt(2025, 6, 14), bad)).toEqual(
      rec('2025-06-14', 1),
    );
  });

  it('handles month, year and leap-day boundaries', () => {
    const run = (y: number, m: number, d: number, prev: string) =>
      recordSessionFinished(memoryStore(), clockAt(y, m, d), rec(prev, 2)).currentStreak;
    expect(run(2025, 3, 1, '2025-02-28')).toBe(3);
    expect(run(2024, 3, 1, '2024-02-29')).toBe(3);
    expect(run(2024, 3, 1, '2024-02-28')).toBe(1);
    expect(run(2026, 1, 1, '2025-12-31')).toBe(3);
  });

  it('finds yesterday for every day of a year, including daylight-saving changes', () => {
    for (let offset = 1; offset <= 366; offset += 1) {
      const today = new Date(2024, 0, 1 + offset, 0, 30);
      const yesterday = new Date(2024, 0, offset, 23, 30);
      const result = recordSessionFinished(
        memoryStore(),
        { now: () => today },
        rec(localDateString(yesterday), 7),
      );
      expect(result.currentStreak).toBe(8);
    }
  });

  it('still returns this run\'s streak when the write throws', () => {
    const store: StreakStore = {
      read: () => null,
      write: () => {
        throw new Error('quota');
      },
    };
    expect(recordSessionFinished(store, clockAt(2025, 6, 14), undefined)).toEqual(
      rec('2025-06-14', 1),
    );
  });
});

describe('parseStreakRecord', () => {
  const ok = JSON.stringify(rec('2025-06-14', 3));

  it('accepts a valid record', () => {
    expect(parseStreakRecord(ok)).toEqual(rec('2025-06-14', 3));
  });

  it('accepts the bounds 1 and 100000', () => {
    expect(parseStreakRecord(JSON.stringify(rec('2025-06-14', 1)))).toBeDefined();
    expect(parseStreakRecord(JSON.stringify(rec('2025-06-14', 100000)))).toBeDefined();
  });

  it.each([
    ['null', null],
    ['empty string', ''],
    ['invalid JSON', '{not json'],
    ['JSON null', 'null'],
    ['array', '[1]'],
    ['number', '5'],
    ['string', '"x"'],
    ['wrong version', '{"version":2,"lastCompletedDate":"2025-06-14","currentStreak":3}'],
    ['missing version', '{"lastCompletedDate":"2025-06-14","currentStreak":3}'],
    ['bad date format', '{"version":1,"lastCompletedDate":"2025-6-14","currentStreak":3}'],
    ['impossible date', '{"version":1,"lastCompletedDate":"2025-02-30","currentStreak":3}'],
    ['date not a string', '{"version":1,"lastCompletedDate":20250614,"currentStreak":3}'],
    ['zero streak', '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":0}'],
    ['negative streak', '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":-2}'],
    ['fractional streak', '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":1.5}'],
    ['huge streak', '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":100001}'],
    ['string streak', '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":"3"}'],
    ['missing streak', '{"version":1,"lastCompletedDate":"2025-06-14"}'],
  ])('rejects %s', (_name, raw) => {
    expect(parseStreakRecord(raw)).toBeUndefined();
  });

  it('rejects a future date only when today is given', () => {
    const future = JSON.stringify(rec('2026-01-01', 3));
    expect(parseStreakRecord(future)).toBeDefined();
    expect(parseStreakRecord(future, '2025-06-14')).toBeUndefined();
    expect(parseStreakRecord(ok, '2025-06-14')).toBeDefined();
  });

  it('drops extra hostile fields', () => {
    const raw = '{"version":1,"lastCompletedDate":"2025-06-14","currentStreak":3,"__proto__":{"x":1},"evil":"<b>"}';
    expect(parseStreakRecord(raw)).toEqual(rec('2025-06-14', 3));
  });
});

describe('readStreakRecord', () => {
  it('reads a stored record', () => {
    const store = memoryStore(JSON.stringify(rec('2025-06-14', 3)));
    expect(readStreakRecord(store, clockAt(2025, 6, 15))).toEqual(rec('2025-06-14', 3));
  });

  it('treats a throwing store as missing', () => {
    const store: StreakStore = {
      read: () => {
        throw new Error('denied');
      },
      write: () => undefined,
    };
    expect(readStreakRecord(store, clockAt(2025, 6, 15))).toBeUndefined();
  });

  it('treats an empty store, corrupt text and a future date as missing', () => {
    expect(readStreakRecord(memoryStore(), clockAt(2025, 6, 15))).toBeUndefined();
    expect(readStreakRecord(memoryStore('garbage'), clockAt(2025, 6, 15))).toBeUndefined();
    expect(
      readStreakRecord(memoryStore(JSON.stringify(rec('2030-01-01', 2))), clockAt(2025, 6, 15)),
    ).toBeUndefined();
  });
});
