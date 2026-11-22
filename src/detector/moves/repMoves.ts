/** Registry of rep move definitions. Later phases register more moves here. */
import type { RepMoveDef } from '../repCounter';
import type { PlayMode, RepMoveId } from '../types';
import { GAJA_VADIVU_STANDING } from './gajaVadivu';

const STANDING: Partial<Record<RepMoveId, RepMoveDef>> = {
  'gaja-vadivu': GAJA_VADIVU_STANDING,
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
