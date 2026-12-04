import { TITLE_HOOK, TITLE_MALAYALAM } from '../session/texts';
import type { OverlayViewModel, UiAction } from '../session/viewModel';
import type { DockKind, PlanSource } from './hudLayout';

/**
 * What the overlay draws: the session's view model with the layout the
 * overlay chose (the Dock_Panel for the title, breath and dawn screens) and,
 * on the title, the Malayalam word and the hook line added to the lines.
 * `src/session` is not changed for this (haunted-ui-and-audio Requirement
 * 19.3), so the screen-to-dock choice lives here.
 */
export type DisplayViewModel = PlanSource;

/** The Dock_Panel kind of a screen, or undefined when the screen is not docked. */
export function dockKindOf(screen: OverlayViewModel['screen']): DockKind | undefined {
  switch (screen) {
    case 'title':
      return 'title';
    case 'breath':
      return 'breath';
    case 'dawn':
      return 'dawn';
    default:
      return undefined;
  }
}

/**
 * The title's lines, in order: the Malayalam word under the headline, the
 * hook line, then the session's own lines (`REST_WELL` after a stop).
 */
export function titleLines(vm: Pick<OverlayViewModel, 'lines'>): ReadonlyArray<string> {
  return [TITLE_MALAYALAM, TITLE_HOOK, ...vm.lines];
}

/** The view model the overlay draws. Everything else is passed through unchanged. */
export function displayViewModel(vm: OverlayViewModel, dawnResult?: string): DisplayViewModel {
  if (dockKindOf(vm.screen) === undefined) return vm;
  // The Dawn_Result sentence comes in as data (src/ui does not import src/game) and goes first, so
  // the streak line, "Come back tomorrow" and Continue stay as they are (haunted-story R6.8, R6.10).
  const lines =
    vm.screen === 'title'
      ? titleLines(vm)
      : vm.screen === 'dawn' && dawnResult !== undefined
        ? [dawnResult, ...vm.lines]
        : vm.lines;
  return { ...vm, layout: 'dock', lines };
}

/** Buttons that behave as on/off toggles (exposed with `aria-pressed`). */
const TOGGLE_ACTIONS: ReadonlySet<UiAction> = new Set<UiAction>(['gentler', 'toggleSupportAid']);

export function isToggleAction(id: UiAction): boolean {
  return TOGGLE_ACTIONS.has(id);
}

/**
 * Everything in the view model that needs the DOM to be rebuilt. The
 * countdown, hint and HUD change often and are updated in place, so a
 * focused button is not replaced on every tick.
 */
export function structureKey(vm: DisplayViewModel): string {
  return JSON.stringify([
    vm.screen,
    vm.layout,
    vm.headline,
    vm.lines,
    vm.buttons.map((b) => [b.id, b.label, b.pressed, b.emphasised]),
    vm.hud !== undefined,
    vm.figure,
    vm.moveFigure,
    vm.mute.label,
  ]);
}

/** Fill bar width as a CSS percentage string, clamped to 0..100. */
export function fillWidth(fraction: number): string {
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return `${Math.round(f * 100)}%`;
}
