import type { RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import type { OverlayViewModel, UiAction } from '../session/viewModel';
import { partsOf, regionsOf, splitIntroLines } from './hudLayout';
import type { Part, Region } from './hudLayout';
import { createFigureSvg, updateFigureSvg } from './figureSvg';
import type { FigureShape, MoveFigureSource } from './figureSvg';
import { compactFigureHeightPx } from './compactFigure';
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
  render(state: RenderState): void;
  /** Sets the Mute_Button's state (it is not part of the RenderState). */
  setMuted(muted: boolean): void;
  destroy(): void;
}

const REGIONS: ReadonlyArray<Region> = ['card', 'left', 'right', 'intro', 'dock'];
const LAYOUT_CLASSES = [CLS.isCard, CLS.isCompact, CLS.isIntro, CLS.isDock, CLS.dockTitle] as const;
const LAYOUT_CLASS = { card: CLS.isCard, compact: CLS.isCompact, intro: CLS.isIntro, dock: CLS.isDock } as const;

/** Drawings the overlay may show, passed in as plain data by the composition root. */
export interface OverlayFigures {
  /** The still standing figure beside the calibration and get-ready lines (Requirement 11). */
  readonly calibrationFigure?: FigureShape;
  /** The animated move figure of the Intro_Card and, if it fits, the Compact_Step (Requirements 10.2, 10.3). */
  readonly moveFigure?: MoveFigureSource;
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
  introBody.append(introCol, figureSlot);
  const moveSvgs: { full?: SVGSVGElement; compact?: SVGSVGElement } = {};
  /** When the current move figure appeared, by the overlay's own clock. Reset when the move or size changes. */
  let figureKey = '';
  let figureStartMs = 0;
  let compactHeightPx = 0;
  let lastFit = '';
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

  const buttons = doc.createElement('div');
  buttons.className = CLS.buttons;

  const partElements: Readonly<Record<Part, HTMLElement>> = {
    headline,
    linesMain,
    targetRow,
    linesExtra,
    hud,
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

  function rebuild(vm: DisplayViewModel): void {
    const focused = doc.activeElement;
    const focusedAction =
      focused instanceof HTMLElement && buttons.contains(focused) ? focused.dataset['action'] : undefined;

    root.classList.remove(...LAYOUT_CLASSES);
    root.classList.add(LAYOUT_CLASS[vm.layout]);
    if (dockKindOf(vm.screen) === 'title') root.classList.add(CLS.dockTitle);

    headline.textContent = vm.headline;
    headline.hidden = vm.headline === '';

    if (vm.layout === 'intro') {
      // Name, instruction, target line with the countdown on one row, gentler line, buttons.
      const intro = splitIntroLines(vm.lines);
      linesMain.replaceChildren(...paragraphs(intro.instruction));
      targetRow.replaceChildren(...paragraphs(intro.target), countdown);
      linesExtra.replaceChildren(...paragraphs(intro.gentler));
    } else {
      linesMain.replaceChildren(...paragraphs(vm.lines, vm.screen === 'title'));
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
        zone.replaceChildren(headline, introBody, targetRow, linesExtra, hint, buttons);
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
    const key = `${mf.size}:${mf.moveId}`;
    if (key !== figureKey) {
      figureKey = key;
      figureStartMs = t;
    }
    return figures.moveFigure(mf.moveId, mf.size, mf.side, Math.max(0, t - figureStartMs), reducedMotion());
  }

  /** Puts the move figure into the Intro_Card's slot or above the count in the Right_Panel. Called after a rebuild. */
  function attachMoveFigure(vm: DisplayViewModel): void {
    figureSlot.replaceChildren();
    const mf = vm.moveFigure;
    const shape = currentMoveShape(vm);
    if (mf === undefined || shape === undefined) return;
    let svg = moveSvgs[mf.size];
    if (svg === undefined) {
      svg = createFigureSvg(doc, shape, mf.size === 'compact' ? `${CLS.moveFigure} ${CLS.compactFigure}` : CLS.moveFigure);
      moveSvgs[mf.size] = svg;
    }
    if (mf.size === 'full') {
      svg.style.aspectRatio = '';
      figureSlot.append(svg);
    } else {
      (zones.get('right') as HTMLElement).prepend(svg);
    }
  }

  /** Every frame: moves the figure's bones, and sizes the compact figure by the fit check (0 = left out). */
  function updateMoveFigure(vm: OverlayViewModel): void {
    const mf = vm.moveFigure;
    const shape = currentMoveShape(vm);
    const svg = mf === undefined ? undefined : moveSvgs[mf.size];
    if (mf === undefined || shape === undefined || svg === undefined) return;
    updateFigureSvg(svg, shape);
    if (mf.size !== 'compact') return;
    const view = doc.defaultView;
    const w = view?.innerWidth ?? 0;
    const h = view?.innerHeight ?? 0;
    const fitKey = `${w}x${h}|${lastKey ?? ''}`;
    if (fitKey !== lastFit) {
      lastFit = fitKey;
      compactHeightPx = compactFigureHeightPx(vm, w, h);
    }
    svg.style.display = compactHeightPx > 0 ? '' : 'none';
    svg.style.height = `${compactHeightPx}px`;
    svg.style.aspectRatio = `${+shape.width.toFixed(4)} / ${+shape.height.toFixed(4)}`;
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
      if (lastState !== undefined) this.render(lastState);
    },
    render(state: RenderState): void {
      lastState = state;
      const vm = toViewModel(state, muted);
      muteButton.setAttribute('aria-label', vm.mute.label);
      muteIcon.classList.toggle(CLS.isMuted, vm.mute.muted);
      const view = displayViewModel(vm);
      const key = structureKey(view);
      if (key !== lastKey) {
        rebuild(view);
        lastKey = key;
      }
      // In-place updates for the parts that change every tick or rep.
      countdown.textContent = vm.countdown?.label ?? '';
      hint.textContent = vm.hint ?? '';
      hudSr.textContent = vm.hud?.srText ?? '';
      hudText.textContent = vm.hud?.countText ?? '';
      hudBar.style.width = fillWidth(vm.hud?.fillFraction ?? 0);
      updateMoveFigure(vm);
      hideEmptyZones();
    },
    destroy(): void {
      root.remove();
      style.remove();
    },
  };
}
