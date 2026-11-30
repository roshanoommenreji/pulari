import type { PoseFrame } from '../detector';
import type { PoseAdapterError } from '../pose/poseAdapter';

export type Unsubscribe = () => void;

/**
 * Why a pose source stopped working. The first two come from the camera adapter. `camera-lost`
 * means the video track ended after a successful start (device unplugged, permission revoked).
 */
export type PoseSourceError = PoseAdapterError | { kind: 'camera-lost' };

/** Where the SessionController gets pose frames from: the camera, or a dev-only fixture replay. */
export interface PoseSource {
  /** Resolves when start-up has finished. A failure is reported through `onError`, not by rejecting. */
  start(): Promise<void>;
  /** Releases the source. Safe to call more than once. Later frames and errors are ignored. */
  stop(): void;
  onFrame(cb: (f: PoseFrame) => void): Unsubscribe;
  onError(cb: (e: PoseSourceError) => void): Unsubscribe;
}
