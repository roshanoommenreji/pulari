/**
 * The sun's dawn look, pure (haunted-ui-and-audio, Requirements 3.8 to 3.12).
 * Colour by height, the sizes at a given swell and the halo's alpha profile.
 * No Phaser, no DOM global, no storage.
 */
import { SUN_RADIUS, clamp01 } from './storyMath';

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** Deep orange at sun height 0 and warm yellow at sun height 1. */
export const SUN_COLOUR_LOW: Rgb = Object.freeze({ r: 0xd9, g: 0x48, b: 0x0f });
export const SUN_COLOUR_HIGH: Rgb = Object.freeze({ r: 0xff, g: 0xd6, b: 0x5c });

/** The halo reaches this many disc radii out, at swell 1. */
export const SUN_HALO_FACTOR = 2.5;
export const SUN_HALO_RADIUS = SUN_RADIUS * SUN_HALO_FACTOR;
/** The halo's alpha from its centre to the disc edge (normalised radius `HALO_FLAT`). */
export const HALO_PEAK = 0.6;
export const HALO_FLAT = 1 / SUN_HALO_FACTOR;

const channel = (from: number, to: number, t: number): number => Math.round(from + (to - from) * t);

/** The sun's colour at `sunHeight` (clamped to 0 to 1): linear in sRGB, integer channels. */
export function sunColour(sunHeight: number): Rgb {
  const t = clamp01(sunHeight);
  return {
    r: channel(SUN_COLOUR_LOW.r, SUN_COLOUR_HIGH.r, t),
    g: channel(SUN_COLOUR_LOW.g, SUN_COLOUR_HIGH.g, t),
    b: channel(SUN_COLOUR_LOW.b, SUN_COLOUR_HIGH.b, t),
  };
}

/** The colour as 0xRRGGBB, for a Phaser tint. */
export function sunColourHex(sunHeight: number): number {
  const c = sunColour(sunHeight);
  return (c.r << 16) | (c.g << 8) | c.b;
}

/** Disc and halo radius at the given swell (1 normal, 1.6 at dawn). */
export function sunExtent(swell: number): { readonly disc: number; readonly halo: number } {
  const s = Number.isFinite(swell) && swell > 0 ? swell : 1;
  return { disc: SUN_RADIUS * s, halo: SUN_HALO_RADIUS * s };
}

/**
 * The halo's alpha `distance` logical px from the sun's centre at `swell`: flat up to the
 * disc edge, then `HALO_PEAK * (1 - s)^2` with `s` running 0 to 1 out to the halo radius,
 * so it reaches 0 with a zero slope (no visible edge).
 */
export function haloAlphaAt(distance: number, swell: number): number {
  if (!Number.isFinite(distance)) return 0;
  const r = Math.max(distance, 0) / sunExtent(swell).halo;
  if (r >= 1) return 0;
  if (r <= HALO_FLAT) return HALO_PEAK;
  const s = (r - HALO_FLAT) / (1 - HALO_FLAT);
  return HALO_PEAK * (1 - s) * (1 - s);
}
