/**
 * Overlay theme tokens: pure data and pure functions, no DOM.
 * Sizes follow Requirement 24 (headline at least 64 px and body at least
 * 32 px at a viewport height of 1080 px, nothing under 22 px). Colours are
 * fixed pairs so a unit test can check a 7:1 contrast for each one (R24.4).
 * System font stack only, no font file (D52).
 */

export interface FluidSize {
  readonly minPx: number;
  /** Preferred size as a percentage of the viewport height (the `vh` unit). */
  readonly vh: number;
  readonly maxPx: number;
}

export const HEADLINE_SIZE: FluidSize = { minPx: 40, vh: 6, maxPx: 96 };
export const BODY_SIZE: FluidSize = { minPx: 22, vh: 3.2, maxPx: 48 };

/** Requirement 24 minimums. */
export const REFERENCE_VIEWPORT_HEIGHT_PX = 1080;
export const MIN_HEADLINE_AT_REFERENCE_PX = 64;
export const MIN_BODY_AT_REFERENCE_PX = 32;
export const MIN_TEXT_PX = 22;
export const MIN_CONTRAST_RATIO = 7;

/** Line length of the single centred column, in characters. */
export const COLUMN_CHARS = 40;

export const FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';

export const COLORS = {
  /** Opaque panel behind all text, so contrast never depends on the canvas. */
  panelBg: '#0d0b16',
  text: '#f7f1e3',
  countdownText: '#ffd98a',
  hintBg: '#3b1d5a',
  hintText: '#ffffff',
  buttonBg: '#2a2342',
  buttonText: '#f7f1e3',
  buttonBorder: '#f7f1e3',
  emphasisedBg: '#ffd98a',
  emphasisedText: '#1a1205',
  pressedBg: '#bfe8d4',
  pressedText: '#0d1a14',
  fillTrack: '#2a2342',
  fillBar: '#ffd98a',
  focusRing: '#7fd1ff',
} as const;

export interface TextPair {
  readonly name: string;
  readonly foreground: string;
  readonly background: string;
}

/** Every text colour with the background it is drawn on. */
export const TEXT_PAIRS: ReadonlyArray<TextPair> = [
  { name: 'headline and body', foreground: COLORS.text, background: COLORS.panelBg },
  { name: 'countdown', foreground: COLORS.countdownText, background: COLORS.panelBg },
  { name: 'hint', foreground: COLORS.hintText, background: COLORS.hintBg },
  { name: 'button', foreground: COLORS.buttonText, background: COLORS.buttonBg },
  { name: 'emphasised button', foreground: COLORS.emphasisedText, background: COLORS.emphasisedBg },
  { name: 'pressed button', foreground: COLORS.pressedText, background: COLORS.pressedBg },
];

const HEX_RE = /^#([0-9a-f]{6})$/i;
const BYTE_MAX = 255;
const HEX_RADIX = 16;
const LINEAR_CUTOFF = 0.04045;
const LINEAR_DIVISOR = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA_SCALE = 1.055;
const GAMMA = 2.4;
const WEIGHT_R = 0.2126;
const WEIGHT_G = 0.7152;
const WEIGHT_B = 0.0722;
const CONTRAST_OFFSET = 0.05;

function channelToLinear(byte: number): number {
  const c = byte / BYTE_MAX;
  return c <= LINEAR_CUTOFF ? c / LINEAR_DIVISOR : Math.pow((c + GAMMA_OFFSET) / GAMMA_SCALE, GAMMA);
}

/** WCAG relative luminance of a `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  const match = HEX_RE.exec(hex);
  if (match === null || match[1] === undefined) {
    throw new Error(`Not a #rrggbb colour: ${hex}`);
  }
  const n = parseInt(match[1], HEX_RADIX);
  const r = (n >> 16) & BYTE_MAX;
  const g = (n >> 8) & BYTE_MAX;
  const b = n & BYTE_MAX;
  return WEIGHT_R * channelToLinear(r) + WEIGHT_G * channelToLinear(g) + WEIGHT_B * channelToLinear(b);
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + CONTRAST_OFFSET) / (lo + CONTRAST_OFFSET);
}

/** The CSS `clamp()` value for a size token. */
export function clampCss(size: FluidSize): string {
  return `clamp(${size.minPx}px, ${size.vh}vh, ${size.maxPx}px)`;
}

const PERCENT = 100;

/** The pixel size a token resolves to at a given viewport height. */
export function sizeAtViewportHeight(size: FluidSize, viewportHeightPx: number): number {
  const preferred = (size.vh / PERCENT) * viewportHeightPx;
  return Math.min(size.maxPx, Math.max(size.minPx, preferred));
}
