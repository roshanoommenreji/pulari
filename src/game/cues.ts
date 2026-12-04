/**
 * The cue function (haunted-ui-and-audio, Requirement 7).
 * One pure comparison of two RenderStates. The scene and the audio engine both
 * call it with the same two states, so they never disagree about what happened.
 * No Phaser, no DOM, no clock, no storage.
 */
import { BREATH_MS } from '../session/constants';
import type { GhostId, RenderState, StoryState } from '../session/renderState';
import { BREATH_CYCLE_MS, BREATH_IN_MS } from './assets/storyMath';

export type { GhostId };
export type Phase = StoryState['phase'];

export type Cue =
  | { readonly kind: 'sessionReset' }
  | { readonly kind: 'rep'; readonly ghost: GhostId | undefined }
  | { readonly kind: 'heldSecond' }
  | { readonly kind: 'sideChange' }
  | { readonly kind: 'moveComplete' }
  | { readonly kind: 'ghostFlee'; readonly ghost: GhostId }
  | { readonly kind: 'phaseChange'; readonly phase: Phase }
  | { readonly kind: 'breathIn' }
  | { readonly kind: 'breathOut' }
  | { readonly kind: 'dawn' };

export type CueKind = Cue['kind'];

/** Every Cue kind, in the fixed output order of Requirement 7.11. */
export const CUE_KINDS: readonly CueKind[] = Object.freeze([
  'sessionReset',
  'rep',
  'heldSecond',
  'sideChange',
  'moveComplete',
  'ghostFlee',
  'phaseChange',
  'breathIn',
  'breathOut',
  'dawn',
] as const);

/** The phases that stay calm: soft voices, no comic wobble (Requirement 9.7). */
export function isCalmPhase(phase: Phase): boolean {
  return phase === 'yoga' || phase === 'breath' || phase === 'dawn';
}

/** The ghost whose presence fell between the two states, if any. */
function ghostThatDropped(prev: RenderState, next: RenderState): GhostId | undefined {
  for (const after of next.story.ghosts) {
    const before = prev.story.ghosts.find((g) => g.id === after.id);
    if (before !== undefined && after.presence < before.presence) return after.id;
  }
  return undefined;
}

/**
 * Position in the breath cycle: two steps per 10 s cycle (in-phase 4 s, then
 * out-phase 6 s). `undefined` when not on the breath screen or when the
 * fraction is at the end of the phase (the screen is about to change).
 */
function breathKey(state: RenderState): number | undefined {
  if (state.screen !== 'breath' || state.breath === undefined) return undefined;
  const ms = state.breath.progressFraction * BREATH_MS;
  if (!Number.isFinite(ms) || ms < 0 || ms >= BREATH_MS) return undefined;
  const cycle = Math.floor(ms / BREATH_CYCLE_MS);
  const inCycle = ms - cycle * BREATH_CYCLE_MS;
  return 2 * cycle + (inCycle >= BREATH_IN_MS ? 1 : 0);
}

/** Pure: `cues(s, s)` is always empty (Requirement 7.2). */
export function cues(prev: RenderState, next: RenderState): Cue[] {
  if (next.screen === 'title' && prev.screen !== 'title') return [{ kind: 'sessionReset' }];

  const out: Cue[] = [];
  const pm = prev.move;
  const nm = next.move;
  const sameMove = pm !== undefined && nm !== undefined && pm.moveId === nm.moveId;

  if (sameMove && pm.reps !== undefined && nm.reps !== undefined && nm.reps.done > pm.reps.done) {
    out.push({ kind: 'rep', ghost: ghostThatDropped(prev, next) });
  }

  if (
    sameMove &&
    pm.side === nm.side &&
    pm.hold !== undefined &&
    nm.hold !== undefined &&
    Math.floor(nm.hold.heldMs / 1000) > Math.floor(pm.hold.heldMs / 1000)
  ) {
    out.push({ kind: 'heldSecond' });
  }

  if (sameMove && pm.side !== undefined && nm.side !== undefined && pm.side !== nm.side) {
    out.push({ kind: 'sideChange' });
  }

  const indexRose = pm !== undefined && nm !== undefined && nm.position.index > pm.position.index;
  if (indexRose || (prev.screen === 'move' && next.screen === 'breath')) {
    out.push({ kind: 'moveComplete' });
  }

  // Ghosts flee at dawn only (haunted-story Requirement 4.9): one Cue for each ghost still present
  // when the dawn begins, and none on any earlier transition.
  if (next.screen === 'dawn' && prev.screen !== 'dawn') {
    for (const after of next.story.ghosts) {
      const before = prev.story.ghosts.find((g) => g.id === after.id);
      if (before !== undefined && before.presence > 0 && after.presence === 0) {
        out.push({ kind: 'ghostFlee', ghost: after.id });
      }
    }
  }

  if (prev.story.phase !== next.story.phase) out.push({ kind: 'phaseChange', phase: next.story.phase });

  const nextKey = breathKey(next);
  if (nextKey !== undefined) {
    const prevKey = breathKey(prev) ?? -1;
    if (nextKey > prevKey) out.push({ kind: nextKey % 2 === 0 ? 'breathIn' : 'breathOut' });
  }

  if (next.screen === 'dawn' && prev.screen !== 'dawn') out.push({ kind: 'dawn' });

  return out;
}
