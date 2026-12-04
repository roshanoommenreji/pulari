import { LUNGE_HINT, METER_ADJUST, METER_IN_POSITION } from '../session/texts';
import type { OverlayLayout, OverlayViewModel } from '../session/viewModel';

/**
 * Overlay layout and type scale as pure data (design: Accessibility and
 * Readability Rules, Overlay layout; D66, D67, D73, D75). No DOM. The
 * stylesheet takes its `clamp()` strings and region edges from here, and the
 * layout tests read the same constants, so the tests check what the player
 * gets.
 */

/** A rectangle in fractions of the viewport (0 to 1). */
export interface FractionRect {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** A rectangle in pixels. Same shape as `Box` in `src/game/assets/storyMath.ts`. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Where a Compact_Step draws (Requirement 24, criterion 11). */
export const COMPACT_BAND: FractionRect = Object.freeze({ x0: 0.02, x1: 0.98, y0: 0.6, y1: 0.98 });
/** The Left_Panel's largest share of the Compact_Band's inner width. */
export const LEFT_PANEL_MAX = 0.64;
/** The Right_Panel's largest share of the Compact_Band's inner width. */
export const RIGHT_PANEL_MAX = 0.34;
/**
 * The Compact_Band has no horizontal padding of its own: the panels carry the
 * padding, so the band's inner width is its width (design: Overlay layout).
 */
export const BAND_PADDING_X_VH = 0;
/**
 * Where the Intro_Card draws (Requirement 24, criterion 12). `y0` is the
 * highest the card may reach; the card is anchored to the bottom and only as
 * tall as its text.
 */
export const INTRO_CARD_REGION: FractionRect = Object.freeze({ x0: 0.02, x1: 0.98, y0: 0.18, y1: 0.98 });
/** The right share of the Intro_Card's inner width kept free beside the instruction and the gentler line. */
export const FIGURE_RESERVE = 0.26;
/**
 * The calibration figure's height, in vh (Requirement 11). It sits to the
 * right of the text in the centred card, or alone in the Right_Panel of a
 * get-ready step. It is shorter than the shortest card and than the band's
 * inner height, so it never makes either taller. Its width is about 0.3 of
 * its height. Below a square viewport it is hidden (`overlayStyles.ts`); the
 * text never shrinks or moves for it.
 */
export const CALIBRATION_FIGURE_VH = 24;
// A Compact_Step carries no move figure (haunted-ui-and-audio Requirement 10.3): the Left_Panel
// and the Right_Panel hold text and the count only.
/** The gap between the text column and the calibration figure in the card, in vh. */
export const FIGURE_GAP_VH = 2;

/** The centred card of every screen that is not a Move step (Requirement 24, criterion 6). */
export const CARD = Object.freeze({ maxWidthVw: 80, maxHeightVh: 96 });

/**
 * The Dock_Panel (haunted-ui-and-audio Requirement 14, criteria 4 to 6): the
 * bottom-centred, text-hugging panel of the title, breath and dawn screens.
 * It is only as big as its text and at most this wide and tall. Breath and
 * dawn share one limit; the title is a little larger.
 */
export type DockKind = 'title' | 'breath' | 'dawn';
export const DOCK_PANEL_TITLE = Object.freeze({ maxWidthVw: 60, maxHeightVh: 62 });
export const DOCK_PANEL_BREATH_DAWN = Object.freeze({ maxWidthVw: 50, maxHeightVh: 53 });
/**
 * The dawn Dock_Panel since haunted-story task 2.5: wider and taller than breath, because the Dawn_Result
 * sentence joins the headline, the streak line, "Come back tomorrow" and Continue at the fixed type sizes.
 * Layout only; no text is shrunk or dropped. Measured in the haunted-story design ("Dawn dock size").
 */
export const DOCK_PANEL_DAWN = Object.freeze({ maxWidthVw: 92, maxHeightVh: 58 });
/** The gap between the Dock_Panel and the bottom edge of the viewport, in vh. */
export const DOCK_INSET_BOTTOM_VH = 2;

/** The limits of a Dock_Panel kind. */
export function dockLimits(kind: DockKind): { readonly maxWidthVw: number; readonly maxHeightVh: number } {
  return kind === 'title' ? DOCK_PANEL_TITLE : kind === 'dawn' ? DOCK_PANEL_DAWN : DOCK_PANEL_BREATH_DAWN;
}

/** Padding inside a panel or card, and the gap between its blocks, in vh. */
export const PADDING_VH = 2;
export const BLOCK_GAP_VH = 1;
/** The height of the progress bar under the count, in vh. */
export const FILL_BAR_VH = 1.5;

export type TypeRole = 'headline' | 'moveHeadline' | 'body' | 'button' | 'count';

export interface FluidSize {
  readonly minPx: number;
  /** Preferred size as a percentage of the viewport height (the `vh` unit). */
  readonly vh: number;
  readonly maxPx: number;
  /** Bold text: the overflow estimate uses the wider bold glyph width. */
  readonly bold: boolean;
}

/** Requirement 24, criteria 1, 2, 10, 17 and 18. */
export const TYPE_SCALE: Readonly<Record<TypeRole, FluidSize>> = Object.freeze({
  headline: Object.freeze({ minPx: 56, vh: 9, maxPx: 140, bold: true }),
  moveHeadline: Object.freeze({ minPx: 44, vh: 7, maxPx: 110, bold: true }),
  body: Object.freeze({ minPx: 32, vh: 5, maxPx: 72, bold: false }),
  button: Object.freeze({ minPx: 32, vh: 3.5, maxPx: 54, bold: true }),
  count: Object.freeze({ minPx: 72, vh: 12, maxPx: 200, bold: true }),
});

/** No text is smaller than this at any viewport size (Requirement 24, criterion 3). */
export const MIN_TEXT_PX = 32;
/** Minimum button height in em (Requirement 24, criterion 18). */
export const BUTTON_MIN_HEIGHT_EM = 1.9;

const PERCENT = 100;

/** The pixel size a role resolves to at a viewport height. */
export function typePx(role: TypeRole, viewportH: number): number {
  const size = TYPE_SCALE[role];
  return Math.min(size.maxPx, Math.max(size.minPx, (size.vh / PERCENT) * viewportH));
}

/** The CSS `clamp()` value of a role. */
export function cssClamp(role: TypeRole): string {
  const size = TYPE_SCALE[role];
  return `clamp(${size.minPx}px, ${size.vh}vh, ${size.maxPx}px)`;
}

/** A fractional rectangle in pixels. */
export function toPixels(rect: FractionRect, viewportW: number, viewportH: number): Rect {
  return {
    x0: rect.x0 * viewportW,
    x1: rect.x1 * viewportW,
    y0: rect.y0 * viewportH,
    y1: rect.y1 * viewportH,
  };
}

/** The Compact_Band in pixels. */
export function compactBandRect(viewportW: number, viewportH: number): Rect {
  return toPixels(COMPACT_BAND, viewportW, viewportH);
}

/** The Intro_Card_Region in pixels (the card may reach its top edge at most). */
export function introRegionRect(viewportW: number, viewportH: number): Rect {
  return toPixels(INTRO_CARD_REGION, viewportW, viewportH);
}

/** The centred card's largest rectangle, in pixels. */
export function cardRect(viewportW: number, viewportH: number): Rect {
  const w = (CARD.maxWidthVw / PERCENT) * viewportW;
  const h = (CARD.maxHeightVh / PERCENT) * viewportH;
  return { x0: (viewportW - w) / 2, x1: (viewportW + w) / 2, y0: (viewportH - h) / 2, y1: (viewportH + h) / 2 };
}

/** The largest rectangle of a Dock_Panel, in pixels: bottom-centred, 2vh above the bottom edge. */
export function dockRect(kind: DockKind, viewportW: number, viewportH: number): Rect {
  const { maxWidthVw, maxHeightVh } = dockLimits(kind);
  const w = (maxWidthVw / PERCENT) * viewportW;
  const h = (maxHeightVh / PERCENT) * viewportH;
  const bottom = viewportH - (DOCK_INSET_BOTTOM_VH / PERCENT) * viewportH;
  return { x0: (viewportW - w) / 2, x1: (viewportW + w) / 2, y0: bottom - h, y1: bottom };
}

/** The gap between the Mute_Button and the top and right edges of the viewport, in vh. */
export const MUTE_INSET_VH = 2;

/**
 * The Mute_Button's box in viewport pixels (haunted-ui-and-audio Requirement
 * 13.6 and 14.7): a square of `BUTTON_MIN_HEIGHT_EM` at the button label size,
 * `MUTE_INSET_VH` from the top and right edges. The stylesheet takes the same
 * inset and the same size, so the tests check what the player gets.
 */
export function muteRect(viewportW: number, viewportH: number): Rect {
  const inset = (MUTE_INSET_VH / PERCENT) * viewportH;
  const side = BUTTON_MIN_HEIGHT_EM * typePx('button', viewportH);
  return { x0: viewportW - inset - side, x1: viewportW - inset, y0: inset, y1: inset + side };
}

/**
 * The Camera view button's box in viewport pixels (player-feedback design D3, D11): the same square
 * as the Mute_Button, `MUTE_INSET_VH` from the top and left edges, the mirror image of the Mute_Button.
 * Beside the Mute_Button, on its left or under it, the box would sit inside the centred card's widest
 * rectangle (80vw) or the Intro_Card_Region (from 18vh) at the smaller Fit_Sizes. The top-left corner is
 * clear of every tested region. The stylesheet takes the same numbers, so the tests check what the
 * player gets.
 */
export function cameraViewRect(viewportW: number, viewportH: number): Rect {
  const mute = muteRect(viewportW, viewportH);
  const inset = (MUTE_INSET_VH / PERCENT) * viewportH;
  const side = mute.x1 - mute.x0;
  return { x0: inset, x1: inset + side, y0: inset, y1: inset + side };
}

// ------------------------------------------------------------- Story opening

/** The Skip and Stop buttons of the opening: this wide (em at the button size) and `BUTTON_MIN_HEIGHT_EM` high. */
export const OPENING_BUTTON_WIDTH_EM = 4.5;
/** The widest the opening's Subtitle strip may be, in px, and its share of the viewport width. */
export const OPENING_SUBTITLE_MAX_PX = 1200;
export const OPENING_SUBTITLE_WIDTH_SHARE = 0.8;
/** The Subtitle strip's top edge, as a share of the viewport height. */
export const OPENING_SUBTITLE_TOP = 0.68;
/** The Subtitle strip's lowest bottom edge, as a share of the viewport height. */
export const OPENING_SUBTITLE_BOTTOM = 0.92;
/** The gap kept between the Subtitle strip and the buttons, as a share of the viewport height. */
export const OPENING_SUBTITLE_GAP = 0.01;

function openingButtonSize(viewportH: number): { readonly w: number; readonly h: number } {
  const px = typePx('button', viewportH);
  return { w: OPENING_BUTTON_WIDTH_EM * px, h: BUTTON_MIN_HEIGHT_EM * px };
}

/**
 * The opening's Skip button, bottom-right, `MUTE_INSET_VH` from the edges (haunted-story design S9).
 * The stylesheet takes the same numbers, so the tests check what the player gets.
 */
export function openingSkipRect(viewportW: number, viewportH: number): Rect {
  const inset = (MUTE_INSET_VH / PERCENT) * viewportH;
  const { w, h } = openingButtonSize(viewportH);
  return { x0: viewportW - inset - w, x1: viewportW - inset, y0: viewportH - inset - h, y1: viewportH - inset };
}

/** The opening's Stop button, bottom-left: the mirror image of the Skip button. */
export function openingStopRect(viewportW: number, viewportH: number): Rect {
  const inset = (MUTE_INSET_VH / PERCENT) * viewportH;
  const { w, h } = openingButtonSize(viewportH);
  void viewportW;
  return { x0: inset, x1: inset + w, y0: viewportH - inset - h, y1: viewportH - inset };
}

/**
 * The opening's Subtitle strip: centred, from 0.68 of the height down to 0.92, or to one gap above the
 * buttons when they reach higher (haunted-story design S9). Always below the resting ghosts.
 */
export function openingSubtitleRect(viewportW: number, viewportH: number): Rect {
  const w = Math.min(OPENING_SUBTITLE_WIDTH_SHARE * viewportW, OPENING_SUBTITLE_MAX_PX);
  const buttonsTop = Math.min(openingSkipRect(viewportW, viewportH).y0, openingStopRect(viewportW, viewportH).y0);
  return {
    x0: (viewportW - w) / 2,
    x1: (viewportW + w) / 2,
    y0: OPENING_SUBTITLE_TOP * viewportH,
    y1: Math.min(OPENING_SUBTITLE_BOTTOM * viewportH, buttonsTop - OPENING_SUBTITLE_GAP * viewportH),
  };
}

/** The Compact_Band's inner width in pixels: its width minus its horizontal padding. */
export function bandInnerWidth(viewportW: number, viewportH: number): number {
  const band = compactBandRect(viewportW, viewportH);
  return band.x1 - band.x0 - 2 * ((BAND_PADDING_X_VH / PERCENT) * viewportH);
}

/** The widest a Compact_Step panel may be, in pixels (64% or 34% of the band's inner width). */
export function panelMaxWidth(region: 'left' | 'right', viewportW: number, viewportH: number): number {
  return (region === 'left' ? LEFT_PANEL_MAX : RIGHT_PANEL_MAX) * bandInnerWidth(viewportW, viewportH);
}

// ------------------------------------------------------------- Regions

/** The parts of the overlay. Which region holds which part depends on the layout. */
export const PARTS = ['headline', 'linesMain', 'targetRow', 'linesExtra', 'hud', 'meter', 'countdown', 'hint', 'buttons'] as const;
export type Part = (typeof PARTS)[number];
/**
 * `card`: the centred card. `left`, `right`: the two Compact_Step panels.
 * `intro`: the Intro_Card. `dock`: the Dock_Panel of the title, breath and
 * dawn screens.
 */
export type Region = 'card' | 'left' | 'right' | 'intro' | 'dock';

/**
 * The layouts the stylesheet knows: the view model's three, plus `dock`. The
 * view model does not produce `dock` yet; the overlay controller picks it for
 * the title, breath and dawn screens (task 4.5), so `src/session` is unchanged.
 */
export type HudLayout = OverlayLayout | 'dock';

/** The regions of a layout, in the order they are drawn. */
export function regionsOf(layout: HudLayout): ReadonlyArray<Region> {
  switch (layout) {
    case 'card':
      return ['card'];
    case 'dock':
      return ['dock'];
    case 'compact':
      return ['left', 'right'];
    case 'intro':
      return ['intro'];
  }
}

/**
 * The parts each region holds, in drawing order. Compact_Step: the Left_Panel
 * holds the name, the side line (or the hint in their place), the countdown
 * and the buttons; the Right_Panel holds the count and the bar. Intro_Card:
 * the name, the instruction, the target row (target line and countdown), the
 * gentler line and the buttons. Other screens: the one card.
 */
export function partsOf(layout: HudLayout, region: Region): ReadonlyArray<Part> {
  switch (layout) {
    case 'dock':
      return region === 'dock' ? ['headline', 'linesMain', 'hud', 'countdown', 'hint', 'buttons'] : [];
    case 'card':
      return region === 'card' ? ['headline', 'linesMain', 'hud', 'countdown', 'hint', 'buttons'] : [];
    case 'compact':
      if (region === 'left') return ['headline', 'linesMain', 'countdown', 'hint', 'buttons'];
      return region === 'right' ? ['hud', 'meter'] : [];
    case 'intro':
      return region === 'intro' ? ['headline', 'linesMain', 'targetRow', 'linesExtra', 'hint', 'buttons'] : [];
  }
}

/** The lines of an Intro_Card: the instruction, the target line and the gentler line, in this order. */
export interface IntroLines {
  readonly instruction: ReadonlyArray<string>;
  readonly target: ReadonlyArray<string>;
  readonly gentler: ReadonlyArray<string>;
}

export function splitIntroLines(lines: ReadonlyArray<string>): IntroLines {
  return { instruction: lines.slice(0, 1), target: lines.slice(1, 2), gentler: lines.slice(2) };
}

/** One block of text in a region. */
export type TextBlock =
  | { readonly kind: 'headline'; readonly text: string }
  | { readonly kind: 'line'; readonly text: string; readonly reserve: boolean }
  | { readonly kind: 'count'; readonly text: string }
  | { readonly kind: 'countdown'; readonly text: string }
  | { readonly kind: 'hint'; readonly text: string }
  /** The Intro_Card's target line with the countdown on the same row. */
  | { readonly kind: 'row'; readonly texts: ReadonlyArray<string> }
  /** The Form_Meter's thin track (rep moves), `FILL_BAR_VH` high. It carries no text. */
  | { readonly kind: 'meterBar' };

/**
 * What the Form_Meter draws under the count of the Right_Panel, as plain data for the layout:
 * whether a rep bar shows and the plain lines under it (the hold word, the Lunge_Hint).
 * The overlay draws the same things from `meterPlan` and `setLungeHint`.
 */
export interface MeterSpace {
  readonly bar: boolean;
  readonly lines: ReadonlyArray<string>;
}

/**
 * The widest the meter can be for a move: a rep move has the bar and, for the lunge, the Lunge_Hint
 * line; a hold move has the longer of its two words. Layout checks use this worst case so the panel
 * and the Mirror_View keep the same size while the meter changes.
 */
export function meterSpaceFor(kind: 'reps' | 'hold', lungeHint: boolean): MeterSpace {
  if (kind === 'hold') return { bar: false, lines: [METER_IN_POSITION.length >= METER_ADJUST.length ? METER_IN_POSITION : METER_ADJUST] };
  return { bar: true, lines: lungeHint ? [LUNGE_HINT] : [] };
}

export interface RegionPlan {
  readonly region: Region;
  readonly blocks: ReadonlyArray<TextBlock>;
  /** Button labels, drawn after the blocks. */
  readonly buttons: ReadonlyArray<string>;
}

/**
 * What `planRegions` reads: an `OverlayViewModel`, or the display view model
 * of `overlayLogic.ts` whose layout may be `dock`.
 */
export type PlanSource = Omit<OverlayViewModel, 'layout'> & {
  readonly layout: HudLayout;
  /** The Form_Meter's room in the Right_Panel. Absent: no meter is planned. */
  readonly meter?: MeterSpace | undefined;
};

/** What each region of a view model holds. Regions with nothing to show are left out. */
export function planRegions(vm: PlanSource): RegionPlan[] {
  const intro = vm.layout === 'intro' ? splitIntroLines(vm.lines) : undefined;
  const block = (part: Part): TextBlock[] => {
    const nonEmpty = (t: string): boolean => t !== '';
    switch (part) {
      case 'headline':
        return nonEmpty(vm.headline) ? [{ kind: 'headline', text: vm.headline }] : [];
      case 'linesMain': {
        const texts = intro === undefined ? vm.lines : intro.instruction;
        return texts.filter(nonEmpty).map((text) => ({ kind: 'line', text, reserve: intro !== undefined }));
      }
      case 'targetRow': {
        const texts = [...(intro?.target ?? []), ...(vm.countdown === undefined ? [] : [vm.countdown.label])];
        return texts.length === 0 ? [] : [{ kind: 'row', texts }];
      }
      case 'linesExtra':
        return (intro?.gentler ?? []).filter(nonEmpty).map((text) => ({ kind: 'line', text, reserve: true }));
      case 'hud':
        return vm.hud === undefined ? [] : [{ kind: 'count', text: vm.hud.countText }];
      case 'meter':
        // Drawn from the separate meter argument, not the view model: planned only when the caller names its space.
        return vm.meter === undefined
          ? []
          : [
              ...(vm.meter.bar ? [{ kind: 'meterBar' } as const] : []),
              ...vm.meter.lines.map((text) => ({ kind: 'line', text, reserve: false }) as const),
            ];
      case 'countdown':
        return vm.countdown === undefined || vm.layout === 'intro' ? [] : [{ kind: 'countdown', text: vm.countdown.label }];
      case 'hint':
        return vm.hint === undefined ? [] : [{ kind: 'hint', text: vm.hint }];
      case 'buttons':
        return [];
    }
  };
  const plans: RegionPlan[] = [];
  for (const region of regionsOf(vm.layout)) {
    const parts = partsOf(vm.layout, region);
    const blocks = parts.flatMap(block);
    const buttons = parts.includes('buttons') ? vm.buttons.map((b) => b.label) : [];
    if (blocks.length > 0 || buttons.length > 0) plans.push({ region, blocks, buttons });
  }
  return plans;
}

/** The pixel rectangle available to a region at a viewport size. */
export function regionRect(region: Region, viewportW: number, viewportH: number, dock: DockKind = 'title'): Rect {
  switch (region) {
    case 'dock':
      return dockRect(dock, viewportW, viewportH);
    case 'card':
      return cardRect(viewportW, viewportH);
    case 'intro':
      return introRegionRect(viewportW, viewportH);
    case 'left':
    case 'right':
      return compactBandRect(viewportW, viewportH);
  }
}

/** The widest a region may be, in pixels. */
export function regionMaxWidth(region: Region, viewportW: number, viewportH: number, dock: DockKind = 'title'): number {
  const rect = regionRect(region, viewportW, viewportH, dock);
  return region === 'left' || region === 'right'
    ? panelMaxWidth(region, viewportW, viewportH)
    : rect.x1 - rect.x0;
}
