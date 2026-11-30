import { STREAK_STORAGE_KEY } from '../session/streak';
import type { StreakStore } from '../session/streak';

/** The part of `Storage` the adapter uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The browser's `localStorage`, or undefined when reaching it throws (blocked storage). */
function browserStorage(): StorageLike | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The streak store over `localStorage` only (key `pulari.streak.v1`).
 * A read that throws, or storage that is unavailable, reads as missing (null).
 * A write that throws is swallowed; the controller keeps the streak in memory.
 */
export function createStreakStore(getStorage: () => StorageLike | undefined = browserStorage): StreakStore {
  return {
    read(): string | null {
      try {
        const storage = getStorage();
        if (storage === undefined) return null;
        const value = storage.getItem(STREAK_STORAGE_KEY);
        return typeof value === 'string' ? value : null;
      } catch {
        return null;
      }
    },
    write(value: string): void {
      try {
        getStorage()?.setItem(STREAK_STORAGE_KEY, value);
      } catch {
        // Storage full or blocked: the streak is shown from memory only.
      }
    },
  };
}
