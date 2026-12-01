/**
 * Which flash-table effects each Cue asks for (haunted-ui-and-audio,
 * Requirement 16.4). Pure. The scene asks the flash limiter before it starts
 * each one.
 */
import type { Cue } from './cues';

/** The ids in `flashBudget.ts` that a Cue can start. */
export type CueFlashId = 'ghostFlinch' | 'captionAppear' | 'ghostDissolve' | 'dawnGlowSwell';

/**
 * The flashes one Cue asks for. `ghostsPresent` is the number of ghosts with
 * presence above 0 when the Cue arrives (a `heldSecond` flinches each of them).
 */
export function cueFlashes(cue: Cue, ghostsPresent: number): CueFlashId[] {
  switch (cue.kind) {
    case 'rep':
      return cue.ghost === undefined ? [] : ['ghostFlinch'];
    case 'heldSecond':
      return Array.from({ length: Math.max(0, Math.floor(ghostsPresent)) }, () => 'ghostFlinch' as const);
    case 'ghostFlee':
      return ['ghostDissolve', 'captionAppear'];
    case 'dawn':
      return ['dawnGlowSwell'];
    default:
      return [];
  }
}
