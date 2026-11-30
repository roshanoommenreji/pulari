import { BODY_SIZE, COLORS, COLUMN_CHARS, FONT_STACK, HEADLINE_SIZE, clampCss } from './theme';

/** Class names shared by the stylesheet and the DOM layer. */
export const CLS = {
  root: 'pulari-overlay',
  column: 'pulari-column',
  headline: 'pulari-headline',
  line: 'pulari-line',
  countdown: 'pulari-countdown',
  hint: 'pulari-hint',
  hud: 'pulari-hud',
  hudFill: 'pulari-hud-fill',
  corner: 'pulari-corner',
  button: 'pulari-button',
  emphasised: 'is-emphasised',
  pressed: 'is-pressed',
  srOnly: 'pulari-sr-only',
} as const;

/**
 * The overlay stylesheet as text. The overlay is sized in viewport units, so
 * a window resize keeps it readable (D51). Text only uses the two clamp()
 * tokens, so nothing is under 22 px (R24.3). Pure: returns a string.
 */
export function overlayCss(): string {
  const body = clampCss(BODY_SIZE);
  const headline = clampCss(HEADLINE_SIZE);
  return `
.${CLS.root} {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  justify-content: center;
  align-items: center;
  box-sizing: border-box;
  padding: 3vh 3vw;
  font-family: ${FONT_STACK};
  font-size: ${body};
  line-height: 1.35;
  color: ${COLORS.text};
  pointer-events: none;
}
.${CLS.column} {
  box-sizing: border-box;
  width: min(${COLUMN_CHARS}ch, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 0.75em 1em;
  background: ${COLORS.panelBg};
  border-radius: 0.5em;
  text-align: center;
}
.${CLS.column}[hidden] { display: none; }
.${CLS.headline} {
  margin: 0 0 0.4em;
  font-size: ${headline};
  line-height: 1.15;
  font-weight: 700;
}
.${CLS.line} { margin: 0.4em 0; font-size: ${body}; }
.${CLS.countdown} {
  margin: 0.5em 0 0;
  font-size: ${body};
  font-weight: 700;
  color: ${COLORS.countdownText};
}
.${CLS.hint} {
  margin: 0.6em 0 0;
  padding: 0.4em 0.75em;
  font-size: ${body};
  background: ${COLORS.hintBg};
  color: ${COLORS.hintText};
  border-radius: 0.4em;
}
.${CLS.hint}:empty, .${CLS.countdown}:empty, .${CLS.hud}:empty { display: none; }
.${CLS.hud} { margin: 0.6em 0 0; font-size: ${body}; font-weight: 700; }
.${CLS.hudFill} {
  display: block;
  height: 0.5em;
  margin-top: 0.3em;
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
.${CLS.corner} {
  position: fixed;
  right: 3vw;
  bottom: 3vh;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.5em;
  max-width: 40vw;
  pointer-events: none;
}
.${CLS.button} {
  pointer-events: auto;
  min-height: 2.5em;
  padding: 0.4em 1em;
  font: inherit;
  font-size: ${body};
  font-weight: 700;
  color: ${COLORS.buttonText};
  background: ${COLORS.buttonBg};
  border: 0.1em solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
  cursor: pointer;
}
.${CLS.button}.${CLS.emphasised} { color: ${COLORS.emphasisedText}; background: ${COLORS.emphasisedBg}; }
.${CLS.button}.${CLS.pressed} { color: ${COLORS.pressedText}; background: ${COLORS.pressedBg}; }
.${CLS.button}:focus-visible { outline: 0.15em solid ${COLORS.focusRing}; outline-offset: 0.12em; }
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
