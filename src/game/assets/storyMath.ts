/**
 * Pure drawing math for the Phaser scene. No Phaser, no DOM, no clock: the
 * scene passes values from the RenderState and draws what these return.
 */

export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

/** Sun centre y when sunHeight is 0 (below the horizon) and 1 (high). */
export const SUN_Y_HIDDEN = 525;
export const SUN_Y_HIGH = 230;

/** Sun column x. */
export const SUN_X = 960;
/** Sun disc radius. The sun has no text label (D73). */
export const SUN_RADIUS = 110;

export type GhostName = 'yakshi' | 'odiyan' | 'chathan';

/** Ghost centres in logical pixels. Moved up to free the bottom band for the compact HUD (D66, D73). The ghosts have no text label. */
export const GHOST_CENTRES: Readonly<Record<GhostName, { readonly x: number; readonly y: number }>> = Object.freeze({
  yakshi: Object.freeze({ x: 420, y: 300 }),
  odiyan: Object.freeze({ x: 960, y: 260 }),
  chathan: Object.freeze({ x: 1500, y: 300 }),
});

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * Everything the sun disc sweeps through from sun height 0 to 1: radius 110
 * around centre y 525 (lowest) to 230 (highest) gives y 120 to 635. No label
 * (D73). The house art of the haunted-ui-and-audio spec covers the lower half
 * of the screen, so the sun never needs the lower part of the middle column.
 */
export const SUN_PATH_BOX: Box = Object.freeze({ x0: 850, y0: 120, x1: 1070, y1: 635 });

/** Each ghost placeholder shape only, derived from the centres and placeholders.ts. No label. */
export const GHOST_BOXES: Readonly<Record<GhostName, Box>> = Object.freeze({
  yakshi: Object.freeze({ x0: 345, y0: 180, x1: 495, y1: 490 }),
  odiyan: Object.freeze({ x0: 847, y0: 147, x1: 1073, y1: 373 }),
  chathan: Object.freeze({ x0: 1445, y0: 170, x1: 1555, y1: 430 }),
});

export interface EnvelopeTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/**
 * Phaser `Scale.ENVELOP`: the logical canvas is scaled by max(W/1920, H/1080)
 * and centred, so it covers the window and the overflow is cropped (D68).
 */
export function envelopeTransform(viewportW: number, viewportH: number): EnvelopeTransform {
  const scale = Math.max(viewportW / LOGICAL_WIDTH, viewportH / LOGICAL_HEIGHT);
  return {
    scale,
    offsetX: (viewportW - LOGICAL_WIDTH * scale) / 2,
    offsetY: (viewportH - LOGICAL_HEIGHT * scale) / 2,
  };
}

/** Maps a logical rectangle to viewport pixels with an envelope transform. */
export function logicalToViewport(box: Box, t: EnvelopeTransform): Box {
  return {
    x0: box.x0 * t.scale + t.offsetX,
    y0: box.y0 * t.scale + t.offsetY,
    x1: box.x1 * t.scale + t.offsetX,
    y1: box.y1 * t.scale + t.offsetY,
  };
}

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
