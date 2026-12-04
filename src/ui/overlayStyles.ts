import {
  BLOCK_GAP_VH,
  BUTTON_MIN_HEIGHT_EM,
  CALIBRATION_FIGURE_VH,
  CARD,
  COMPACT_BAND,
  DOCK_INSET_BOTTOM_VH,
  DOCK_PANEL_BREATH_DAWN,
  DOCK_PANEL_DAWN,
  DOCK_PANEL_TITLE,
  FIGURE_GAP_VH,
  FIGURE_RESERVE,
  FILL_BAR_VH,
  INTRO_CARD_REGION,
  LEFT_PANEL_MAX,
  MUTE_INSET_VH,
  PADDING_VH,
  RIGHT_PANEL_MAX,
  cssClamp,
} from './hudLayout';
import {
  PORTRAIT_INNER_GAP_EM,
  PORTRAIT_LABEL_PX,
  PORTRAIT_OUTER_GAP_EM,
  PORTRAIT_ROW_PX,
} from './dawnPortraits';
import { INTRO_LIMB_VH } from './figureSvg';
import { LINE_HEIGHT_EM } from './layoutEstimate';
import { COLORS, FONT_STACK, WOOD_BACKGROUND, WOOD_BORDER, WOOD_SHADOW } from './theme';

/** Class names shared by the stylesheet and the DOM layer. */
export const CLS = {
  root: 'pulari-overlay',
  zone: 'pulari-zone',
  headline: 'pulari-headline',
  line: 'pulari-line',
  lines: 'pulari-lines',
  row: 'pulari-row',
  countdown: 'pulari-countdown',
  hint: 'pulari-hint',
  hud: 'pulari-hud',
  hudText: 'pulari-hud-text',
  hudFill: 'pulari-hud-fill',
  meter: 'pulari-meter',
  meterTrack: 'pulari-meter-track',
  meterFill: 'pulari-meter-fill',
  meterMarker: 'pulari-meter-marker',
  meterWord: 'pulari-meter-word',
  isGold: 'is-gold',
  buttons: 'pulari-buttons',
  button: 'pulari-button',
  emphasised: 'is-emphasised',
  pressed: 'is-pressed',
  srOnly: 'pulari-sr-only',
  mute: 'pulari-mute',
  muteIcon: 'pulari-mute-icon',
  isMuted: 'is-muted',
  isCard: 'is-card',
  isCompact: 'is-compact',
  isIntro: 'is-intro',
  isDock: 'is-dock',
  dockTitle: 'is-dock-title',
  dockDawn: 'is-dock-dawn',
  malayalam: 'pulari-malayalam',
  col: 'pulari-col',
  figure: 'pulari-figure',
  hasFigure: 'has-figure',
  figureOnly: 'has-figure-only',
  introBody: 'pulari-intro-body',
  introCol: 'pulari-intro-col',
  figureSlot: 'pulari-figure-slot',
  figureReserve: 'pulari-figure-reserve',
  moveFigure: 'pulari-move-figure',
  portraits: 'pulari-portraits',
  portrait: 'pulari-portrait',
  portraitShape: 'pulari-portrait-shape',
  portraitLabel: 'pulari-portrait-label',
  isEscaped: 'is-escaped',
} as const;

/**
 * Set on the overlay's host element while the Mirror_View is in Large_Mode (design D13). The
 * stylesheet then anchors the text of that screen to the top of the viewport, so the mirror box in
 * the strip under the scene never sits under text. Layout only; the text itself does not change.
 */
export const MIRROR_LARGE_ATTR = 'data-pulari-mirror';
export const MIRROR_LARGE_VALUE = 'large';

const PERCENT = 100;

/** The longest the meter fill takes to move, in ms (design D15; Requirement 4.7 allows 150 ms). */
export const METER_TRANSITION_MS = 100;

/**
 * The Form_Meter's rules (design D15): a thin track, a marker, a fill that turns gold past the
 * marker, and a status word. No red, no animation, no pulsing (Flash_Rule). The fill's width
 * eases for at most `METER_TRANSITION_MS`, and not at all under reduced motion. The text keeps the
 * body size (the 32 px floor).
 */
