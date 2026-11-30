import type { DateClock } from '../session/streak';

/** Injected millisecond clock. The controller and the input source use the same one. */
export interface MsClock {
  nowMs(): number;
}

/** The real millisecond clock, backed by `performance.now()`. */
export function createMsClock(): MsClock {
  return { nowMs: () => performance.now() };
}

/** The real calendar clock for the streak logic. */
export function createDateClock(): DateClock {
  return { now: () => new Date() };
}
