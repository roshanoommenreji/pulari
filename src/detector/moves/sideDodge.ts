/**
 * Side dodge, standing (Requirement 8).
 *
 * The torso centre shifts sideways against the neutral centre, measured by
 * `torsoShift` in Shoulder_Width_Units. A positive shift is toward the
 * player's left shoulder. There is one channel per direction, so the event
 * carries the Anatomical_Side of the dodge (8.4, 27.2) and each direction
 * keeps its own count. A direction enters when its shift, clamped at
 * `dodge.limitSwu`, rises above `dodge.shiftSwu` (8.1). Leaning further than
 * the limit counts the same as reaching the threshold (8.2). It exits when
 * the absolute shift falls below `dodge.centreSwu` (8.3). A jump blocks entry
 * and voids the current cycle (8.5).
 */
import type { ThresholdConfig } from '../config';
import type { Measurements } from '../measure';
import type { RepChannelDef, RepMoveDef, RepSample } from '../repCounter';
import type { Side } from '../types';
import { isJumping } from './noJump';

/** Sign of `torsoShift` for each direction: positive is toward the left shoulder. */
const TOWARD_LEFT = 1;
const TOWARD_RIGHT = -TOWARD_LEFT;
const DIRECTIONS: ReadonlyArray<{ readonly side: Side; readonly sign: number }> = [
  { side: 'left', sign: TOWARD_LEFT },
  { side: 'right', sign: TOWARD_RIGHT },
];

const CHANNELS: readonly RepChannelDef[] = DIRECTIONS.map(({ side }) => ({
  id: `side-dodge-${side}`,
  side,
  enter: { threshold: 'dodge.shiftSwu', dir: 'above' },
  exit: { threshold: 'dodge.centreSwu', dir: 'below' },
}));

export const SIDE_DODGE_STANDING: RepMoveDef = {
  moveId: 'side-dodge',
  checksJump: true,
  channels: CHANNELS,
  sample(m: Measurements, config: ThresholdConfig): ReadonlyArray<RepSample | undefined> {
    const shift = m.torsoShift;
    const jumping = isJumping(m, config);
    return DIRECTIONS.map(({ side, sign }): RepSample | undefined => {
      if (shift === undefined || jumping === undefined) return undefined;
      return {
        enterValue: Math.min(sign * shift, config.dodge.limitSwu),
        exitValue: Math.abs(shift),
        enterAllowed: !jumping,
        qualifies: !jumping,
        tag: side,
      };
    });
  },
};
