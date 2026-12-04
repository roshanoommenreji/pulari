/**
 * The flash table (haunted-ui-and-audio, Requirements 16.3 and 16.4).
 * One row for every effect whose brightness or alpha can change by a visible
 * amount, with the fastest rate it can repeat at each Effects_Level.
 * Pure: no Phaser, no DOM global, no storage.
 *
 * An effect "flashes" when it changes brightness by more than 10% of full
 * brightness. A flash is limited to 3 per second, per effect and system-wide.
 */
import type { EffectsLevel } from './effectsLevel';

/** A change of more than this share of full brightness counts as a flash. */
export const FLASH_CHANGE_PCT = 10;
/** The most flashes in any second. */
export const MAX_FLASHES_PER_SECOND = 3;

export interface FlashEffect {
  readonly id: string;
  /** The largest brightness change of one step, in percent of full brightness. */
  readonly maxChangePct: number;
  /** The fastest rate of that change, per second, at each Effects_Level. */
  readonly ratePerSecond: Readonly<Record<EffectsLevel, number>>;
  readonly note: string;
}

const MS_PER_SECOND = 1000;
const FLINCH_GAP_MS = 350;
const CAPTION_STAGGER_MS = 700;
const LAMP_FLICKER_HZ = 4;
/** The lean-in lamp flicker steps on a 500 ms tick (`LAMP_TICK_MS` in `leanController.ts`). */
const LEAN_LAMP_TICK_HZ = 2;
const STAR_TWINKLE_HZ = 1;
const FIREFLY_GLOW_HZ = 0.15;
/** Largest firefly glow change in 100 ms, rounded up (fireflies.test.ts checks it against the real curve). */
const FIREFLY_GLOW_STEP_PCT = 3;
/** Recorded largest change of the sun's colour, halo and swell per update (design, Polish pass 1). */
const SUN_LOOK_STEP_PCT = 3;

/** Fastest repeat of one effect: one start per `gapMs`. */
const perSecond = (gapMs: number): number => MS_PER_SECOND / gapMs;

export const FLASH_EFFECTS: readonly FlashEffect[] = [
  {
    id: 'ghostFlinch',
    maxChangePct: 100,
    ratePerSecond: { full: perSecond(FLINCH_GAP_MS), reduced: perSecond(FLINCH_GAP_MS), minimal: perSecond(FLINCH_GAP_MS), still: 0 },
    note: 'A flinch starts at most once per 350 ms. Counted as a full-brightness change to be safe.',
  },
  {
    id: 'lampFlicker',
    maxChangePct: 8,
    ratePerSecond: { full: LAMP_FLICKER_HZ, reduced: LAMP_FLICKER_HZ, minimal: LAMP_FLICKER_HZ, still: 0 },
    note: 'Flicker on the glow alpha only, at most 8%.',
  },
  {
    id: 'leanLampFlicker',
    maxChangePct: 10,
    ratePerSecond: { full: LEAN_LAMP_TICK_HZ, reduced: LEAN_LAMP_TICK_HZ, minimal: LEAN_LAMP_TICK_HZ, still: 0 },
    note: 'Lean-in house-lamp glow (haunted-story R5.4, cuttable): at most 10% per step, stepped on a 500 ms tick, so at most 2 steps per second. 10% is not above the flash threshold. Off at the still level and under Reduced_Motion.',
  },
  {
    id: 'starTwinkle',
    maxChangePct: 10,
    ratePerSecond: { full: STAR_TWINKLE_HZ, reduced: STAR_TWINKLE_HZ, minimal: STAR_TWINKLE_HZ, still: 0 },
    note: 'Twinkle of at most 10% per star.',
  },
  {
    id: 'fireflyGlow',
    maxChangePct: FIREFLY_GLOW_STEP_PCT,
    ratePerSecond: { full: FIREFLY_GLOW_HZ, reduced: FIREFLY_GLOW_HZ, minimal: 0, still: 0 },
    note: 'A slow, desynchronised fade (0.05 to 0.15 Hz, 40% to 100%): at most 3% per 100 ms, so not a flash and the fireflies add no flash starts.',
  },
  {
    id: 'captionAppear',
    maxChangePct: 100,
    ratePerSecond: {
      full: perSecond(CAPTION_STAGGER_MS),
      reduced: perSecond(CAPTION_STAGGER_MS),
      minimal: perSecond(CAPTION_STAGGER_MS),
      still: perSecond(CAPTION_STAGGER_MS),
    },
    note: 'One plaque fades in at a time; queued Captions start at least 700 ms apart.',
  },
  {
    id: 'ghostDissolve',
    maxChangePct: 100,
    ratePerSecond: { full: 1, reduced: 1, minimal: 1, still: 1 },
    note: 'Each banish is one slow fade over 1.6 s, and a ghost leaves once.',
  },
  {
    id: 'dawnGlowSwell',
    maxChangePct: 100,
    ratePerSecond: { full: 1, reduced: 1, minimal: 1, still: 1 },
    note: 'One 3 s swell at dawn.',
  },
  {
    id: 'sunColour',
    maxChangePct: SUN_LOOK_STEP_PCT,
    ratePerSecond: { full: 60, reduced: 60, minimal: 60, still: 60 },
    note: 'Colour follows the displayed sun height, which moves under 0.02 per frame: about 1% of luminance per update (design, Polish pass 1).',
  },
  {
    id: 'sunHalo',
    maxChangePct: SUN_LOOK_STEP_PCT,
    ratePerSecond: { full: 60, reduced: 60, minimal: 60, still: 60 },
    note: 'The halo texture has a constant peak alpha, so it adds no brightness change of its own.',
  },
  {
    id: 'sunSwell',
    maxChangePct: SUN_LOOK_STEP_PCT,
    ratePerSecond: { full: 60, reduced: 60, minimal: 60, still: 60 },
    note: 'Disc and halo scale together in a 3 s tween (6 s when gentler): about 1% alpha change per frame at any pixel.',
  },
  {
    id: 'mist',
    maxChangePct: 1,
    ratePerSecond: { full: 60, reduced: 60, minimal: 0, still: 0 },
    note: 'Peak alpha is 0.1 (10% at most, never above the flash threshold) and only the slow sun-height fade changes it: under 1% per update. Drift moves a feathered blob under 15 px/s, under 0.5% per second at any pixel.',
  },
];

/** True when one step of the effect is a flash by the 10% rule. */
export function isFlash(effect: FlashEffect): boolean {
  return effect.maxChangePct > FLASH_CHANGE_PCT;
}

/** The flashes per second the effect can make at `level`; 0 when it does not qualify. */
export function flashRate(effect: FlashEffect, level: EffectsLevel): number {
  return isFlash(effect) ? effect.ratePerSecond[level] : 0;
}
