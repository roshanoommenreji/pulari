/**
 * No-jump check shared by the four standing leg moves (5.5, 19.4).
 * A jump is a hip rise above `safety.noJumpTolerance` Shoulder_Width_Units.
 */
import type { ThresholdConfig } from '../config';
import type { Measurements } from '../measure';

/** True when the hips are higher than the neutral height by more than the tolerance. `undefined` when unknown. */
export function isJumping(m: Measurements, config: ThresholdConfig): boolean | undefined {
  return m.hipRise === undefined ? undefined : m.hipRise > config.safety.noJumpTolerance;
}
