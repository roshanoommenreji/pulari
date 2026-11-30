import type { MoveRender, RenderScreen, RenderState } from './renderState';
import {
  BEGIN_LABEL,
  BREATH_HEADLINE,
  BREATH_LINE,
  CALIBRATING_LINE,
  CAMERA_SETUP_HEADLINE,
  CAMERA_STARTING,
  CONTINUE_LABEL,
  DAWN_COME_BACK,
  DAWN_HEADLINE,
  FRAMING_HEADLINE,
  FRAMING_LINE,
  GENTLER_LABEL,
  GET_READY_LINE,
  INTRO_TEXTS,
  MODE_CHOICE_HEADLINE,
  NOTICE_BUTTON,
  NOTICE_HEADLINE,
  NOTICE_LINES,
  OFFER_HEADLINE,
  OFFER_SKIP_NOW,
  PLAY_WITH_CAMERA,
  PLAY_WITH_KEYBOARD,
  READY_LABEL,
  REST_WELL,
  SKIP_LABEL,
  STOP_LABEL,
  SUPPORT_TOGGLE_LABEL,
  TITLE_HEADLINE,
  breathLeftLabel,
  holdFillText,
  holdSrText,
  introCountdownLabel,
  keyboardOfferLine,
  movingOnLabel,
  repCountText,
  repSrText,
  sidePromptLine,
  sidedCountText,
  streakLine,
  targetLine,
} from './texts';

/**
 * The overlay view model (design: Render-State, View Model and Overlay
 * Screens). Pure: no DOM. The DOM layer copies this object and decides
 * nothing. Sizing and contrast tokens live in `src/ui/theme.ts`, not here.
 */

/** What a button asks the controller to do. */
export type UiAction =
  | 'acknowledge'
  | 'chooseCamera'
  | 'chooseKeyboard'
  | 'ready'
  | 'skip'
  | 'gentler'
  | 'toggleSupportAid'
  | 'continue'
  | 'stop'
  | 'begin';

export interface ButtonVm {
  /** Also the action the button dispatches. */
  readonly id: UiAction;
  readonly label: string;
  /** Toggle buttons only: Gentler on the intro, chair or wall. */
  readonly pressed: boolean;
  readonly emphasised: boolean;
}

export interface OverlayViewModel {
  readonly screen: RenderScreen;
  readonly headline: string;
  /** Body text lines, in order. */
  readonly lines: ReadonlyArray<string>;
  readonly buttons: ReadonlyArray<ButtonVm>;
  readonly countdown: { readonly label: string; readonly seconds: number } | undefined;
  readonly hint: string | undefined;
  readonly hud:
    | { readonly countText: string; readonly fillFraction: number; readonly srText: string }
    | undefined;
  /** True on every Move screen and in Breath. */
  readonly skipVisible: boolean;
  /** True on every Stop_Screen; the Stop button is in `buttons`. */
  readonly stopVisible: boolean;
}

const clamp01 = (n: number): number => (!Number.isFinite(n) || n <= 0 ? 0 : n >= 1 ? 1 : n);

function button(id: UiAction, label: string, flags: { pressed?: boolean; emphasised?: boolean } = {}): ButtonVm {
  return { id, label, pressed: flags.pressed === true, emphasised: flags.emphasised === true };
}

function hudFor(move: MoveRender): OverlayViewModel['hud'] {
  if (move.reps !== undefined) {
    return {
      countText: repCountText(move.reps.done, move.reps.target),
      fillFraction: clamp01(move.reps.target > 0 ? move.reps.done / move.reps.target : 0),
      srText: repSrText(move.reps.done, move.reps.target),
    };
  }
  if (move.hold !== undefined) {
    const { heldMs, targetMs } = move.hold;
    return {
      countText: holdFillText(heldMs, targetMs),
      fillFraction: clamp01(targetMs > 0 ? heldMs / targetMs : 0),
      srText: holdSrText(heldMs, targetMs),
    };
  }
  return undefined;
}

function moveLines(move: MoveRender): string[] {
  const lines: string[] = [];
  if (move.reps?.perSide !== undefined) {
    lines.push(sidedCountText(move.reps.perSide.left, move.reps.perSide.right));
  }
  if (move.side !== undefined) lines.push(sidePromptLine(move.side));
  return lines;
}

