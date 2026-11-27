/**
 * Kalari leg swing, standing (Requirement 7).
 *
 * One channel per Anatomical_Side. A side enters when its hip flexion rises
 * above `swing.forwardDeg` and exits when it falls below `swing.restDeg`. A
 * higher swing counts the same as one that only reaches the threshold, because
 * the channel has no upper bound (7.2). The cycle is disqualified when the
 * swinging knee drops below `swing.straightLegDeg` at any frame (7.3). Entry is
 * blocked while the support knee is below that threshold (7.5). The event
 * carries only the side (7.4). The swing moves toward the camera, so hip and
 * knee angles are least reliable here. The thresholds are used as designed,
 * with no depth workaround.
 */
import type { ThresholdConfig } from '../config';
import type { Measurements } from '../measure';
import type { RepChannelDef, RepMoveDef, RepSample } from '../repCounter';
import type { Side } from '../types';
import { isJumping } from './noJump';

/** Measurement accessors for one side, so both channels share the same code. */
interface SwingSide {
  readonly side: Side;
  readonly flexion: (m: Measurements) => number | undefined;
  readonly ownKnee: (m: Measurements) => number | undefined;
  readonly supportKnee: (m: Measurements) => number | undefined;
}

const SWING_SIDES: readonly SwingSide[] = [
  { side: 'left', flexion: (m) => m.hipFlexionLeft, ownKnee: (m) => m.kneeLeft, supportKnee: (m) => m.kneeRight },
  { side: 'right', flexion: (m) => m.hipFlexionRight, ownKnee: (m) => m.kneeRight, supportKnee: (m) => m.kneeLeft },
];

const CHANNELS: readonly RepChannelDef[] = SWING_SIDES.map(({ side }) => ({
  id: `kalari-leg-swing-${side}`,
  side,
  enter: { threshold: 'swing.forwardDeg', dir: 'above' },
  exit: { threshold: 'swing.restDeg', dir: 'below' },
}));

function sampleSide(
  s: SwingSide,
  m: Measurements,
  config: ThresholdConfig,
  jumping: boolean | undefined,
): RepSample | undefined {
  const flexion = s.flexion(m);
  const own = s.ownKnee(m);
  const support = s.supportKnee(m);
  if (flexion === undefined || own === undefined || support === undefined || jumping === undefined) return undefined;
  const straightLeg = own >= config.swing.straightLegDeg;
  const supportStraight = support >= config.swing.straightLegDeg;
  return {
    enterValue: flexion,
    exitValue: flexion,
    enterAllowed: !jumping && supportStraight,
    qualifies: !jumping && straightLeg,
  };
}

export const KALARI_LEG_SWING_STANDING: RepMoveDef = {
  moveId: 'kalari-leg-swing',
  checksJump: true,
  channels: CHANNELS,
  sample(m, config): ReadonlyArray<RepSample | undefined> {
    const jumping = isJumping(m, config);
    return SWING_SIDES.map((s) => sampleSide(s, m, config, jumping));
  },
};
