/**
 * Overlay theme tokens: pure data and pure functions, no DOM.
 * Colours are fixed pairs so a unit test can check a 7:1 contrast for each
 * one (R24.4). The type sizes and the layout live in `hudLayout.ts` (R24.1 to
 * R24.3, R24.10 to R24.12). System font stack only, no font file (D52).
 */

export const MIN_CONTRAST_RATIO = 7;

export const FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", ' +
  '"Nirmala UI", "Kartika", "Noto Sans Malayalam", "Malayalam Sangam MN", sans-serif';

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
  /** The Form_Meter: a pale lavender fill before the threshold, lamp gold past it. No red. */
  meterTrack: '#2a2342',
  meterFill: '#b7a6e6',
  meterGold: '#ffd98a',
  meterMarker: '#f7f1e3',
  /** The still calibration figure and its glow. Drawing only, no text on it. */
  figureLine: '#ffd98a',
  figureGlow: '#ffb347',
} as const;

/**
 * Carved-wood panel tokens (haunted-ui-and-audio Requirement 14, criteria 1
 * and 2). CSS only: gradients, a lamp-gold border and box-shadows, no image,
 * no font file. The panels stay opaque (decision R6: an opaque panel makes the
 * 7:1 check a plain colour-pair test, with no need to sample the brightest
 * scene pixel behind a see-through panel). The text is checked against
 * `lightest`, the lightest colour any gradient of the panel reaches.
 */
export const WOOD = {
  /** The darkest and the middle stop of the plank gradient. */
  dark: '#120b07',
  mid: '#1c110a',
  /** The lightest colour of every gradient layer of the panel. */
  lightest: '#2b1a10',
  /** The lamp-gold edge (a border, never text). */
  edge: '#e8b04a',
  edgeInner: '#7a5420',
} as const;

/** Every colour the carved-wood panel paints, for the contrast test. */
export const WOOD_STOPS: ReadonlyArray<string> = [WOOD.dark, WOOD.mid, WOOD.lightest];

/**
 * The panel's background layers: a plank grain of dark, see-through stripes
 * over a vertical gradient. The stripes only darken, so no pixel is lighter
 * than `WOOD.lightest`.
 */
export const WOOD_BACKGROUND =
  'repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0 2px, rgba(0, 0, 0, 0) 2px 9px), ' +
  `linear-gradient(180deg, ${WOOD.lightest} 0%, ${WOOD.mid} 45%, ${WOOD.dark} 100%)`;

/** The lamp-gold edge of every panel. */
export const WOOD_BORDER = `2px solid ${WOOD.edge}`;

/** The carved relief: an inner gold line, an inner dark edge and a soft drop shadow. */
export const WOOD_SHADOW =
  `inset 0 0 0 2px ${WOOD.edgeInner}, inset 0 0.4vh 0.8vh rgba(0, 0, 0, 0.55), 0 0.6vh 1.8vh rgba(0, 0, 0, 0.6)`;

export interface TextPair {
  readonly name: string;
  readonly foreground: string;
  readonly background: string;
}

/** Every text colour with the background it is drawn on. */
export const TEXT_PAIRS: ReadonlyArray<TextPair> = [
  { name: 'headline and body', foreground: COLORS.text, background: COLORS.panelBg },
  { name: 'countdown', foreground: COLORS.countdownText, background: COLORS.panelBg },
  { name: 'headline and body on wood', foreground: COLORS.text, background: WOOD.lightest },
  { name: 'countdown on wood', foreground: COLORS.countdownText, background: WOOD.lightest },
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