export function meterCss(): string {
  const body = cssClamp('body');
  return `
.${CLS.meter} { display: flex; flex-direction: column; gap: ${BLOCK_GAP_VH}vh; min-width: 0; }
.${CLS.meter}:empty { display: none; }
.${CLS.meterTrack} {
  position: relative;
  display: block;
  height: ${FILL_BAR_VH}vh;
  border-radius: 0.25em;
  background: ${COLORS.meterTrack};
  overflow: hidden;
}
.${CLS.meterFill} {
  display: block;
  height: 100%;
  width: 0;
  background: ${COLORS.meterFill};
  transition: width ${METER_TRANSITION_MS}ms linear;
}
.${CLS.meterFill}.${CLS.isGold} { background: ${COLORS.meterGold}; }
.${CLS.meterMarker} {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0.2vh;
  background: ${COLORS.meterMarker};
}
.${CLS.meterWord} { margin: 0; min-width: 0; font-size: ${body}; color: ${COLORS.text}; overflow-wrap: anywhere; }
.${CLS.meterWord}.${CLS.isGold} { color: ${COLORS.meterGold}; }
@media (prefers-reduced-motion: reduce) {
  .${CLS.meterFill} { transition: none; }
}
`;
}

/**
 * The Ghost_Portraits row of the dawn Dock_Panel (haunted-story R6.4): a shape and its label side by side,
 * one line high, at the smallest text size. A banished ghost's shape is a gold outline with a soft fill; an
 * escaped ghost's shape is a pale lavender dashed outline. The label carries the meaning. No red, no motion.
 */
export function portraitsCss(): string {
  const em = PORTRAIT_LABEL_PX;
  // A fixed size written as a clamp: the label stays at the 32 px floor, which is what `portraitsFit` measures.
  const size = `clamp(${em}px, ${em}px, ${em}px)`;
  return `
.${CLS.portraits} {
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  align-items: center;
  gap: ${PORTRAIT_OUTER_GAP_EM * em}px;
  min-width: 0;
  font-size: ${size};
  line-height: ${LINE_HEIGHT_EM};
}
.${CLS.portrait} { display: flex; align-items: center; gap: ${PORTRAIT_INNER_GAP_EM * em}px; min-width: 0; }
.${CLS.portraitShape} {
  flex: 0 0 auto;
  width: ${PORTRAIT_ROW_PX}px;
  height: ${PORTRAIT_ROW_PX}px;
  fill: ${COLORS.countdownText};
  fill-opacity: 0.3;
  stroke: ${COLORS.countdownText};
  stroke-width: 1.5;
}
.${CLS.portraitShape}.${CLS.isEscaped} {
  fill: none;
  stroke: ${COLORS.meterFill};
  stroke-dasharray: 3 2;
}
.${CLS.portraitLabel} { font-size: ${size}; color: ${COLORS.text}; white-space: nowrap; }
`;
}

/** A number of vw or vh as a short CSS value. */
function units(value: number, unit: 'vw' | 'vh'): string {
  return `${+value.toFixed(4)}${unit}`;
}

/**
 * The overlay stylesheet as text. Sizes are viewport units and `clamp()`
 * tokens from `hudLayout.ts`, so a window resize keeps the overlay readable
 * (D51). A Compact_Step is drawn as two panels anchored to the bottom corners
 * of the Compact_Band, the Intro_Card as one full-width card anchored to the
 * bottom, and every other screen as one centred card (D66, D73). Every panel
 * and card wraps long words (`overflow-wrap: anywhere`) and never widens, and
 * is only as big as its text. Pure: returns a string.
 */
