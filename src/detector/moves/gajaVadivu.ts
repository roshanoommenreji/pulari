/**
 * Gaja vadivu (elephant squat), standing (Requirements 4, 5).
 *
 * Enter: both knees below `squat.bentDeg`. Exit: both knees above
 * `squat.straightDeg`. The hips, knees and ankles must be visible. Knee angles
 * need all six, and `hipRise` needs the profile hip height (5.4, 19.4).
 */
import type { RepMoveDef, RepSample } from '../repCounter';
import { isJumping } from './noJump';

export const GAJA_VADIVU_STANDING: RepMoveDef = {
  moveId: 'gaja-vadivu',
  checksJump: true,
  channels: [
    {
      id: 'gaja-vadivu',
      enter: { threshold: 'squat.bentDeg', dir: 'below' },
      exit: { threshold: 'squat.straightDeg', dir: 'above' },
    },
  ],
  sample(m, config): ReadonlyArray<RepSample | undefined> {
    const { kneeLeft, kneeRight } = m;
    const jumping = isJumping(m, config);
    if (kneeLeft === undefined || kneeRight === undefined || jumping === undefined) return [undefined];
    return [
      {
        enterValue: Math.max(kneeLeft, kneeRight),
        exitValue: Math.min(kneeLeft, kneeRight),
        enterAllowed: !jumping,
        qualifies: !jumping,
      },
    ];
  },
};
