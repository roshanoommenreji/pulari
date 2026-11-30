/**
 * Pure drawing math for the Phaser scene. No Phaser, no DOM, no clock: the
 * scene passes values from the RenderState and draws what these return.
 */

export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

/** Sun centre y when sunHeight is 0 (below the horizon) and 1 (high). */
export const SUN_Y_HIDDEN = 820;
export const SUN_Y_HIGH = 230;

/** Highest alpha a ghost is drawn with, at presence 1. */
export const GHOST_MAX_ALPHA = 0.8;

export const BREATH_IN_MS = 4000;
export const BREATH_OUT_MS = 6000;
export const BREATH_CYCLE_MS = BREATH_IN_MS + BREATH_OUT_MS;
export const LAMP_SCALE_MIN = 0.6;
export const LAMP_SCALE_MAX = 1;

export function clamp01(n: number): number {
  return !Number.isFinite(n) || n <= 0 ? 0 : n >= 1 ? 1 : n;
}

/** Sun centre y for a sun height of 0..1 (out of range is clamped). */
export function sunY(sunHeight: number): number {
  return SUN_Y_HIDDEN + (SUN_Y_HIGH - SUN_Y_HIDDEN) * clamp01(sunHeight);
}

/** Ghost alpha for a presence of 0..1 (out of range is clamped). */
export function ghostAlpha(presence: number): number {
  return clamp01(presence) * GHOST_MAX_ALPHA;
}

export const SKY_NIGHT = 0x14102a;
export const SKY_DAWN = 0xf0b27a;

/** Sky colour (0xRRGGBB) from night at sunHeight 0 to dawn at 1. */
export function skyColor(sunHeight: number): number {
  const t = clamp01(sunHeight);
  const ch = (shift: number): number => {
    const a = (SKY_NIGHT >> shift) & 0xff;
    const b = (SKY_DAWN >> shift) & 0xff;
    return Math.round(a + (b - a) * t);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Lamp scale over a repeating 10 s breath cycle: grows over the first 4 s
 * (breathe in), shrinks over the next 6 s (breathe out).
 */
export function lampScale(elapsedMs: number): number {
  const safe = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const t = safe % BREATH_CYCLE_MS;
  const span = LAMP_SCALE_MAX - LAMP_SCALE_MIN;
  if (t < BREATH_IN_MS) {
    return LAMP_SCALE_MIN + span * smoothstep(t / BREATH_IN_MS);
  }
  return LAMP_SCALE_MAX - span * smoothstep((t - BREATH_IN_MS) / BREATH_OUT_MS);
}
