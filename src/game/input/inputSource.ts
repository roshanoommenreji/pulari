import type { SessionInput } from '../../session/types';

/**
 * A source of session-level inputs. The keyboard source and the detector
 * bridge both produce `SessionInput`, so the controller treats them the same.
 */
export interface InputSource {
  /** Inputs produced since the last call, oldest first. Also advances time-based inputs. */
  drain(): SessionInput[];
  /** Counts every held key as released. Called by the controller on Stop. */
  releaseKeys?(): void;
  /** Stops listening and drops anything not yet drained. */
  dispose(): void;
}
