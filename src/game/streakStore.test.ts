import { describe, expect, it } from 'vitest';
import { recordSessionFinished, readStreakRecord } from '../session/streak';
import { createDateClock, createMsClock } from './clock';
import { createStreakStore } from './streakStore';
import type { StorageLike } from './streakStore';

function memoryStorage(): StorageLike & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      items.set(k, v);
    },
  };
}

describe('createStreakStore', () => {
  it('reads and writes the pulari.streak.v1 key only', () => {
    const storage = memoryStorage();
    const store = createStreakStore(() => storage);
    expect(store.read()).toBeNull();
    store.write('{"a":1}');
    expect([...storage.items.keys()]).toEqual(['pulari.streak.v1']);
    expect(store.read()).toBe('{"a":1}');
  });

  it('returns null when getItem throws', () => {
    const store = createStreakStore(() => ({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    }));
    expect(store.read()).toBeNull();
  });

  it('returns null when storage is unavailable', () => {
    const store = createStreakStore(() => undefined);
    expect(store.read()).toBeNull();
    expect(() => store.write('x')).not.toThrow();
  });

  it('returns null when reaching storage throws', () => {
    const store = createStreakStore(() => {
      throw new Error('SecurityError');
    });
    expect(store.read()).toBeNull();
    expect(() => store.write('x')).not.toThrow();
  });

  it('swallows a write failure', () => {
    const store = createStreakStore(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    }));
    expect(() => store.write('x')).not.toThrow();
  });

  it('works with the streak logic: a throwing read counts as missing and the streak is 1', () => {
    const store = createStreakStore(() => ({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    }));
    const clock = { now: () => new Date(2026, 5, 10, 8, 0, 0) };
    const previous = readStreakRecord(store, clock);
    expect(previous).toBeUndefined();
    expect(recordSessionFinished(store, clock, previous).currentStreak).toBe(1);
  });
});

describe('clocks', () => {
  it('the millisecond clock never goes backwards and the date clock returns a Date', () => {
    const ms = createMsClock();
    const a = ms.nowMs();
    expect(ms.nowMs()).toBeGreaterThanOrEqual(a);
    expect(createDateClock().now()).toBeInstanceOf(Date);
  });
});