export function overlayCss(): string {
  const body = cssClamp('body');
  const headline = cssClamp('headline');
  const moveHeadline = cssClamp('moveHeadline');
  const button = cssClamp('button');
  const count = cssClamp('count');
  // Large_Mode: the top-anchored panels keep clear of the corner buttons (Camera view on the left,
  // Mute on the right): the button's inset, its 1.9em side at the button size, and one block gap.
  const corner = `calc(${MUTE_INSET_VH}vh + ${BUTTON_MIN_HEIGHT_EM} * ${button} + ${BLOCK_GAP_VH}vh)`;

  const bandWidthVw = (COMPACT_BAND.x1 - COMPACT_BAND.x0) * PERCENT;
  const bandHeightVh = (COMPACT_BAND.y1 - COMPACT_BAND.y0) * PERCENT;
  const bandInsetBottomVh = (1 - COMPACT_BAND.y1) * PERCENT;
  const bandInsetSideVw = COMPACT_BAND.x0 * PERCENT;
  const introHeightVh = (INTRO_CARD_REGION.y1 - INTRO_CARD_REGION.y0) * PERCENT;
  const introWidthVw = (INTRO_CARD_REGION.x1 - INTRO_CARD_REGION.x0) * PERCENT;

  return `
.${CLS.root} {
  position: fixed;
  inset: 0;
  z-index: 10;
  box-sizing: border-box;
  font-family: ${FONT_STACK};
  font-size: ${body};
  line-height: 1.2;
  color: ${COLORS.text};
  pointer-events: none;
}
.${CLS.zone} {
  position: fixed;
  box-sizing: border-box;
  min-width: 0;
  width: fit-content;
  display: flex;
  flex-direction: column;
  gap: ${BLOCK_GAP_VH}vh;
  padding: ${PADDING_VH}vh;
  overflow-x: hidden;
  overflow-y: auto;
  overflow-wrap: anywhere;
  background-color: ${COLORS.panelBg};
  background-image: ${WOOD_BACKGROUND};
  border: ${WOOD_BORDER};
  box-shadow: ${WOOD_SHADOW};
  border-radius: 0.4em;
  text-align: left;
}
.${CLS.zone}[hidden] { display: none; }
.${CLS.root}.${CLS.isCard} .${CLS.zone}[data-region="card"] {
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  max-width: ${CARD.maxWidthVw}vw;
  max-height: ${CARD.maxHeightVh}vh;
  text-align: center;
  align-items: center;
}
[${MIRROR_LARGE_ATTR}="${MIRROR_LARGE_VALUE}"] .${CLS.root}.${CLS.isCard} .${CLS.zone}[data-region="card"] {
  top: ${PADDING_VH}vh;
  transform: translateX(-50%);
}
[${MIRROR_LARGE_ATTR}="${MIRROR_LARGE_VALUE}"] .${CLS.root}.${CLS.isCompact} .${CLS.zone}[data-region="left"] {
  top: ${PADDING_VH}vh;
  bottom: auto;
  left: max(${units(bandInsetSideVw, 'vw')}, ${corner});
}
[${MIRROR_LARGE_ATTR}="${MIRROR_LARGE_VALUE}"] .${CLS.root}.${CLS.isCompact} .${CLS.zone}[data-region="right"]:not(.${CLS.figureOnly}) {
  top: ${PADDING_VH}vh;
  bottom: auto;
  right: max(${units(bandInsetSideVw, 'vw')}, ${corner});
}
.${CLS.root}.${CLS.isDock} .${CLS.zone}[data-region="dock"] {
  left: 50%;
  bottom: ${DOCK_INSET_BOTTOM_VH}vh;
  transform: translateX(-50%);
  max-width: ${DOCK_PANEL_BREATH_DAWN.maxWidthVw}vw;
  max-height: ${DOCK_PANEL_BREATH_DAWN.maxHeightVh}vh;
  text-align: center;
  align-items: center;
}
.${CLS.root}.${CLS.isDock}.${CLS.dockDawn} .${CLS.zone}[data-region="dock"] {
  max-width: ${DOCK_PANEL_DAWN.maxWidthVw}vw;
  max-height: ${DOCK_PANEL_DAWN.maxHeightVh}vh;
}
.${CLS.root}.${CLS.isDock}.${CLS.dockTitle} .${CLS.zone}[data-region="dock"] {
  max-width: ${DOCK_PANEL_TITLE.maxWidthVw}vw;
  max-height: ${DOCK_PANEL_TITLE.maxHeightVh}vh;
}
.${CLS.root}.${CLS.isCompact} .${CLS.zone}[data-region="left"] {
  left: ${units(bandInsetSideVw, 'vw')};
  bottom: ${units(bandInsetBottomVh, 'vh')};
  max-width: ${units(LEFT_PANEL_MAX * bandWidthVw, 'vw')};
  max-height: ${units(bandHeightVh, 'vh')};
}
.${CLS.root}.${CLS.isCompact} .${CLS.zone}[data-region="right"] {
  right: ${units(bandInsetSideVw, 'vw')};
  bottom: ${units(bandInsetBottomVh, 'vh')};
  max-width: ${units(RIGHT_PANEL_MAX * bandWidthVw, 'vw')};
  max-height: ${units(bandHeightVh, 'vh')};
}
.${CLS.root}.${CLS.isIntro} .${CLS.zone}[data-region="intro"] {
  left: ${units(INTRO_CARD_REGION.x0 * PERCENT, 'vw')};
  bottom: ${units((1 - INTRO_CARD_REGION.y1) * PERCENT, 'vh')};
  width: ${units(introWidthVw, 'vw')};
  max-height: ${units(introHeightVh, 'vh')};
}
.${CLS.headline} {
  margin: 0;
  min-width: 0;
  font-size: ${headline};
  line-height: 1.2;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.${CLS.root}.${CLS.isCompact} .${CLS.headline},
.${CLS.root}.${CLS.isIntro} .${CLS.headline} { font-size: ${moveHeadline}; }
.${CLS.lines} { display: flex; flex-direction: column; gap: ${BLOCK_GAP_VH}vh; min-width: 0; }
.${CLS.lines}:empty { display: none; }
.${CLS.root}.${CLS.isIntro} .${CLS.lines} { max-width: ${+((1 - FIGURE_RESERVE) * PERCENT).toFixed(4)}%; }
.${CLS.line} { margin: 0; min-width: 0; font-size: ${body}; overflow-wrap: anywhere; }
.${CLS.line}.${CLS.malayalam} { color: ${COLORS.countdownText}; }
.${CLS.row} {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: ${BLOCK_GAP_VH}vh;
  min-width: 0;
}
.${CLS.row}:empty { display: none; }
.${CLS.root}.${CLS.isIntro} .${CLS.row} { justify-content: flex-start; column-gap: 2em; max-width: ${+((1 - FIGURE_RESERVE) * PERCENT).toFixed(4)}%; }
.${CLS.countdown} {
  margin: 0;
  min-width: 0;
  font-size: ${body};
  color: ${COLORS.countdownText};
  overflow-wrap: anywhere;
}
.${CLS.hint} {
  margin: 0;
  min-width: 0;
  padding: 0.4em 0.75em;
  font-size: ${body};
  background: ${COLORS.hintBg};
  color: ${COLORS.hintText};
  border-radius: 0.4em;
  overflow-wrap: anywhere;
}
.${CLS.hint}:empty, .${CLS.countdown}:empty, .${CLS.hud}:empty { display: none; }
.${CLS.hud} { display: flex; flex-direction: column; gap: ${BLOCK_GAP_VH}vh; min-width: 0; }
.${CLS.hudText} {
  font-size: ${count};
  line-height: 1.2;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.${CLS.hudFill} {
  display: block;
  height: ${FILL_BAR_VH}vh;
  border-radius: 0.25em;
  background: ${COLORS.fillTrack};
  overflow: hidden;
}
.${CLS.hudFill} > span {
  display: block;
  height: 100%;
  width: 0;
  background: ${COLORS.fillBar};
}
${meterCss()}
${portraitsCss()}
.${CLS.buttons} {
  display: flex;
  flex-wrap: wrap;
  gap: ${BLOCK_GAP_VH}vh;
  min-width: 0;
  pointer-events: none;
}
.${CLS.root}.${CLS.isCard} .${CLS.buttons} { justify-content: center; }
.${CLS.root}.${CLS.isDock} .${CLS.buttons} { justify-content: center; }
.${CLS.buttons}:empty { display: none; }
.${CLS.button} {
  pointer-events: auto;
  box-sizing: border-box;
  max-width: 100%;
  min-height: ${BUTTON_MIN_HEIGHT_EM}em;
  padding: 0.25em 0.8em;
  font: inherit;
  font-size: ${button};
  line-height: 1.2;
  font-weight: 700;
  color: ${COLORS.buttonText};
  background: ${COLORS.buttonBg};
  border: 0.1em solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.${CLS.button}.${CLS.emphasised} { color: ${COLORS.emphasisedText}; background: ${COLORS.emphasisedBg}; }
.${CLS.button}.${CLS.pressed} { color: ${COLORS.pressedText}; background: ${COLORS.pressedBg}; }
.${CLS.button}:focus-visible { outline: 0.15em solid ${COLORS.focusRing}; outline-offset: 0.12em; }
.${CLS.mute} {
  position: fixed;
  top: ${MUTE_INSET_VH}vh;
  right: ${MUTE_INSET_VH}vh;
  z-index: 11;
  pointer-events: auto;
  box-sizing: border-box;
  width: ${BUTTON_MIN_HEIGHT_EM}em;
  height: ${BUTTON_MIN_HEIGHT_EM}em;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font: inherit;
  font-size: ${button};
  color: ${COLORS.buttonText};
  background: ${COLORS.buttonBg};
  border: 0.1em solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
  cursor: pointer;
}
.${CLS.mute}:focus-visible { outline: 0.15em solid ${COLORS.focusRing}; outline-offset: 0.12em; }
.${CLS.muteIcon} {
  position: relative;
  display: block;
  width: 1em;
  height: 1em;
  pointer-events: none;
}
.${CLS.muteIcon}::before {
  content: "";
  position: absolute;
  left: 0.12em;
  top: 0.2em;
  width: 0.5em;
  height: 0.6em;
  background: currentColor;
  clip-path: polygon(0 28%, 38% 28%, 100% 0, 100% 100%, 38% 72%, 0 72%);
}
.${CLS.muteIcon}::after {
  content: "";
  position: absolute;
  left: 0.55em;
  top: 0.28em;
  width: 0.24em;
  height: 0.44em;
  box-sizing: border-box;
  border: 0.09em solid currentColor;
  border-left: 0;
  border-radius: 0 100% 100% 0;
}
.${CLS.muteIcon}.${CLS.isMuted}::after {
  left: 0.46em;
  top: 0.04em;
  width: 0.09em;
  height: 0.92em;
  border: 0;
  border-radius: 0;
  background: currentColor;
  transform: rotate(45deg);
}
.${CLS.col} {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  align-items: center;
  gap: ${BLOCK_GAP_VH}vh;
  min-width: 0;
}
.${CLS.root}.${CLS.isCard} .${CLS.zone}.${CLS.hasFigure} {
  flex-direction: row;
  align-items: center;
  gap: ${FIGURE_GAP_VH}vh;
}
.${CLS.figure} {
  flex: 0 0 auto;
  align-self: center;
  height: ${CALIBRATION_FIGURE_VH}vh;
  width: auto;
  stroke: ${COLORS.figureLine};
  fill: ${COLORS.figureLine};
  stroke-linecap: round;
  filter: drop-shadow(0 0 0.6vh ${COLORS.figureGlow});
}
.${CLS.introBody} {
  display: flex;
  align-items: stretch;
  min-width: 0;
}
.${CLS.introCol} {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  gap: ${BLOCK_GAP_VH}vh;
  min-width: 0;
}
.${CLS.root}.${CLS.isIntro} .${CLS.introCol} .${CLS.lines} { max-width: none; }
.${CLS.figureSlot} {
  flex: 0 0 ${+(FIGURE_RESERVE * PERCENT).toFixed(4)}%;
  min-width: 0;
}
.${CLS.figureReserve} {
  position: absolute;
  top: ${PADDING_VH}vh;
  bottom: ${PADDING_VH}vh;
  right: ${PADDING_VH}vh;
  width: calc((100% - ${2 * PADDING_VH}vh) * ${FIGURE_RESERVE});
  pointer-events: none;
}
.${CLS.figureReserve} > .${CLS.moveFigure} {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.${CLS.moveFigure} {
  stroke: ${COLORS.figureLine};
  fill: ${COLORS.figureLine};
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 0.6vh ${COLORS.figureGlow}) drop-shadow(0 0 1.6vh ${COLORS.figureGlow});
}
.${CLS.moveFigure} line {
  vector-effect: non-scaling-stroke;
  stroke-width: ${INTRO_LIMB_VH}vh;
}
.${CLS.moveFigure} circle:last-child {
  fill: ${COLORS.figureLine};
  stroke: none;
}
@media (max-aspect-ratio: 1/1) {
  .${CLS.figure} { display: none; }
  .${CLS.zone}.${CLS.figureOnly} { display: none; }
}
.${CLS.srOnly} {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
`;
}
