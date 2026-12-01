/**
 * The star field (haunted-ui-and-audio, Requirements 2.8 and 4.1; flash rules
 * 16.3 and 16.4). Pure: no Phaser, no DOM global, no storage, no clock.
 *
 * 40 fixed points in the sky above the roofline. Each twinkles by at most 10%
 * of its brightness, at no more than 1 Hz, and all fade to nothing by sun
 * height 0.9. At `still` they do not twinkle.
 */
import { LOGICAL_WIDTH, clamp01 } from './assets/storyMath';
import { particleCap } from './effectsLevel';
import type { EffectsLevel } from './effectsLevel';
import { hash01 } from './hash';

export const STAR_COUNT = 40;
/** Largest brightness change of one star's twinkle, as a share of full brightness. */
export const TWINKLE_AMPLITUDE = 0.1;
/** Fastest twinkle rate of one star, per second. Matches `starTwinkle` in the flash table. */
export const TWINKLE_MAX_HZ = 1;
/** The stars are fully gone from this sun height up. */
export const STARS_GONE_AT = 0.9;
/** The fade starts here. */
export const STARS_FADE_FROM = 0.3;

/** Sky rectangle the stars live in: inside the visible x range at aspect 1.53, below the top crop, above the roofline. */
export const STAR_AREA = Object.freeze({ x0: 150, y0: 130, x1: LOGICAL_WIDTH - 150, y1: 420 });

export interface Star {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** Brightness at the top of the twinkle, 0.6 to 1. */
  readonly base: number;
  readonly phase: number;
  readonly hz: number;
}

/** The same 40 stars every time (seeded), so tests can check them. */
export const STARS: readonly Star[] = Object.freeze(
  Array.from({ length: STAR_COUNT }, (_, i): Star => {
    const h = (n: number): number => hash01(i * 8 + n + 7000);
    return Object.freeze({
      x: Math.round(STAR_AREA.x0 + (STAR_AREA.x1 - STAR_AREA.x0) * h(0)),
      y: Math.round(STAR_AREA.y0 + (STAR_AREA.y1 - STAR_AREA.y0) * h(1)),
      radius: 1 + 1.2 * h(2),
      base: 0.6 + 0.4 * h(3),
      phase: 2 * Math.PI * h(4),
      hz: 0.4 + (TWINKLE_MAX_HZ - 0.4) * h(5),
    });
  }),
);

/** Share of the stars still shown at a sun height: 1 up to 0.3, falling smoothly to 0 at 0.9. */
export function starFade(sunHeight: number): number {
  const t = clamp01((clamp01(sunHeight) - STARS_FADE_FROM) / (STARS_GONE_AT - STARS_FADE_FROM));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Alpha of one star. The twinkle lowers it by 0 to 10% of the star's own
 * brightness; at `still` it sits at the middle of that range. Exactly 0 at sun
 * height 0.9 and above.
 */
export function starAlpha(star: Star, elapsedMs: number, sunHeight: number, level: EffectsLevel): number {
  const fade = starFade(sunHeight);
  if (fade === 0) return 0;
  const t = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const wave = level === 'still' ? 0.5 : 0.5 + 0.5 * Math.sin(2 * Math.PI * star.hz * (t / 1000) + star.phase);
  return fade * star.base * (1 - TWINKLE_AMPLITUDE * wave);
}

/**
 * Stars that count against the particle cap. At `full` and `reduced` all 40
 * (the cap is at least 50). At `minimal` and `still` the cap is 0 and the
 * stars are fixed sprites, not an emitter, and the scene still draws all of
 * them (Requirement 4.1 asks for stars at every level), so they count as 0.
 */
export function starParticleCount(level: EffectsLevel): number {
  return Math.min(STAR_COUNT, particleCap(level));
}
