/**
 * The Dawn_Result (haunted-story Requirement 6, criteria 5 and 6). Pure: a function of the three
 * Ghost_Fates. Names are listed in routine order and two are joined with "and".
 */
import type { GhostId } from '../session/renderState';
import { DAWN_ALL_BANISHED, DAWN_NONE_BANISHED, dawnResultMixed } from '../session/texts';
import { GHOST_ORDER } from './ghostFates';
import type { GhostFate } from './ghostFates';

const DISPLAY_NAME: Readonly<Record<GhostId, string>> = Object.freeze({
  yakshi: 'Yakshi',
  odiyan: 'Odiyan',
  chathan: 'Chathan',
});

/** "Yakshi", "Yakshi and Odiyan"; a list of three is only used by the fixed all/none texts. */
export function joinNames(ids: readonly GhostId[]): string {
  const names = GHOST_ORDER.filter((g) => ids.includes(g)).map((g) => DISPLAY_NAME[g]);
  if (names.length <= 1) return names.join('');
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function dawnResult(fates: Readonly<Record<GhostId, GhostFate>>): string {
  const banished = GHOST_ORDER.filter((g) => fates[g] === 'banished');
  const escaped = GHOST_ORDER.filter((g) => fates[g] === 'escaped');
  if (escaped.length === 0) return DAWN_ALL_BANISHED;
  if (banished.length === 0) return DAWN_NONE_BANISHED;
  return dawnResultMixed(joinNames(banished), joinNames(escaped));
}
