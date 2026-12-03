import { METER_ADJUST, METER_IN_POSITION } from '../session/texts';

/**
 * The Form_Meter as the overlay draws it (player-feedback Requirement 4, design D15). Pure: no DOM.
 *
 * `src/ui` may not import `src/game`, so the view's shape is mirrored here as plain data. The
 * game's `FormMeterView` is assignable to `MeterInput`; the controller receives it as the separate
 * `meter` argument of `render`, never inside the RenderState.
 */
export type MeterInput =
  | { readonly kind: 'rep'; readonly value: number; readonly passed: boolean }
  | { readonly kind: 'hold'; readonly inPosition: boolean }
  | { readonly kind: 'none' };

/** Where the Enter_Threshold marker sits on the track, as a share of its width. The gold part lies past it. */
export const METER_MARKER_FRACTION = 0.8;

export type MeterPlan =
  | {
      readonly kind: 'bar';
      /** Fill width, 0 to 100 (percent of the track). */
      readonly fillPercent: number;
      /** Marker position, 0 to 100 (percent of the track). */
      readonly markerPercent: number;
      readonly gold: boolean;
    }
  | { readonly kind: 'word'; readonly text: string; readonly gold: boolean };

/**
 * What to draw for a view, or `undefined` for nothing: no view (Keyboard_Mode, or off the playing
 * steps) and `none` both draw nothing.
 */
export function meterPlan(view: MeterInput | undefined): MeterPlan | undefined {
  if (view === undefined || view.kind === 'none') return undefined;
  if (view.kind === 'hold') {
    return view.inPosition
      ? { kind: 'word', text: METER_IN_POSITION, gold: true }
      : { kind: 'word', text: METER_ADJUST, gold: false };
  }
  const value = Number.isFinite(view.value) ? Math.min(1, Math.max(0, view.value)) : 0;
  const fraction = view.passed ? 1 : value * METER_MARKER_FRACTION;
  return {
    kind: 'bar',
    fillPercent: Math.round(fraction * 100),
    markerPercent: Math.round(METER_MARKER_FRACTION * 100),
    gold: view.passed,
  };
}
