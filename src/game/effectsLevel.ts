/**
 * Effects levels and particle caps (haunted-ui-and-audio, Requirements 16.2 and 17.1).
 * Pure: no Phaser, no DOM global, no storage.
 *
 * Every emitter and effect takes its level and its cap from here as it is built.
 */

export type EffectsLevel = 'full' | 'reduced' | 'minimal' | 'still';

/** From richest to calmest. */
export const EFFECTS_LEVELS: readonly EffectsLevel[] = ['full', 'reduced', 'minimal', 'still'];

/** The most particles any emitter may draw at each level. Strictly falling down to 0. */
export const PARTICLE_CAPS: Readonly<Record<EffectsLevel, number>> = {
  full: 120,
  reduced: 50,
  minimal: 0,
  still: 0,
};

export function particleCap(level: EffectsLevel): number {
  return PARTICLE_CAPS[level];
}

/**
 * One step calmer, for the frame-rate governor. `minimal` is the floor of
 * fps-driven lowering: `still` is reached only through Reduced_Motion, because a
 * slow machine does not mean a motion-sensitive player.
 */
export function stepDown(level: EffectsLevel): EffectsLevel {
  switch (level) {
    case 'full':
      return 'reduced';
    case 'reduced':
      return 'minimal';
    case 'minimal':
      return 'minimal';
    case 'still':
      return 'still';
  }
}
