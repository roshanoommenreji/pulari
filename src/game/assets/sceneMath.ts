/**
 * Pure scene math for the layered picture (haunted-ui-and-audio, Requirements
 * 2 and 3): the smoothed sun height, the crossfade weights, the draw order and
 * the ghost placement. No Phaser, no DOM, no clock. The scene passes in values
 * and draws what these return.
 */
import { GHOST_ANCHOR_Y, GHOST_CENTRES, GHOST_HEIGHTS, SUN_RADIUS, SUN_X, clamp01, sunY } from './storyMath';
import type { GhostName } from './storyMath';

/** Time constant of the sun-height smoothing, in ms. */
export const SUN_SMOOTHING_MS = 600;

/**
 * Exponential approach of the displayed sun height toward the target. Monotone
 * toward the target, never overshoots, so a sudden Weight credit never makes
 * the picture jump. A non-positive or non-finite `dtMs` changes nothing.
 */
export function smoothedSunHeight(prevDisplayed: number, target: number, dtMs: number): number {
  const prev = clamp01(prevDisplayed);
  const to = clamp01(target);
  if (!Number.isFinite(dtMs) || dtMs <= 0) return prev;
  const k = 1 - Math.exp(-dtMs / SUN_SMOOTHING_MS);
  return prev + (to - prev) * k;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 0 at or below `from`, 1 at or above `to`, smooth in between. */
function ramp(h: number, from: number, to: number): number {
  return smoothstep(clamp01((h - from) / (to - from)));
}

export type TimeOfDay = 'night' | 'predawn' | 'sunrise';

/** The three times of day, back to front: later ones are drawn over earlier ones. */
export const TIMES_OF_DAY: ReadonlyArray<TimeOfDay> = Object.freeze(['night', 'predawn', 'sunrise'] as const);

/**
 * Opacity of each time of day's Full_Layer for a smoothed sun height. Night is
 * the base layer and always 1. Pre-dawn fades in from 0.15 to 0.55 and out by
 * 0.85; sunrise fades in from 0.55 to 1. The Front_Layer of a time of day uses
 * the same value (Requirement 2.2).
 */
export function layerAlphas(sunHeight: number): Readonly<Record<TimeOfDay, number>> {
  const h = clamp01(sunHeight);
  const predawn = ramp(h, 0.15, 0.55) * (1 - ramp(h, 0.55, 0.85));
  return { night: 1, predawn, sunrise: ramp(h, 0.55, 1) };
}

/** Fixed Phaser depths, back to front (design: Scene layers). */
export const SCENE_DEPTH = Object.freeze({
  fullLayer: 0,
  stars: 10,
  sun: 20,
  frontLayer: 30,
  mist: 40,
  ghosts: 50,
  lamp: 60,
  effects: 70,
} as const);

export type SceneLayerName = keyof typeof SCENE_DEPTH;

/** The layer names from back to front. */
export const DRAW_ORDER: ReadonlyArray<SceneLayerName> = Object.freeze(
  (Object.keys(SCENE_DEPTH) as SceneLayerName[]).sort((a, b) => SCENE_DEPTH[a] - SCENE_DEPTH[b]),
);

/** Sun disc and glow placement: centre and the alpha of the glow for a sun height. */
export function sunPlacement(sunHeight: number): { readonly x: number; readonly y: number; readonly glowAlpha: number } {
  return { x: SUN_X, y: sunY(sunHeight), glowAlpha: 0.35 + 0.65 * clamp01(sunHeight) };
}

/** Radius of the glow texture around the disc, in logical px. */
export const SUN_GLOW_RADIUS = SUN_RADIUS * 2.2;

/** Image scale that makes a ghost texture `textureHeight` px high the ghost's logical height. */
export function ghostScale(name: GhostName, textureHeight: number): number {
  return textureHeight > 0 ? GHOST_HEIGHTS[name] / textureHeight : 1;
}

/** Bottom-centre anchor of a ghost image in logical px. */
export function ghostAnchor(name: GhostName): { readonly x: number; readonly y: number } {
  return { x: GHOST_CENTRES[name].x, y: GHOST_ANCHOR_Y[name] };
}

/** `0xRRGGBB` as a CSS colour string. */
export function cssColor(rgb: number): string {
  return `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;
}

/**
 * Fixed top-row colour per Full_Layer, used when the sampled pixel is not
 * available. Night and sunrise match `SKY_NIGHT` and `SKY_DAWN`.
 */
export const SKY_FALLBACK: Readonly<Record<TimeOfDay, number>> = Object.freeze({
  night: 0x14102a,
  predawn: 0x5a3f6e,
  sunrise: 0xf0b27a,
});
