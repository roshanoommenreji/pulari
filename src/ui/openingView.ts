import { SKIP_LABEL, STOP_LABEL } from '../session/texts';
import {
  BUTTON_MIN_HEIGHT_EM,
  MUTE_INSET_VH,
  OPENING_BUTTON_WIDTH_EM,
  OPENING_SUBTITLE_BOTTOM,
  OPENING_SUBTITLE_GAP,
  OPENING_SUBTITLE_MAX_PX,
  OPENING_SUBTITLE_TOP,
  OPENING_SUBTITLE_WIDTH_SHARE,
  PADDING_VH,
  cssClamp,
} from './hudLayout';
import type { OpeningView, OpeningViewHandlers } from './openingController';
import { CLS } from './overlayStyles';
import { COLORS, FONT_STACK, WOOD_BACKGROUND, WOOD_BORDER, WOOD_SHADOW } from './theme';

/**
 * The DOM half of the Story_Opening (haunted-story task 1.4): the Subtitle panel, the Skip button
 * and the Stop button. Not unit-tested (no DOM test environment); the geometry it draws is in
 * `hudLayout.ts` (`openingSubtitleRect`, `openingSkipRect`, `openingStopRect`) and is tested there.
 *
 * While it is mounted `body` carries `data-pulari-opening`, and one rule hides the overlay's text
 * zones, so the mode choice card that the session already shows does not appear under the story.
 * The Mute_Button keeps its own layer above this one and works as usual.
 */

export const OPENING_ATTR = 'data-pulari-opening';

const OPENING_CLS = {
  root: 'pulari-opening',
  subtitle: 'pulari-opening-subtitle',
  typed: 'pulari-opening-typed',
  rest: 'pulari-opening-rest',
  button: 'pulari-opening-button',
  skip: 'pulari-opening-skip',
  stop: 'pulari-opening-stop',
} as const;

/** The opening's stylesheet. Same numbers as the `hudLayout.ts` rects. Pure: returns a string. */
export function openingCss(): string {
  const body = cssClamp('body');
  const button = cssClamp('button');
  // The strip ends at 0.92 of the height, or one gap above the buttons when they reach higher.
  const buttonsTop = `calc(${MUTE_INSET_VH}vh + ${BUTTON_MIN_HEIGHT_EM} * ${button})`;
  const bottom = `max(${+((1 - OPENING_SUBTITLE_BOTTOM) * 100).toFixed(4)}vh, calc(${buttonsTop} + ${OPENING_SUBTITLE_GAP * 100}vh))`;
  return `
body[${OPENING_ATTR}] .${CLS.zone} { visibility: hidden !important; }
.${OPENING_CLS.root} {
  position: fixed;
  inset: 0;
  z-index: 10;
  box-sizing: border-box;
  font-family: ${FONT_STACK};
  line-height: 1.2;
  color: ${COLORS.text};
  pointer-events: none;
}
.${OPENING_CLS.subtitle} {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  top: ${OPENING_SUBTITLE_TOP * 100}vh;
  bottom: ${bottom};
  box-sizing: border-box;
  width: fit-content;
  max-width: min(${OPENING_SUBTITLE_WIDTH_SHARE * 100}vw, ${OPENING_SUBTITLE_MAX_PX}px);
  height: fit-content;
  max-height: calc(100vh - ${OPENING_SUBTITLE_TOP * 100}vh - ${bottom});
  overflow: hidden;
  margin: 0;
  padding: ${PADDING_VH}vh ${PADDING_VH}vh;
  font-size: ${body};
  text-align: center;
  overflow-wrap: anywhere;
  background: ${WOOD_BACKGROUND};
  border: ${WOOD_BORDER};
  border-radius: 0.4em;
  box-shadow: ${WOOD_SHADOW};
}
.${OPENING_CLS.rest} { visibility: hidden; }
.${OPENING_CLS.button} {
  position: fixed;
  bottom: ${MUTE_INSET_VH}vh;
  box-sizing: border-box;
  width: ${OPENING_BUTTON_WIDTH_EM}em;
  height: ${BUTTON_MIN_HEIGHT_EM}em;
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  font: inherit;
  font-size: ${button};
  line-height: 1.2;
  font-weight: 700;
  color: ${COLORS.buttonText};
  background: ${COLORS.buttonBg};
  border: 0.1em solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
  cursor: pointer;
}
.${OPENING_CLS.button}:focus-visible { outline: 0.15em solid ${COLORS.focusRing}; outline-offset: 0.12em; }
.${OPENING_CLS.skip} { right: ${MUTE_INSET_VH}vh; }
.${OPENING_CLS.stop} { left: ${MUTE_INSET_VH}vh; }
`;
}

/** Builds the opening's DOM inside `host` and returns the view the controller draws on. */
export function createOpeningView(
  host: HTMLElement,
  handlers: OpeningViewHandlers,
  doc: Document = document,
): OpeningView {
  const style = doc.createElement('style');
  style.textContent = openingCss();

  const root = doc.createElement('div');
  root.className = OPENING_CLS.root;

  const subtitle = doc.createElement('p');
  subtitle.className = OPENING_CLS.subtitle;
  // The typing is decoration for the eye. A screen reader gets the whole line once, from the live region.
  subtitle.setAttribute('aria-hidden', 'true');
  const typed = doc.createElement('span');
  typed.className = OPENING_CLS.typed;
  // The untyped rest is laid out but not seen, so the panel keeps the whole line's size while it types.
  const rest = doc.createElement('span');
  rest.className = OPENING_CLS.rest;
  subtitle.append(typed, rest);

  const live = doc.createElement('div');
  live.className = CLS.srOnly;
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');

  const makeButton = (cls: string, label: string, onClick: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = `${OPENING_CLS.button} ${cls}`;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  };
  const stop = makeButton(OPENING_CLS.stop, STOP_LABEL, handlers.onStop);
  const skip = makeButton(OPENING_CLS.skip, SKIP_LABEL, handlers.onSkip);

  root.append(subtitle, live, stop, skip);
  host.append(style, root);
  doc.body.setAttribute(OPENING_ATTR, '');

  let announced = '';
  let destroyed = false;
  return {
    setSubtitle(visible: string, full: string): void {
      if (destroyed) return;
      typed.textContent = visible;
      rest.textContent = full.slice(visible.length);
      if (full !== announced) {
        announced = full;
        live.textContent = full;
      }
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      doc.body.removeAttribute(OPENING_ATTR);
      root.remove();
      style.remove();
    },
  };
}