function moveScreen(render: RenderState, move: MoveRender): Omit<OverlayViewModel, 'screen' | 'hint' | 'skipVisible' | 'stopVisible'> {
  const support: ButtonVm[] = move.showSupportToggle
    ? [button('toggleSupportAid', SUPPORT_TOGGLE_LABEL, { pressed: render.supportAid })]
    : [];
  const skip = button('skip', SKIP_LABEL);

  switch (move.subState) {
    case 'intro': {
      const text = INTRO_TEXTS[move.moveId];
      return {
        headline: move.displayName,
        lines: [text.instruction, targetLine(move.moveId, render.gentler), text.gentler],
        buttons: [
          button('ready', READY_LABEL, { emphasised: true }),
          button('gentler', GENTLER_LABEL, { pressed: render.gentler }),
          ...support,
          skip,
        ],
        countdown:
          move.introCountdownS === undefined
            ? undefined
            : { label: introCountdownLabel(move.introCountdownS), seconds: move.introCountdownS },
        hud: undefined,
      };
    }
    case 'getReady':
    case 'recalibrating':
      return {
        headline: move.displayName,
        lines: [GET_READY_LINE],
        buttons: [...support, skip],
        countdown: undefined,
        hud: undefined,
      };
    case 'offer':
      return {
        headline: OFFER_HEADLINE,
        lines: [move.displayName, ...moveLines(move)],
        // Gentler is omitted once it is on (R10.19). "Skip now" is the Skip control here.
        buttons: [
          ...(render.gentler ? [] : [button('gentler', GENTLER_LABEL)]),
          ...support,
          button('skip', OFFER_SKIP_NOW),
        ],
        countdown:
          move.movingOnCountdownS === undefined
            ? undefined
            : { label: movingOnLabel(move.movingOnCountdownS), seconds: move.movingOnCountdownS },
        hud: hudFor(move),
      };
    case 'playing':
    case 'hinted':
      return {
        headline: move.displayName,
        lines: moveLines(move),
        buttons: [...support, skip],
        countdown: undefined,
        hud: hudFor(move),
      };
  }
}

function keyboardButton(emphasised = false): ButtonVm {
  return button('chooseKeyboard', PLAY_WITH_KEYBOARD, { emphasised });
}

type Body = Omit<OverlayViewModel, 'screen' | 'hint' | 'skipVisible' | 'stopVisible'>;

function body(render: RenderState): Body {
  const none = { countdown: undefined, hud: undefined } as const;
  switch (render.screen) {
    case 'title':
      return {
        headline: TITLE_HEADLINE,
        lines: render.stoppedNotice ? [REST_WELL] : [],
        buttons: [button('begin', BEGIN_LABEL, { emphasised: true })],
        ...none,
      };
    case 'notice':
      return {
        headline: NOTICE_HEADLINE,
        lines: NOTICE_LINES,
        buttons: [button('acknowledge', NOTICE_BUTTON, { emphasised: true })],
        ...none,
      };
    case 'modeChoice':
      return {
        headline: MODE_CHOICE_HEADLINE,
        lines: render.offerKeyboard === undefined ? [] : [keyboardOfferLine(render.offerKeyboard.reason)],
        buttons: [
          button('chooseCamera', PLAY_WITH_CAMERA),
          keyboardButton(render.offerKeyboard !== undefined),
        ],
        ...none,
      };
    case 'cameraSetup':
      return {
        headline: CAMERA_SETUP_HEADLINE,
        lines: [CAMERA_STARTING],
        buttons: [keyboardButton()],
        ...none,
      };
    case 'framing':
      return {
        headline: FRAMING_HEADLINE,
        lines: [FRAMING_LINE],
        buttons: [keyboardButton()],
        ...none,
      };
    case 'calibrating':
      return {
        headline: FRAMING_HEADLINE,
        lines: [CALIBRATING_LINE],
        buttons: [keyboardButton()],
        ...none,
      };
    case 'move':
      if (render.move === undefined) {
        return { headline: '', lines: [], buttons: [], ...none };
      }
      return moveScreen(render, render.move);
    case 'breath':
      return {
        headline: BREATH_HEADLINE,
        lines: [BREATH_LINE],
        buttons: [button('skip', SKIP_LABEL)],
        countdown:
          render.breath === undefined
            ? undefined
            : { label: breathLeftLabel(render.breath.remainingS), seconds: render.breath.remainingS },
        hud: undefined,
      };
    case 'dawn':
      return {
        headline: DAWN_HEADLINE,
        lines: [...(render.streak === undefined ? [] : [streakLine(render.streak.days)]), DAWN_COME_BACK],
        buttons: [button('continue', CONTINUE_LABEL, { emphasised: true })],
        ...none,
      };
  }
}

/** Pure: exactly one visible screen per RenderState. */
export function toViewModel(render: RenderState): OverlayViewModel {
  const base = body(render);
  const skipVisible = render.screen === 'move' || render.screen === 'breath';
  // Hints show on framing, calibrating and Move screens only (R5.2, R4.13).
  const hintAllowed =
    render.screen === 'framing' || render.screen === 'calibrating' || render.screen === 'move';
  return {
    screen: render.screen,
    ...base,
    buttons: render.stopVisible ? [...base.buttons, button('stop', STOP_LABEL)] : base.buttons,
    hint: hintAllowed ? render.hint?.text : undefined,
    skipVisible,
    stopVisible: render.stopVisible,
  };
}
