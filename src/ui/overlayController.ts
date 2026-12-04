import type { RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import type { OverlayViewModel, UiAction } from '../session/viewModel';
import { partsOf, regionsOf, splitIntroLines } from './hudLayout';
import type { Part, Region } from './hudLayout';
import { createFigureSvg, sizeFigureSvg, updateFigureSvg } from './figureSvg';
import type { FigureShape, IntroFigureBoxFn, MoveFigureSource } from './figureSvg';
import { meterPlan } from './meterView';
import type { MeterInput } from './meterView';
import { PORTRAIT_SHAPES, PORTRAIT_VIEWBOX, portraitsFit } from './dawnPortraits';
import type { DawnPortrait } from './dawnPortraits';
import { CLS, overlayCss } from './overlayStyles';
import { displayViewModel, dockKindOf, fillWidth, isToggleAction, structureKey } from './overlayLogic';
import type { DisplayViewModel } from './overlayLogic';

/**
 * The thin DOM layer. It copies the view model into elements and forwards
 * button clicks. It decides nothing: what is shown lives in `toViewModel`, and
 * which region holds which part lives in `hudLayout.ts` (a Compact_Step in two
 * panels of the Compact_Band, the Intro_Card in one full-width card, other
 * screens in one centred card).
 * All text goes in through `textContent`; there is no `innerHTML`.
 * Not unit-tested (no DOM test environment); checked by hand in a browser.
 */
export interface OverlayController {
  /**
   * `meter` is the Form_Meter's view, a separate argument and not a RenderState field
   * (player-feedback Requirement 4.9). Undefined in Keyboard_Mode.
   */
  render(state: RenderState, meter?: MeterInput): void;
  /** Sets the Mute_Button's state (it is not part of the RenderState). */
  setMuted(muted: boolean): void;
  /** Shows the Lunge_Hint under the meter, or hides it with undefined (player-feedback R4.5). */
  setLungeHint(text: string | undefined): void;
  /** Shows the Dawn_Result in the dawn Dock_Panel, or clears it with undefined (haunted-story R6.7). */
  setDawnResult(text: string | undefined): void;
  /**
   * The Ghost_Portraits (haunted-story R6.4): one labelled placeholder shape per ghost under the Dawn_Result,
   * or undefined to clear them. Drawn only where they fit (`portraitsFit`).
   */
  setDawnPortraits(portraits: ReadonlyArray<DawnPortrait> | undefined): void;
  destroy(): void;
}

const REGIONS: ReadonlyArray<Region> = ['card', 'left', 'right', 'intro', 'dock'];
const LAYOUT_CLASSES = [CLS.isCard, CLS.isCompact, CLS.isIntro, CLS.isDock, CLS.dockTitle, CLS.dockDawn] as const;
const LAYOUT_CLASS = { card: CLS.isCard, compact: CLS.isCompact, intro: CLS.isIntro, dock: CLS.isDock } as const;

/** Drawings the overlay may show, passed in as plain data by the composition root. */
export interface OverlayFigures {
  /** The still standing figure beside the calibration and get-ready lines (Requirement 11). */
  readonly calibrationFigure?: FigureShape;
  /** The animated move figure of the Intro_Card (Requirement 10.2). No Compact_Step has one (Requirement 10.3). */
  readonly moveFigure?: MoveFigureSource;
  /** Sizes the Intro_Card figure inside the Figure_Reserve (`introFigureBox`, Requirement 10.13). Without it the figure fills the slot. */
  readonly introBox?: IntroFigureBoxFn;
}

/** Time and motion setting for the move figure's animation. Both are read at each render. */
export interface OverlayClock {
  /** The overlay's render-loop time in ms. Defaults to `performance.now`. */
  readonly now?: () => number;
  /** True when the player asks for reduced motion: the figure then shows its target pose, still. */
  readonly reducedMotion?: () => boolean;
}

export function createOverlayController(
  host: HTMLElement,
  onAction: (action: UiAction) => void,
  figures: OverlayFigures = {},
  clock: OverlayClock = {},
): OverlayController {
  const doc = host.ownerDocument;
  const now = clock.now ?? ((): number => performance.now());
  const reducedMotion = clock.reducedMotion ?? ((): boolean => false);
  // Move figures: one SVG per size, reused for every move. Created from the first shape.
  const introBody = doc.createElement('div');
  introBody.className = CLS.introBody;
  const introCol = doc.createElement('div');
  introCol.className = CLS.introCol;
  const figureSlot = doc.createElement('div');
  figureSlot.className = CLS.figureSlot;
  // The slot only keeps the right 26% free beside the instruction. The Figure_Reserve that holds
  // the figure is a separate box laid over the card's whole inner height (see overlayStyles.ts).
  introBody.append(introCol, figureSlot);
  const figureReserve = doc.createElement('div');
  figureReserve.className = CLS.figureReserve;
  let moveSvg: SVGSVGElement | undefined;
  /** When the current move figure appeared, by the overlay's own clock. Reset when the move changes. */
  let figureKey = '';
  let figureStartMs = 0;
  const calibrationSvg =
    figures.calibrationFigure === undefined ? undefined : createFigureSvg(doc, figures.calibrationFigure, CLS.figure);
  // Holds the text parts of the centred card when the figure sits beside them.
  const textColumn = doc.createElement('div');
  textColumn.className = CLS.col;

  const style = doc.createElement('style');
  style.textContent = overlayCss();

  const root = doc.createElement('div');
  root.className = CLS.root;

  const zones = new Map<Region, HTMLElement>();
  for (const region of REGIONS) {
    const zone = doc.createElement('div');
    zone.className = CLS.zone;
    zone.dataset['region'] = region;
    zone.hidden = true;
    zones.set(region, zone);
  }

  const headline = doc.createElement('h1');
  headline.className = CLS.headline;

  const linesMain = doc.createElement('div');
  linesMain.className = CLS.lines;
  const linesExtra = doc.createElement('div');
  linesExtra.className = CLS.lines;
  // The Intro_Card's target line and its countdown share this row.
  const targetRow = doc.createElement('div');
  targetRow.className = CLS.row;

  // Polite live elements for the countdown, the hint and the HUD text (R24.7).
  const countdown = doc.createElement('p');
  countdown.className = CLS.countdown;
  countdown.setAttribute('role', 'status');
  countdown.setAttribute('aria-live', 'polite');
  const hint = doc.createElement('p');
  hint.className = CLS.hint;
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  const hudSr = doc.createElement('p');
  hudSr.className = CLS.srOnly;
  hudSr.setAttribute('role', 'status');
  hudSr.setAttribute('aria-live', 'polite');

  const hud = doc.createElement('div');
  hud.className = CLS.hud;
  hud.setAttribute('aria-hidden', 'true');
  const hudText = doc.createElement('span');
  hudText.className = CLS.hudText;
  const hudTrack = doc.createElement('span');
  hudTrack.className = CLS.hudFill;
  const hudBar = doc.createElement('span');
  hudTrack.append(hudBar);

  // The Form_Meter: a track with a fill and a marker (rep moves) or one status word (hold moves).
  // Built once; `renderMeter` fills it from the separate `meter` argument.
  const meterEl = doc.createElement('div');
  meterEl.className = CLS.meter;
  const meterTrack = doc.createElement('span');
  meterTrack.className = CLS.meterTrack;
  meterTrack.setAttribute('aria-hidden', 'true');
  const meterFill = doc.createElement('span');
  meterFill.className = CLS.meterFill;
  const meterMarker = doc.createElement('span');
  meterMarker.className = CLS.meterMarker;
  meterTrack.append(meterFill, meterMarker);
  const meterWord = doc.createElement('p');
  meterWord.className = CLS.meterWord;
  // The Lunge_Hint line sits under the meter, in the plain colour, set by `setLungeHint`.
  const lungeHintEl = doc.createElement('p');
  lungeHintEl.className = CLS.meterWord;
  let lungeHintText: string | undefined;
  let dawnResultText: string | undefined;
  let dawnPortraits: ReadonlyArray<DawnPortrait> | undefined;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const buttons = doc.createElement('div');
  buttons.className = CLS.buttons;

  const partElements: Readonly<Record<Part, HTMLElement>> = {
    headline,
    linesMain,
    targetRow,
    linesExtra,
    hud,
    meter: meterEl,
    countdown,
    hint,
    buttons,
  };

  // The Mute_Button: one element for the whole session, never rebuilt, so it keeps focus.
  // The icon is drawn by CSS (no text, no emoji, no image); the name is the aria-label.
  const muteButton = doc.createElement('button');
  muteButton.type = 'button';
  muteButton.className = CLS.mute;
  muteButton.dataset['action'] = 'toggleMute';
  const muteIcon = doc.createElement('span');
  muteIcon.className = CLS.muteIcon;
  muteIcon.setAttribute('aria-hidden', 'true');
  muteButton.append(muteIcon);
  muteButton.addEventListener('click', () => onAction('toggleMute'));

  root.append(...REGIONS.map((r) => zones.get(r) as HTMLElement), hudSr, muteButton);
  host.append(style, root);

  let lastKey: string | undefined;
  let lastState: RenderState | undefined;
  let lastMeter: MeterInput | undefined;
  /** The sound's mute flag, set by the caller. Not session state. */
  let muted = false;

  buttons.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    const action = button?.dataset['action'];
    if (action !== undefined) onAction(action as UiAction);
  });

  function paragraphs(texts: ReadonlyArray<string>, malayalam = false): HTMLElement[] {
    return texts.map((text, i) => {
      const p = doc.createElement('p');
      p.className = CLS.line;
      p.textContent = text;
      // On the title the first line is the Malayalam word (language-tagged for the font choice).
      if (malayalam && i === 0) {
        p.classList.add(CLS.malayalam);
        p.lang = 'ml';
      }
      return p;
    });
  }

  /** The Ghost_Portraits row: a placeholder shape and its text label for each ghost. The shape is decoration only. */
  function portraitRow(portraits: ReadonlyArray<DawnPortrait>): HTMLElement {
    const row = doc.createElement('div');
    row.className = CLS.portraits;
    row.setAttribute('role', 'list');
    for (const p of portraits) {
      const item = doc.createElement('div');
      item.className = CLS.portrait;
      item.setAttribute('role', 'listitem');
      const svg = doc.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', `${CLS.portraitShape}${p.fate === 'escaped' ? ` ${CLS.isEscaped}` : ''}`);
      svg.setAttribute('viewBox', `0 0 ${PORTRAIT_VIEWBOX} ${PORTRAIT_VIEWBOX}`);
      svg.setAttribute('aria-hidden', 'true');
      const s = PORTRAIT_SHAPES[p.ghost];
      const shape =
        s.kind === 'ellipse'
          ? doc.createElementNS(SVG_NS, 'ellipse')
          : s.kind === 'circle'
            ? doc.createElementNS(SVG_NS, 'circle')
            : doc.createElementNS(SVG_NS, 'rect');
      const attrs: Record<string, number> =
        s.kind === 'ellipse'
          ? { cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry }
          : s.kind === 'circle'
            ? { cx: s.cx, cy: s.cy, r: s.r }
            : { x: s.x, y: s.y, width: s.w, height: s.h, rx: 2 };
      for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, String(value));
      svg.append(shape);
      const label = doc.createElement('span');
      label.className = CLS.portraitLabel;
      label.textContent = p.label;
      item.append(svg, label);
      row.append(item);
    }
    return row;
  }

  function rebuild(vm: DisplayViewModel, portraits?: ReadonlyArray<DawnPortrait>): void {
    const focused = doc.activeElement;
    const focusedAction =
      focused instanceof HTMLElement && buttons.contains(focused) ? focused.dataset['action'] : undefined;

    root.classList.remove(...LAYOUT_CLASSES);
    root.classList.add(LAYOUT_CLASS[vm.layout]);
    if (dockKindOf(vm.screen) === 'title') root.classList.add(CLS.dockTitle);
    if (dockKindOf(vm.screen) === 'dawn') root.classList.add(CLS.dockDawn);

    headline.textContent = vm.headline;
    headline.hidden = vm.headline === '';

    if (vm.layout === 'intro') {
      // Name, instruction, target line with the countdown on one row, gentler line, buttons.
      const intro = splitIntroLines(vm.lines);
      linesMain.replaceChildren(...paragraphs(intro.instruction));
      targetRow.replaceChildren(...paragraphs(intro.target), countdown);
      linesExtra.replaceChildren(...paragraphs(intro.gentler));
    } else {
      const lines = paragraphs(vm.lines, vm.screen === 'title');
      // The portraits sit directly under the Dawn_Result, the first line, above the streak line (design D1).
      if (portraits !== undefined) lines.splice(1, 0, portraitRow(portraits));
      linesMain.replaceChildren(...lines);
      targetRow.replaceChildren();
      linesExtra.replaceChildren();
    }

    hud.replaceChildren(...(vm.hud === undefined ? [] : [hudText, hudTrack]));

    buttons.replaceChildren(
      ...vm.buttons.map((b) => {
        const el = doc.createElement('button');
        el.type = 'button';
        el.className = CLS.button;
        el.dataset['action'] = b.id;
        el.textContent = b.label;
        if (b.emphasised) el.classList.add(CLS.emphasised);
        if (isToggleAction(b.id)) {
          el.setAttribute('aria-pressed', String(b.pressed));
          if (b.pressed) el.classList.add(CLS.pressed);
        }
        return el;
      }),
    );

    // Move each part into its region, in the fixed part order.
    const used = regionsOf(vm.layout);
    // The calibration figure sits to the right of the text in the centred card, or alone in the
    // Right_Panel of a get-ready step, where nothing else is drawn.
    const figure = vm.figure === 'calibration' ? calibrationSvg : undefined;
    for (const region of REGIONS) {
      const zone = zones.get(region) as HTMLElement;
      const parts = used.includes(region) ? partsOf(vm.layout, region).map((part) => partElements[part]) : [];
      zone.classList.remove(CLS.hasFigure, CLS.figureOnly);
      if (vm.layout === 'intro' && region === 'intro') {
        // The figure's slot is the right 26% of the card's inner width, beside the instruction.
        // The target row (target line and countdown) keeps the full width, as the overflow estimate
        // assumes, so the slot ends where the instruction ends.
        introCol.replaceChildren(linesMain);
        zone.replaceChildren(headline, introBody, targetRow, linesExtra, hint, buttons, figureReserve);
      } else if (figure !== undefined && vm.layout === 'card' && region === 'card') {
        textColumn.replaceChildren(...parts);
        zone.replaceChildren(textColumn, figure);
        zone.classList.add(CLS.hasFigure);
      } else if (figure !== undefined && vm.layout === 'compact' && region === 'right') {
        zone.replaceChildren(figure);
        zone.classList.add(CLS.figureOnly);
      } else {
        zone.replaceChildren(...parts);
      }
    }

    attachMoveFigure(vm);

    if (focusedAction !== undefined) {
      const again = Array.from(buttons.querySelectorAll('button')).find(
        (el) => el.dataset['action'] === focusedAction,
      );
      again?.focus();
    }
  }

  /** The move figure's drawing now, from the overlay's own clock. The clock restarts when the move or size changes. */
  function currentMoveShape(vm: Pick<OverlayViewModel, 'moveFigure'>): FigureShape | undefined {
    const mf = vm.moveFigure;
    if (mf === undefined || figures.moveFigure === undefined) {
      figureKey = '';
      return undefined;
    }
    const t = now();
    if (mf.moveId !== figureKey) {
      figureKey = mf.moveId;
      figureStartMs = t;
    }
    return figures.moveFigure(mf.moveId, mf.side, Math.max(0, t - figureStartMs), reducedMotion());
  }

  /** Puts the move figure into the Intro_Card's Figure_Reserve. Called after a rebuild. */
  function attachMoveFigure(vm: DisplayViewModel): void {
    figureReserve.replaceChildren();
    const shape = currentMoveShape(vm);
    if (vm.moveFigure === undefined || shape === undefined) return;
    moveSvg ??= createFigureSvg(doc, shape, CLS.moveFigure);
    moveSvg.style.aspectRatio = '';
    figureReserve.append(moveSvg);
  }

  /** Every frame: moves the Intro_Card figure's bones and sizes it inside the Figure_Reserve. */
  function updateMoveFigure(vm: OverlayViewModel): void {
    const shape = currentMoveShape(vm);
    const svg = moveSvg;
    if (vm.moveFigure === undefined || shape === undefined || svg === undefined) return;
    updateFigureSvg(svg, shape);
    if (figures.introBox !== undefined) {
      sizeFigureSvg(svg, figureReserve.clientWidth, figureReserve.clientHeight, shape, figures.introBox);
    }
  }

  /** Copies the meter plan, then the Lunge_Hint if one is set, into the meter element. Nothing is drawn without a plan. */
  function renderMeter(meter: MeterInput | undefined): void {
    renderMeterPlan(meter);
    if (lungeHintText !== undefined && meterPlan(meter) !== undefined) {
      lungeHintEl.textContent = lungeHintText;
      if (lungeHintEl.parentNode !== meterEl) meterEl.append(lungeHintEl);
    } else if (lungeHintEl.parentNode === meterEl) {
      lungeHintEl.remove();
    }
  }

  function renderMeterPlan(meter: MeterInput | undefined): void {
    const plan = meterPlan(meter);
    if (plan === undefined) {
      if (meterEl.firstChild !== null) meterEl.replaceChildren();
      return;
    }
    if (plan.kind === 'word') {
      if (meterEl.firstChild !== meterWord) meterEl.replaceChildren(meterWord);
      meterWord.textContent = plan.text;
      meterWord.classList.toggle(CLS.isGold, plan.gold);
      return;
    }
    if (meterEl.firstChild !== meterTrack) meterEl.replaceChildren(meterTrack);
    meterFill.style.transition = reducedMotion() ? 'none' : '';
    meterFill.style.width = `${plan.fillPercent}%`;
    meterFill.classList.toggle(CLS.isGold, plan.gold);
    meterMarker.style.left = `${plan.markerPercent}%`;
  }

  /** A region with nothing to show is hidden, so it draws no empty panel. */
  function hideEmptyZones(): void {
    for (const zone of zones.values()) {
      zone.hidden = !Array.from(zone.children).some(
        (child) =>
          !(child as HTMLElement).hidden && ((child.textContent ?? '') !== '' || child instanceof SVGElement),
      );
    }
  }

  return {
    setMuted(next: boolean): void {
      if (next === muted) return;
      muted = next;
      if (lastState !== undefined) this.render(lastState, lastMeter);
    },
    setDawnResult(text: string | undefined): void {
      if (text === dawnResultText) return;
      dawnResultText = text;
      if (lastState !== undefined) this.render(lastState, lastMeter);
    },
    setDawnPortraits(portraits: ReadonlyArray<DawnPortrait> | undefined): void {
      dawnPortraits = portraits;
      if (lastState !== undefined) this.render(lastState, lastMeter);
    },
    setLungeHint(text: string | undefined): void {
      if (text === lungeHintText) return;
      lungeHintText = text;
      if (lastState !== undefined) this.render(lastState, lastMeter);
    },
    render(state: RenderState, meter?: MeterInput): void {
      lastState = state;
      lastMeter = meter;
      const vm = toViewModel(state, muted);
      muteButton.setAttribute('aria-label', vm.mute.label);
      muteIcon.classList.toggle(CLS.isMuted, vm.mute.muted);
      const view = displayViewModel(vm, dawnResultText);
      const win = doc.defaultView;
      const portraits =
        dawnPortraits !== undefined && dawnResultText !== undefined && win !== null && portraitsFit(view, dawnPortraits, win.innerWidth, win.innerHeight)
          ? dawnPortraits
          : undefined;
      const key = structureKey(view) + (portraits === undefined ? '' : JSON.stringify(portraits));
      if (key !== lastKey) {
        rebuild(view, portraits);
        lastKey = key;
      }
      // In-place updates for the parts that change every tick or rep.
      countdown.textContent = vm.countdown?.label ?? '';
      hint.textContent = vm.hint ?? '';
      hudSr.textContent = vm.hud?.srText ?? '';
      hudText.textContent = vm.hud?.countText ?? '';
      hudBar.style.width = fillWidth(vm.hud?.fillFraction ?? 0);
      updateMoveFigure(vm);
      renderMeter(meter);
      hideEmptyZones();
    },
    destroy(): void {
      root.remove();
      style.remove();
    },
  };
}
