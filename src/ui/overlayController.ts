import type { RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import type { OverlayViewModel, UiAction } from '../session/viewModel';
import { CLS, overlayCss } from './overlayStyles';
import { fillWidth, isToggleAction, structureKey } from './overlayLogic';

/**
 * The thin DOM layer. It copies the view model into elements and forwards
 * button clicks. It decides nothing: what is shown lives in `toViewModel`.
 * All text goes in through `textContent`; there is no `innerHTML`.
 * Not unit-tested (no DOM test environment); checked by hand in a browser.
 */
export interface OverlayController {
  render(state: RenderState): void;
  destroy(): void;
}

export function createOverlayController(
  host: HTMLElement,
  onAction: (action: UiAction) => void,
): OverlayController {
  const doc = host.ownerDocument;

  const style = doc.createElement('style');
  style.textContent = overlayCss();

  const root = doc.createElement('div');
  root.className = CLS.root;

  const column = doc.createElement('div');
  column.className = CLS.column;

  const headline = doc.createElement('h1');
  headline.className = CLS.headline;

  const lines = doc.createElement('div');

  // One polite live region for the countdown, the hint and the HUD text (R24.7).
  const live = doc.createElement('div');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const countdown = doc.createElement('p');
  countdown.className = CLS.countdown;
  const hint = doc.createElement('p');
  hint.className = CLS.hint;
  const hudSr = doc.createElement('p');
  hudSr.className = CLS.srOnly;
  live.append(countdown, hint, hudSr);

  const hud = doc.createElement('div');
  hud.className = CLS.hud;
  hud.setAttribute('aria-hidden', 'true');
  const hudText = doc.createElement('span');
  const hudTrack = doc.createElement('span');
  hudTrack.className = CLS.hudFill;
  const hudBar = doc.createElement('span');
  hudTrack.append(hudBar);

  column.append(headline, lines, hud, live);

  const corner = doc.createElement('div');
  corner.className = CLS.corner;

  root.append(column, corner);
  host.append(style, root);

  let lastKey: string | undefined;

  corner.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    const action = button?.dataset['action'];
    if (action !== undefined) onAction(action as UiAction);
  });

  function rebuild(vm: OverlayViewModel): void {
    const focused = doc.activeElement;
    const focusedAction =
      focused instanceof HTMLElement && corner.contains(focused) ? focused.dataset['action'] : undefined;

    headline.textContent = vm.headline;
    headline.hidden = vm.headline === '';

    lines.replaceChildren(
      ...vm.lines.map((text) => {
        const p = doc.createElement('p');
        p.className = CLS.line;
        p.textContent = text;
        return p;
      }),
    );

    hud.replaceChildren(...(vm.hud === undefined ? [] : [hudText, hudTrack]));

    corner.replaceChildren(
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

    if (focusedAction !== undefined) {
      const again = Array.from(corner.querySelectorAll('button')).find(
        (el) => el.dataset['action'] === focusedAction,
      );
      again?.focus();
    }
  }

  return {
    render(state: RenderState): void {
      const vm = toViewModel(state);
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
    },
    destroy(): void {
      root.remove();
      style.remove();
    },
  };
}
