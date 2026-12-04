/**
 * Pure drawing math for the Phaser scene. No Phaser, no DOM, no clock: the
 * scene passes values from the RenderState and draws what these return.
 */

export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

/**
 * Sun centre y when sunHeight is 0 (below the horizon) and 1 (high). At 0 the
 * disc spans y 565 to 785, entirely below the roofline, so the house hides it
 * (haunted-ui-and-audio, Requirement 3.3). 675 is the value in the window 672
 * to 676.9 closest to the brief's "about 680": the smallest game credit
 * (0.4 of 26) then shows at least 2 px (design decision A18).
 */
export const SUN_Y_HIDDEN = 675;
export const SUN_Y_HIGH = 230;

/** Sun column x. */
export const SUN_X = 960;
/** Sun disc radius. The sun has no text label (D73). */
export const SUN_RADIUS = 110;

/** The roofline of the house art in logical y (0.52 of 1080). Only the sun above it counts as progress. */
export const ROOFLINE_Y = 562;

export type GhostName = 'yakshi' | 'odiyan' | 'chathan';

/**
 * Ghost centres in logical pixels. The x values place the three scaled ghost
 * images (haunted-ui-and-audio, Requirement 5.1); y is the placeholder's
 * centre, used until the art is drawn. The ghosts have no text label.
 */
export const GHOST_CENTRES: Readonly<Record<GhostName, { readonly x: number; readonly y: number }>> = Object.freeze({
  yakshi: Object.freeze({ x: 330, y: 300 }),
  odiyan: Object.freeze({ x: 640, y: 260 }),
  chathan: Object.freeze({ x: 1450, y: 300 }),
});

/** Logical height each ghost image is scaled to, keeping its proportions. */
export const GHOST_HEIGHTS: Readonly<Record<GhostName, number>> = Object.freeze({
  yakshi: 440,
  odiyan: 430,
  chathan: 370,
});

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * Everything of the sun disc that shows above the roofline, from sun height 0
 * to 1: radius 110 around centre y 675 (lowest) to 230 (highest). Only the
 * part above the roofline (y 562) is visible progress (Requirement 3.5).
 * No label (D73).
 */
export const SUN_PATH_BOX: Box = Object.freeze({ x0: 850, y0: 120, x1: 1070, y1: ROOFLINE_Y });

/** Scaled image width in logical px: file width times height over file height, rounded up (design table). */
const GHOST_WIDTHS: Readonly<Record<GhostName, number>> = Object.freeze({
  yakshi: Math.ceil((472 * 440) / 971),
  odiyan: Math.ceil((573 * 430) / 957),
  chathan: Math.ceil((672 * 370) / 902),
});

/** Bottom anchor y of each ghost image (the image's bottom centre sits here). */
export const GHOST_ANCHOR_Y: Readonly<Record<GhostName, number>> = Object.freeze({
  yakshi: 590,
  odiyan: 590,
  chathan: 570,
});

/** Largest motion beyond the resting image, per side (design: Ghost size and boxes). */
export const GHOST_MOTION: Readonly<Record<GhostName, { readonly left: number; readonly right: number; readonly up: number; readonly down: number }>> =
  Object.freeze({
    yakshi: Object.freeze({ left: 18, right: 18, up: 6, down: 6 }),
    odiyan: Object.freeze({ left: 40, right: 40, up: 10, down: 20 }),
    chathan: Object.freeze({ left: 40, right: 40, up: 40, down: 40 }),
  });

function ghostBox(name: GhostName): Box {
  const cx = GHOST_CENTRES[name].x;
  const halfW = GHOST_WIDTHS[name] / 2;
  const anchor = GHOST_ANCHOR_Y[name];
  const m = GHOST_MOTION[name];
  return Object.freeze({
    x0: Math.round(cx - halfW - m.left),
    y0: anchor - GHOST_HEIGHTS[name] - m.up,
    x1: Math.round(cx + halfW + m.right),
    y1: anchor + m.down,
  });
}

/** Each ghost's scaled image plus its largest motion. No label. */
export const GHOST_BOXES: Readonly<Record<GhostName, Box>> = Object.freeze({
  yakshi: ghostBox('yakshi'),
  odiyan: ghostBox('odiyan'),
  chathan: ghostBox('chathan'),
});

/** The two numbers of a Lean_In pose that change a ghost's box (haunted-story, Requirement 5). */
export interface LeanBoxPose {
  /** Share the box grows by, 0 at rest. */
  readonly growth: number;
  /** Share of the scene width the box moves toward the horizontal centre, 0 at rest. */
  readonly shiftFraction: number;
}

/**
 * A ghost's box while it leans in (haunted-story design, "Lean-in"). `restBox` is the resting
 * Ghost_Box. It grows about its bottom centre (the ghost's feet stay put) by `pose.growth`, then
 * moves toward the horizontal centre of the scene by `pose.shiftFraction` of the scene width,
 * never past the centre. Pure; a zero pose returns `restBox`'s numbers unchanged.
 */
