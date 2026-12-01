import type { RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import type { OverlayViewModel, UiAction } from '../session/viewModel';
import { partsOf, regionsOf, splitIntroLines } from './hudLayout';
import type { Part, Region } from './hudLayout';
import { CLS, overlayCss } from './overlayStyles';
import { fillWidth, isToggleAction, structureKey } from './overlayLogic';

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

const REGIONS: ReadonlyArray<Region> = ['card', 'left', 'right', 'intro'];
const LAYOUT_CLASSES = [CLS.isCard, CLS.isCompact, CLS.isIntro] as const;

export function createOverlayController(
  host: HTMLElement,
  onAction: (action: UiAction) => void,
): OverlayController {
  const doc = host.ownerDocument;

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

  function paragraphs(texts: ReadonlyArray<string>): HTMLElement[] {
    return texts.map((text) => {
      const p = doc.createElement('p');
      p.className = CLS.line;
      p.textContent = text;
      return p;
    });
  }

  function rebuild(vm: OverlayViewModel): void {
    const focused = doc.activeElement;
    const focusedAction =
      focused instanceof HTMLElement && buttons.contains(focused) ? focused.dataset['action'] : undefined;

    root.classList.remove(...LAYOUT_CLASSES);
    root.classList.add(vm.layout === 'card' ? CLS.isCard : vm.layout === 'compact' ? CLS.isCompact : CLS.isIntro);

    headline.textContent = vm.headline;
    headline.hidden = vm.headline === '';

    if (vm.layout === 'intro') {
      // Name, instruction, target line with the countdown on one row, gentler line, buttons.
      const intro = splitIntroLines(vm.lines);
      linesMain.replaceChildren(...paragraphs(intro.instruction));
      targetRow.replaceChildren(...paragraphs(intro.target), countdown);
      linesExtra.replaceChildren(...paragraphs(intro.gentler));
    } else {
      linesMain.replaceChildren(...paragraphs(vm.lines));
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
    for (const region of REGIONS) {
      const zone = zones.get(region) as HTMLElement;
      zone.replaceChildren(
        ...(used.includes(region) ? partsOf(vm.layout, region).map((part) => partElements[part]) : []),
      );
    }

    if (focusedAction !== undefined) {
      const again = Array.from(buttons.querySelectorAll('button')).find(
        (el) => el.dataset['action'] === focusedAction,
      );
      again?.focus();
    }
  }

  /** A region with nothing to show is hidden, so it draws no empty panel. */
  function hideEmptyZones(): void {
    for (const zone of zones.values()) {
      zone.hidden = !Array.from(zone.children).some(
        (child) => !(child as HTMLElement).hidden && (child.textContent ?? '') !== '',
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
      const key = structureKey(vm);
      if (key !== lastKey) {
        rebuild(vm);
        lastKey = key;
      }
      // In-place updates for the parts that change every tick or rep.
      countdown.textContent = vm.countdown?.label ?? '';
      hint.textContent = vm.hint ?? '';
      hudSr.textContent = vm.hud?.srText ?? '';
      hudText.textContent = vm.hud?.countText ?? '';
      hudBar.style.width = fillWidth(vm.hud?.fillFraction ?? 0);
      hideEmptyZones();
    },
    destroy(): void {
      root.remove();
      style.remove();
    },
  };
}
