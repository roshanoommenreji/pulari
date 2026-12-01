/**
 * Reading `prefers-reduced-motion` (haunted-ui-and-audio, Requirement 16.1).
 * The host is injected, so this file stays pure; the browser read is in
 * `reducedMotionHost.ts`.
 */
import type { EffectsGovernor } from './effectsGovernor';
import type { VisibilityHost } from './visibilityHost';

export interface ReducedMotionHost {
  /** True when the player asks for reduced motion. */
  matches(): boolean;
  /** Calls `listener` with the new value whenever the setting changes. */
  onChange(listener: (reduced: boolean) => void): () => void;
}

/**
 * Wires the governor to the setting and to page visibility. Reads the setting
 * once now, then again on every change. Returns a function that removes the wiring.
 */
export function connectEffects(
  governor: EffectsGovernor,
  reducedMotion: ReducedMotionHost,
  visibility: VisibilityHost,
): () => void {
  governor.setReducedMotion(reducedMotion.matches());
  const stops = [
    reducedMotion.onChange((reduced) => governor.setReducedMotion(reduced)),
    visibility.onHidden(() => governor.onHidden()),
    visibility.onVisible(() => governor.onVisible()),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