export function leanGhostBox(ghost: GhostName, pose: LeanBoxPose, restBox: Box = GHOST_BOXES[ghost]): Box {
  const growth = Math.max(0, Number.isFinite(pose.growth) ? pose.growth : 0);
  const shift = Math.max(0, Number.isFinite(pose.shiftFraction) ? pose.shiftFraction : 0);
  const k = 1 + growth;
  const cx = (restBox.x0 + restBox.x1) / 2;
  const halfW = ((restBox.x1 - restBox.x0) / 2) * k;
  const height = (restBox.y1 - restBox.y0) * k;
  const centre = LOGICAL_WIDTH / 2;
  const toward = Math.sign(centre - cx);
  const moved = cx + toward * Math.min(shift * LOGICAL_WIDTH, Math.abs(centre - cx));
  return Object.freeze({
    x0: moved - halfW,
    y0: restBox.y1 - height,
    x1: moved + halfW,
    y1: restBox.y1,
  });
}

/** The breath lamp: centre x, bottom y and height of the image, and its width (359 by 935 scaled to 560 high). */
export const LAMP = Object.freeze({
  centreX: 1640,
  bottomY: 1020,
  height: 560,
  width: 215,
  /** Largest flame glow radius. */
  glowRadius: 140,
  box: Object.freeze({ x0: 1532, y0: 460, x1: 1748, y1: 1020 }) as Box,
});

/** Anything that maps a logical point to the viewport as `x * scale + offsetX`. */
export interface LogicalTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/** The result of `coverTransform`: the mapping plus what is cropped or left empty, in logical px. */
export interface CoverTransform extends LogicalTransform {
  /** Logical px cut from the top of the scene (0 to TOP_CROP_MAX while the window is wider than the house-fit). */
  readonly cropTop: number;
  /** Logical px cut from the bottom of the scene. */
  readonly cropBottom: number;
  /** Viewport px above the scene that the Sky_Fill shows (aspect below MIN_ASPECT). */
  readonly gapTop: number;
}

/** Narrow end of the supported aspect range: the house is shown whole from here up. */
export const MIN_ASPECT = 1.53;
/** Wide end of the supported aspect range (not a clamp: the transform keeps its rule beyond it). */
export const MAX_ASPECT = 2.25;
/** Most the scene may be cropped from the top, in logical px (the sun's highest point is y 120). */
export const TOP_CROP_MAX = 120;
/** Visible logical width at the narrow end of the range. */
export const HOUSE_VIEW_W = LOGICAL_HEIGHT * MIN_ASPECT;

/**
 * Bottom-anchored cover transform. At aspect MIN_ASPECT and wider the canvas
 * is scaled by max(W/1920, H/1080), centred horizontally, and the excess
 * height is cropped from the top first (at most 120 logical px) and then from
 * the bottom. Below MIN_ASPECT the house-fit scale W/1652.4 shows the house
 * whole and the gap above the scene is left to the Sky_Fill. Continuous at
 * MIN_ASPECT. Replaces `envelopeTransform` (haunted-ui-and-audio design).
 */
export function coverTransform(viewportW: number, viewportH: number): CoverTransform {
  if (!(viewportW > 0) || !(viewportH > 0) || !Number.isFinite(viewportW) || !Number.isFinite(viewportH)) {
    return { scale: 1, offsetX: 0, offsetY: 0, cropTop: 0, cropBottom: 0, gapTop: 0 };
  }
  const aspect = viewportW / viewportH;
  const scale =
    aspect >= MIN_ASPECT
      ? Math.max(viewportW / LOGICAL_WIDTH, viewportH / LOGICAL_HEIGHT)
      : viewportW / HOUSE_VIEW_W;
  const offsetX = (viewportW - LOGICAL_WIDTH * scale) / 2;
  const excess = LOGICAL_HEIGHT * scale - viewportH;
  if (excess >= 0) {
    const cropTopPx = Math.min(TOP_CROP_MAX * scale, excess);
    return {
      scale,
      offsetX,
      offsetY: 0 - cropTopPx,
      cropTop: cropTopPx / scale,
      cropBottom: (excess - cropTopPx) / scale,
      gapTop: 0,
    };
  }
  return { scale, offsetX, offsetY: viewportH - LOGICAL_HEIGHT * scale, cropTop: 0, cropBottom: 0, gapTop: -excess };
}

