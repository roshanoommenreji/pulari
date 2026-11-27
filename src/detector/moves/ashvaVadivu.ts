/**
 * Ashva vadivu (horse lunge), standing (Requirement 6).
 *
 * One channel per Anatomical_Side. A side enters when its own knee falls below
 * `lunge.bentDeg` and exits when that knee rises above `lunge.straightDeg`. The
 * cycle is disqualified when the other knee is also below `lunge.bentDeg` at
 * any frame (6.4). The event carries only the side (6.2). The lunge moves toward
 * the camera, so knee angles are least reliable here. The thresholds are used as
 * designed, with no depth workaround.
 */
import type { ThresholdConfig } from '../config';
import type { Measurements } from '../measure';
import type { RepChannelDef, RepMoveDef, RepSample } from '../repCounter';
import type { Side } from '../types';
import { isJumping } from './noJump';

/** Measurement accessors for one side, so both channels share the same code. */
interface LungeSide {
  readonly side: Side;
  readonly own: (m: Measurements) => number | undefined;
  readonly other: (m: Measurements) => number | undefined;
}

const LUNGE_SIDES: readonly LungeSide[] = [
  { side: 'left', own: (m) => m.kneeLeft, other: (m) => m.kneeRight },
  { side: 'right', own: (m) => m.kneeRight, other: (m) => m.kneeLeft },
];

const CHANNELS: readonly RepChannelDef[] = LUNGE_SIDES.map(({ side }) => ({
  id: `ashva-vadivu-${side}`,
  side,
  enter: { threshold: 'lunge.bentDeg', dir: 'below' },
  exit: { threshold: 'lunge.straightDeg', dir: 'above' },
}));

function sampleSide(
  s: LungeSide,
  m: Measurements,
  config: ThresholdConfig,
  jumping: boolean | undefined,
): RepSample | undefined {
  const own = s.own(m);
  const other = s.other(m);
  if (own === undefined || other === undefined || jumping === undefined) return undefined;
  const bothBent = other < config.lunge.bentDeg;
  const ok = !jumping && !bothBent;
  return { enterValue: own, exitValue: own, enterAllowed: ok, qualifies: ok };
}

export const ASHVA_VADIVU_STANDING: RepMoveDef = {
  moveId: 'ashva-vadivu',
  checksJump: true,
  channels: CHANNELS,
  sample(m, config): ReadonlyArray<RepSample | undefined> {
    const jumping = isJumping(m, config);
    return LUNGE_SIDES.map((s) => sampleSide(s, m, config, jumping));
  },
};
