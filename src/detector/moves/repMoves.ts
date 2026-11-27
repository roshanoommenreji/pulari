/** Registry of rep move definitions. Later phases register more moves here. */
import type { RepMoveDef } from '../repCounter';
import type { PlayMode, RepMoveId } from '../types';
import { ASHVA_VADIVU_STANDING } from './ashvaVadivu';
import { GAJA_VADIVU_STANDING } from './gajaVadivu';
import { KALARI_LEG_SWING_STANDING } from './kalariLegSwing';
import { SIDE_DODGE_STANDING } from './sideDodge';

const STANDING: Partial<Record<RepMoveId, RepMoveDef>> = {
  'gaja-vadivu': GAJA_VADIVU_STANDING,
  'ashva-vadivu': ASHVA_VADIVU_STANDING,
  'kalari-leg-swing': KALARI_LEG_SWING_STANDING,
  'side-dodge': SIDE_DODGE_STANDING,
};

const SEATED: Partial<Record<RepMoveId, RepMoveDef>> = {};

const BY_MODE: Record<PlayMode, Partial<Record<RepMoveId, RepMoveDef>>> = {
  standing: STANDING,
  seated: SEATED,
};

/** The definition for a move in a play mode, or `undefined` when not implemented yet. */
export function getRepMove(moveId: RepMoveId, mode: PlayMode): RepMoveDef | undefined {
  return BY_MODE[mode][moveId];
}
