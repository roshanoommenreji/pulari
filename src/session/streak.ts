import type { StreakRecordV1 } from './types';

/** Storage key for the streak. The browser adapter in `src/game` owns the real storage. */
export const STREAK_STORAGE_KEY = 'pulari.streak.v1';

/** Largest streak accepted from storage. */
export const MAX_STREAK = 100000;

/** Injected clock, so tests control the date. */
export interface DateClock {
  now(): Date;
}

/** Injected storage. `read` returns null when nothing is stored. */
export interface StreakStore {
  read(): string | null;
  write(value: string): void;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/** "yyyy-mm-dd" from the local calendar (never UTC). */
export function localDateString(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/** Parses "yyyy-mm-dd" as a real calendar date, or returns undefined. */
function parseDateParts(s: string): { y: number; m: number; d: number } | undefined {
  const match = DATE_PATTERN.exec(s);
  if (match === null) return undefined;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(2000, 0, 1);
  check.setFullYear(y, m - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) {
    return undefined;
  }
  return { y, m, d };
}

/** The local calendar date before `today`, by calendar arithmetic (no 86,400,000 ms). */
function yesterdayOf(today: string): string | undefined {
  const parts = parseDateParts(today);
  if (parts === undefined) return undefined;
  const date = new Date(2000, 0, 1);
  date.setFullYear(parts.y, parts.m - 1, parts.d - 1);
  date.setHours(12, 0, 0, 0);
  return localDateString(date);
}

/**
 * Validates stored text. Anything that is not a version 1 record with a real
 * date and an integer streak from 1 to 100000 gives undefined. When `today`
 * is given, a record dated after it is also undefined.
 */
export function parseStreakRecord(
  raw: string | null,
  today?: string,
): StreakRecordV1 | undefined {
  if (raw === null || typeof raw !== 'string') return undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (record['version'] !== 1) return undefined;
  const date = record['lastCompletedDate'];
  if (typeof date !== 'string' || parseDateParts(date) === undefined) return undefined;
  const streak = record['currentStreak'];
  if (
    typeof streak !== 'number' ||
    !Number.isInteger(streak) ||
    streak < 1 ||
    streak > MAX_STREAK
  ) {
    return undefined;
  }
  if (today !== undefined && date > today) return undefined;
  return { version: 1, lastCompletedDate: date, currentStreak: streak };
}

/** Reads and validates the stored record. A missing, corrupt or throwing store gives undefined. */
export function readStreakRecord(store: StreakStore, clock: DateClock): StreakRecordV1 | undefined {
  let raw: string | null;
  try {
    raw = store.read();
  } catch {
    return undefined;
  }
  return parseStreakRecord(raw, localDateString(clock.now()));
}

/**
 * Records one finished session and returns the record to show.
 * Same day: unchanged. Yesterday: plus 1. Anything else: 1.
 * A failing write is swallowed; the returned record is still this run's streak.
 * The caller calls this once per session.
 */
export function recordSessionFinished(
  store: StreakStore,
  clock: DateClock,
  previous: StreakRecordV1 | undefined,
): StreakRecordV1 {
  const today = localDateString(clock.now());
  const valid =
    previous === undefined ? undefined : parseStreakRecord(JSON.stringify(previous), today);

  let next: StreakRecordV1;
  if (valid === undefined) {
    next = { version: 1, lastCompletedDate: today, currentStreak: 1 };
  } else if (valid.lastCompletedDate === today) {
    return valid;
  } else if (valid.lastCompletedDate === yesterdayOf(today)) {
    next = {
      version: 1,
      lastCompletedDate: today,
      currentStreak: Math.min(valid.currentStreak + 1, MAX_STREAK),
    };
  } else {
    next = { version: 1, lastCompletedDate: today, currentStreak: 1 };
  }

  try {
    store.write(JSON.stringify(next));
  } catch {
    // Storage unavailable: the streak is shown from memory only.
  }
  return next;
}
