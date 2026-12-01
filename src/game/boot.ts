import { createInitialState } from '../session/sessionMachine';
import { toRenderState } from '../session/renderState';
import type { RenderState } from '../session/renderState';
import type { DateClock, StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import type { AudioEngine } from './audio/audioEngine';
import type { GestureHost } from './audio/gestureHost';
import type { MsClock } from './clock';
import { cues } from './cues';
import type { KeyboardHost } from './input/keyboardHost';
import { KeyboardInputSource } from './input/keyboardInputSource';
import { SessionController } from './sessionController';
import type { CameraFactory, RenderTarget, SceneTarget } from './sessionController';
import type { VisibilityHost } from './visibilityHost';

/**
 * Wires the controller to its parts. Everything that touches the browser is
 * passed in, so the whole keyboard session can be played in a test with fakes.
 * `src/main.ts` passes the real clock, storage, DOM hosts, overlay and scene.
 */
export interface BootDeps {
  readonly clock: MsClock;
  readonly dateClock: DateClock;
  readonly store: StreakStore;
  readonly keyboardHost: KeyboardHost;
  readonly visibility: VisibilityHost;
  readonly scene: SceneTarget;
  /** Builds the overlay. `onAction` forwards its button clicks to the controller. */
  readonly createOverlay: (onAction: (action: UiAction) => void) => RenderTarget;
  /**
   * Builds the camera parts for one camera session. Task 9.6 must pass a
   * factory that returns `{ source: createCameraPoseSource(), bridge: new
   * DetectorBridge(new MoveDetector(), emit) }`, using the `emit` it is given.
   * It is called each time the player chooses Camera, so each session gets a
   * fresh source, bridge and detector. When it is missing, choosing Camera
   * shows "The camera could not start" with Play with keyboard emphasised, so
   * the player is never stranded.
   */
  readonly camera?: CameraFactory;
  /** The sound engine. Created on the player's first gesture, suspended on a hidden tab. */
  readonly audio?: AudioEngine;
  /** Where the first gesture comes from. Needed with `audio`. */
  readonly gestureHost?: GestureHost;
}

export interface PulariApp {
  readonly controller: SessionController;
}

export function bootPulari(deps: BootDeps): PulariApp {
  const ref: { controller?: SessionController } = {};
  // Before the controller exists the keyboard logic only needs a screen name.
  const initial: RenderState = toRenderState(createInitialState(undefined), deps.clock.nowMs());

  // The keyboard source stays on in camera mode: S, G, C, Enter and Esc remain available.
  // Mute is presentation, not session state: the button and the M key both land here,
  // never in the session machine. The flag lives in memory only (R8.4) and still toggles
  // when there is no audio engine or no context, so the button keeps working (R8.6).
  let muted = false;
  const overlayRef: { target?: RenderTarget } = {};
  const toggleMute = (): void => {
    muted = deps.audio !== undefined ? deps.audio.toggleMuted() : !muted;
    overlayRef.target?.setMuted?.(muted);
  };

  const keyboard = new KeyboardInputSource({
    host: deps.keyboardHost,
    clock: deps.clock,
    getRenderState: () => ref.controller?.renderState ?? initial,
    onToggleMute: toggleMute,
  });

  const overlay = deps.createOverlay((action) => {
    if (action === 'toggleMute') toggleMute();
    else ref.controller?.dispatchUiAction(action);
  });
  overlayRef.target = overlay;
  const controller = new SessionController({
    clock: deps.clock,
    dateClock: deps.dateClock,
    store: deps.store,
    input: keyboard,
    overlay,
    scene: deps.scene,
    visibility: deps.visibility,
    ...(deps.camera !== undefined ? { camera: deps.camera } : {}),
  });
  ref.controller = controller;
  const audio = deps.audio;
  if (audio !== undefined) {
    // No context before the first click or key; a hidden tab suspends the sound.
    deps.gestureHost?.onFirstGesture(() => audio.onFirstGesture());
    deps.visibility.onHidden(() => audio.onVisibilityHidden());
    deps.visibility.onVisible(() => audio.onVisibilityVisible());
    // The audio engine reads the same RenderState the scene and overlay get: the
    // cues between two states, and the sun height for the ambience.
    let previous = controller.renderState;
    controller.onRenderStateChanged((next) => {
      for (const cue of cues(previous, next)) audio.onCue(cue, next.story.phase);
      audio.onAmbience(next.story.sunHeight, next.story.phase);
      previous = next;
    });
  }
  return { controller };
}
