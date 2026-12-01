import type { OverlayViewModel, UiAction } from '../session/viewModel';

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
export function structureKey(vm: OverlayViewModel): string {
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
