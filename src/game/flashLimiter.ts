/**
 * System-wide flash limiter (haunted-ui-and-audio, Requirement 16.4).
 * One budget shared by every effect: at most 3 flash starts in any rolling
 * second. A refused request means "show this as a gentle, non-flash change".
 * It governs brightness changes only and never hides a hint or any text.
 * Pure: it reads no clock, the caller passes the time.
 */
import { MAX_FLASHES_PER_SECOND } from './flashBudget';

const WINDOW_MS = 1000;

export interface FlashLimiter {
  /** True when a flash may start at `nowMs`; the start is then counted. */
  request(nowMs: number): boolean;
}

export function createFlashLimiter(maxPerSecond: number = MAX_FLASHES_PER_SECOND): FlashLimiter {
  let starts: number[] = [];
  return {
    request(nowMs: number): boolean {
      // A start at time t counts until t + 1000 ms, exclusive.
      starts = starts.filter((t) => nowMs - t < WINDOW_MS && t <= nowMs);
      if (starts.length >= maxPerSecond) return false;
      starts.push(nowMs);
      return true;
    },
  };
}
