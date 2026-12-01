/**
 * The breath lamp's flame glow (haunted-ui-and-audio, Requirements 4.4 to 4.6,
 * flash rules 16.3 and 16.4). Pure: no Phaser, no DOM global, no storage, no clock.
 *
 * The glow swells over the 4 s in-breath and fades over the 6 s out-breath by
 * following `lampScale`. A flicker lowers its alpha by 0 to 8% (below the 10%
 * flash threshold) with every component at or under the 4 Hz of `lampFlicker`
 * in the flash table. At `still` the flicker is off and the alpha is steady.
 */
import { BREATH_MS } from '../session/constants';
import { LAMP, clamp01, lampScale } from './assets/storyMath';
import type { EffectsLevel } from './effectsLevel';

/** Largest flicker change, as a share of the glow's own alpha. Matches `lampFlicker` in the flash table. */
export const FLICKER_AMPLITUDE = 0.08;
/** Glow alpha at the top of the in-breath and the top of the flicker. */
export const GLOW_ALPHA_MAX = 0.6;
/** The two flicker components, in Hz. Both are at most the 4 Hz of the flash table. */
export const FLICKER_HZ: readonly [number, number] = [2.3, 3.1];

/** Flame height on the lamp image: the central flame sits at 255 of 935 px from the top. */
export const GLOW_CENTRE_Y = Math.round(LAMP.box.y0 + (255 / 935) * LAMP.height);

function finiteTime(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Flicker multiplier: 1 down to `1 - FLICKER_AMPLITUDE`. At `still` it is the steady middle of that range. */
export function flickerFactor(elapsedMs: number, level: EffectsLevel): number {
  if (level === 'still') return 1 - FLICKER_AMPLITUDE / 2;
  const s = finiteTime(elapsedMs) / 1000;
  const wave = 0.5 + 0.25 * Math.sin(2 * Math.PI * FLICKER_HZ[0] * s) + 0.25 * Math.sin(2 * Math.PI * FLICKER_HZ[1] * s + 1.3);
  return 1 - FLICKER_AMPLITUDE * clamp01(wave);
}

export interface LampGlow {
  readonly x: number;
  readonly y: number;
  /** At most `LAMP.glowRadius`. */
  readonly radius: number;
  readonly alpha: number;
}

/** Glow alpha without the flicker: follows `lampScale` of the breath time. */
export function glowBaseAlpha(breathMs: number): number {
  return GLOW_ALPHA_MAX * lampScale(breathMs);
}

/**
 * The glow for a breath progress of 0..1 (of `BREATH_MS`) and the elapsed scene time
 * that drives the flicker. Size and brightness follow `lampScale`; the flicker changes
 * only the alpha.
 */
export function lampGlow(progressFraction: number, elapsedMs: number, level: EffectsLevel): LampGlow {
  const breathMs = clamp01(progressFraction) * BREATH_MS;
  return {
    x: LAMP.centreX,
    y: GLOW_CENTRE_Y,
    radius: LAMP.glowRadius * lampScale(breathMs),
    alpha: glowBaseAlpha(breathMs) * flickerFactor(elapsedMs, level),
  };
}
