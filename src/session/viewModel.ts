import type { MoveId, Side } from '../detector';
import type { MoveRender, RenderScreen, RenderState } from './renderState';
import {
  BEGIN_LABEL,
  BREATH_HEADLINE,
  BREATH_LINE,
  CALIBRATING_LINE,
  CAMERA_LOADING_NOTE,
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
  MUTE_LABEL,
  UNMUTE_LABEL,
  NOTICE_BUTTON,
  NOTICE_HEADLINE,
  NOTICE_LINES,
  OFFER_HEADLINE,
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
  shortMoveName,
  sidePromptLine,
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
  | 'begin'
  /** The Mute_Button. Presentation only: the controller never maps it to a session input. */
  | 'toggleMute';

/** The icon-only Mute_Button, shown on every screen. Its state is passed in, not read from the session. */
export interface MuteButtonVm {
  readonly id: 'toggleMute';
  /** The accessible name: "Mute sound" while sound is on, "Unmute sound" while muted. */
  readonly label: string;
  readonly muted: boolean;
}

export interface ButtonVm {
  /** Also the action the button dispatches. */
  readonly id: UiAction;
  readonly label: string;
  /** Toggle buttons only: Gentler on the intro, chair or wall. */
  readonly pressed: boolean;
  readonly emphasised: boolean;
}

/**
 * How the overlay lays the screen out (design: Overlay layout, D66).
 * `compact`: a Compact_Step, drawn in the Compact_Band as two panels. `intro`:
 * the Intro_Card, drawn in the Intro_Card_Region. `card`: every other screen,
 * one centred card.
 */
export type OverlayLayout = 'card' | 'compact' | 'intro';

export interface OverlayViewModel {
  readonly screen: RenderScreen;
  readonly layout: OverlayLayout;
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
  /** Always present: the Mute_Button is on every screen. */
  readonly mute: MuteButtonVm;
  /**
   * Which still figure to draw beside the text (haunted-ui-and-audio,
   * Requirement 11). `calibration` on the calibrating screen and on a get-ready
   * or recalibrating step while the get-ready line shows; nothing otherwise.
   */
  readonly figure: 'calibration' | undefined;
  /**
   * Which move figure to draw (haunted-ui-and-audio Requirements 10.2, 10.3):
   * `full` in the Intro_Card, `compact` above the count of a playing, hinted
   * or offer step. `side` is the prompted side from the RenderState. The
   * overlay asks the figure source for the drawing; nothing is drawn here.
   */
  readonly moveFigure: MoveFigureVm | undefined;
}

export interface MoveFigureVm {
  readonly moveId: MoveId;
  readonly side: Side | undefined;
  readonly size: 'full' | 'compact';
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

/**
 * The one side line (Requirement 12, criterion 8): "Right side now (left 2,
 * right 1)" for a sided rep Move, "Right side now" for a sided hold, nothing
 * for a Move without sides.
 */
function sideLines(move: MoveRender): string[] {
  if (move.side === undefined) return [];
  const perSide = move.reps?.perSide;
  return [sidePromptLine(move.side, perSide === undefined ? undefined : { left: perSide.left, right: perSide.right })];
}

type Body = Omit<OverlayViewModel, 'screen' | 'layout' | 'hint' | 'skipVisible' | 'stopVisible' | 'mute' | 'figure' | 'moveFigure'>;

/** The move figure of a Move step: full in the intro, compact beside a count, none otherwise. */
function moveFigureFor(render: RenderState, hud: Body['hud']): MoveFigureVm | undefined {
  const move = render.move;
  if (render.screen !== 'move' || move === undefined) return undefined;
  const base = { moveId: move.moveId, side: move.side };
  if (move.subState === 'intro') return { ...base, size: 'full' };
  const counted = move.subState === 'playing' || move.subState === 'hinted' || move.subState === 'offer';
  return counted && hud !== undefined ? { ...base, size: 'compact' } : undefined;
}

function moveScreen(render: RenderState, move: MoveRender): Body {
  const hinted = render.hint !== undefined;
  const support: ButtonVm[] = move.showSupportToggle
    ? [button('toggleSupportAid', SUPPORT_TOGGLE_LABEL, { pressed: render.supportAid })]
    : [];
  const skip = button('skip', SKIP_LABEL);

  switch (move.subState) {
    case 'intro': {
      const text = INTRO_TEXTS[move.moveId];
      return {
        headline: move.displayName,
        // A hint replaces the gentler line; the Gentler button stays (R24.20).
        lines: [text.instruction, targetLine(move.moveId, render.gentler), ...(hinted ? [] : [text.gentler])],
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
        // A hint replaces the name in the Left_Panel (Requirement 12, criterion 9).
        // A hint replaces the name and the get-ready line (R24.20).
        headline: hinted ? '' : shortMoveName(move.displayName),
        lines: hinted ? [] : [GET_READY_LINE],
        buttons: [...support, skip],
        countdown: undefined,
        hud: undefined,
      };
    case 'offer':
      return {
        // The offer shows "No rush.", the countdown and the buttons only: no name and no
        // side line (Requirement 10, criterion 8). The count and bar stay in the Right_Panel.
        // A hint (only the three allowed kinds reach the offer, R24.21) replaces "No rush.".
        headline: hinted ? '' : OFFER_HEADLINE,
        lines: [],
        // Gentler is omitted once it is on (R10.19) and while a hint shows, so the buttons
        // fit one row; the G key still works (R24.21).
        buttons: [...(render.gentler || hinted ? [] : [button('gentler', GENTLER_LABEL)]), ...support, skip],
        countdown:
          move.movingOnCountdownS === undefined
            ? undefined
            : { label: movingOnLabel(move.movingOnCountdownS), seconds: move.movingOnCountdownS },
        hud: hudFor(move),
      };
    case 'playing':
    case 'hinted':
      return {
        // A hint replaces the name and the side line (Requirement 12, criteria 8 and 9).
        headline: hinted ? '' : shortMoveName(move.displayName),
        lines: hinted ? [] : sideLines(move),
        buttons: [...support, skip],
        countdown: undefined,
        hud: hudFor(move),
      };
  }
}

function keyboardButton(emphasised = false): ButtonVm {
  return button('chooseKeyboard', PLAY_WITH_KEYBOARD, { emphasised });
}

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
        lines: [CAMERA_STARTING, CAMERA_LOADING_NOTE],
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

/**
 * Pure: exactly one visible screen per RenderState. `muted` is not session
 * state: the caller (the overlay) passes the sound's mute flag, default off.
 */
export function toViewModel(render: RenderState, muted = false): OverlayViewModel {
  const base = body(render);
  const skipVisible = render.screen === 'move' || render.screen === 'breath';
  // Hints show on framing, calibrating and Move screens only (R5.2, R4.13).
  const hintAllowed =
    render.screen === 'framing' || render.screen === 'calibrating' || render.screen === 'move';
  const layout: OverlayLayout =
    render.screen === 'move' && render.move !== undefined
      ? render.move.subState === 'intro'
        ? 'intro'
        : 'compact'
      : 'card';
  return {
    screen: render.screen,
    layout,
    ...base,
    buttons: render.stopVisible ? [...base.buttons, button('stop', STOP_LABEL)] : base.buttons,
    hint: hintAllowed ? render.hint?.text : undefined,
    skipVisible,
    stopVisible: render.stopVisible,
    moveFigure: moveFigureFor(render, base.hud),
    figure: base.lines.some((l) => l === CALIBRATING_LINE || l === GET_READY_LINE) ? 'calibration' : undefined,
    mute: { id: 'toggleMute', label: muted ? UNMUTE_LABEL : MUTE_LABEL, muted },
  };
}
