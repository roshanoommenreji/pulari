import { TOTAL_WEIGHT } from './routine';
import type { SessionState } from './types';

/** The only part of the session state that the sun height depends on. */
export type SessionProgressState = Pick<SessionState, 'completedOrSkippedWeight'>;

/** Sun height: credited Weight divided by the total Weight, limited to 0..1. */
export function sunProgress(state: SessionProgressState): number {
  const raw = state.completedOrSkippedWeight / TOTAL_WEIGHT;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw >= 1 ? 1 : raw;
}