/** The canvas element's CSS position and size in px. */
export interface CanvasCss {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** CSS left, top, width and height for the canvas from a cover transform (Phaser runs with `Scale.NONE`). */
export function canvasCss(t: LogicalTransform): CanvasCss {
  return {
    left: t.offsetX,
    top: t.offsetY,
    width: LOGICAL_WIDTH * t.scale,
    height: LOGICAL_HEIGHT * t.scale,
  };
}

/** Maps a logical rectangle to viewport pixels with a cover transform. */
export function logicalToViewport(box: Box, t: LogicalTransform): Box {
  return {
    x0: box.x0 * t.scale + t.offsetX,
    y0: box.y0 * t.scale + t.offsetY,
    x1: box.x1 * t.scale + t.offsetX,
    y1: box.y1 * t.scale + t.offsetY,
  };
}

/** The part of the logical scene that shows in the window, clipped to the scene (the inverse of `logicalToViewport`). */
export function visibleRect(viewportW: number, viewportH: number): Box {
  const t = coverTransform(viewportW, viewportH);
  const clip = (n: number, max: number): number => Math.min(Math.max(n, 0), max);
  return {
    x0: clip(-t.offsetX / t.scale, LOGICAL_WIDTH),
    y0: clip(-t.offsetY / t.scale, LOGICAL_HEIGHT),
    x1: clip((viewportW - t.offsetX) / t.scale, LOGICAL_WIDTH),
    y1: clip((viewportH - t.offsetY) / t.scale, LOGICAL_HEIGHT),
  };
}

/** The Caption_Plaque size in logical px (design: Where the Caption is drawn). */
export const PLAQUE_W = 500;
export const PLAQUE_H = 148;
/** Gap kept between a plaque and the edge of the visible scene. */
export const PLAQUE_INSET = 16;
/** The Sun_Path column no plaque may enter: left of x0 or right of x1. */
export const PLAQUE_SUN_COLUMN = Object.freeze({ x0: 840, x1: 1080 });

/**
 * Where a ghost's Caption_Plaque goes: 500 by 148 centred on the ghost's box (where
 * the ghost was), clamped inside `visible` inset by 16 px, pushed out of x 840 to
 * 1080 to the ghost's own side, (when given) moved up so that it ends 16 px above `ceilingY`,
 * the top edge of the dawn Dock_Panel in logical px (haunted-story design, "Dawn layout"), and (when
 * given) pushed down out of `mute`, the Mute_Button in logical px. Pure.
 */
export function captionBox(ghost: GhostName, visible: Box, mute?: Box, ceilingY?: number): Box {
  const g = GHOST_BOXES[ghost];
  const cx = (g.x0 + g.x1) / 2;
  const cy = (g.y0 + g.y1) / 2;
  const minX = visible.x0 + PLAQUE_INSET;
  const maxX = visible.x1 - PLAQUE_INSET - PLAQUE_W;
  const minY = visible.y0 + PLAQUE_INSET;
  const maxY = visible.y1 - PLAQUE_INSET - PLAQUE_H;
  const clampX = (x: number): number => Math.max(Math.min(x, maxX), minX);
  let x0 = clampX(cx - PLAQUE_W / 2);
  let y0 = Math.max(Math.min(cy - PLAQUE_H / 2, maxY), minY);
  // At dawn the plaque stays above the dawn Dock_Panel: its bottom edge sits `ceilingY` less the inset at most.
  if (ceilingY !== undefined) y0 = Math.max(Math.min(y0, ceilingY - PLAQUE_INSET - PLAQUE_H), minY);
  if (x0 < PLAQUE_SUN_COLUMN.x1 && x0 + PLAQUE_W > PLAQUE_SUN_COLUMN.x0) {
    x0 = clampX(cx < LOGICAL_WIDTH / 2 ? PLAQUE_SUN_COLUMN.x0 - PLAQUE_W : PLAQUE_SUN_COLUMN.x1);
  }
  if (mute && x0 < mute.x1 && mute.x0 < x0 + PLAQUE_W && y0 < mute.y1 && mute.y0 < y0 + PLAQUE_H) {
    y0 = Math.min(mute.y1 + PLAQUE_INSET, maxY);
  }
  return { x0, y0, x1: x0 + PLAQUE_W, y1: y0 + PLAQUE_H };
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

/**
 * Sky_Fill: the top-row colours of the Full_Layers composited in order with
 * the layers' own opacities. The first colour is the base layer (night, always
 * opacity 1), so its alpha is ignored. Missing alphas count as 1, an empty
 * list gives SKY_NIGHT.
 */
export function blendSky(colours: readonly number[], alphas: readonly number[]): number {
  if (colours.length === 0) return SKY_NIGHT;
  let out = colours[0] as number;
  for (let i = 1; i < colours.length; i++) {
    const a = clamp01(alphas[i] ?? 1);
    const c = colours[i] as number;
    const ch = (shift: number): number => {
      const base = (out >> shift) & 0xff;
      const top = (c >> shift) & 0xff;
      return Math.round(base + (top - base) * a);
    };
    out = (ch(16) << 16) | (ch(8) << 8) | ch(0);
  }
  return out;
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
