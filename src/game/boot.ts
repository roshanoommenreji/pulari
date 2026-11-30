import { createInitialState } from '../session/sessionMachine';
import { toRenderState } from '../session/renderState';
import type { RenderState } from '../session/renderState';
import type { DateClock, StreakStore } from '../session/streak';
import type { SessionInput } from '../session/types';
import type { UiAction } from '../session/viewModel';
import type { MsClock } from './clock';
import type { InputSource } from './input/inputSource';
import type { KeyboardHost } from './input/keyboardHost';
import { KeyboardInputSource } from './input/keyboardInputSource';
import { SessionController } from './sessionController';
import type { RenderTarget, SceneTarget } from './sessionController';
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
}

export interface PulariApp {
  readonly controller: SessionController;
}

/**
 * Camera mode is not wired yet (tasks 7.3 and 9.6). Choosing it takes the
 * player to the camera step and straight back to the mode choice with the
 * "camera could not start" line and Play with keyboard emphasised, so the
 * button is never dead. The two inputs go through the input source, so the
 * controller applies them in order on the next frame.
 */
function withCameraNotWired(inner: InputSource, pending: SessionInput[]): InputSource {
  return {
    drain: () => [...pending.splice(0, pending.length), ...inner.drain()],
    releaseKeys: () => inner.releaseKeys?.(),
    dispose: () => {
      pending.length = 0;
      inner.dispose();
    },
  };
}

export function bootPulari(deps: BootDeps): PulariApp {
  const ref: { controller?: SessionController } = {};
  // Before the controller exists the keyboard logic only needs a screen name.
  const initial: RenderState = toRenderState(createInitialState(undefined), deps.clock.nowMs());
  const pending: SessionInput[] = [];

  const keyboard = new KeyboardInputSource({
    host: deps.keyboardHost,
    clock: deps.clock,
    getRenderState: () => ref.controller?.renderState ?? initial,
  });

  const controller = new SessionController({
    clock: deps.clock,
    dateClock: deps.dateClock,
    store: deps.store,
    input: withCameraNotWired(keyboard, pending),
    overlay: deps.createOverlay((action) => ref.controller?.dispatchUiAction(action)),
    scene: deps.scene,
    visibility: deps.visibility,
    onChooseCamera: () => {
      pending.push(
        { kind: 'chooseMode', mode: 'camera' },
        { kind: 'cameraFailed', reason: 'model-load-failed' },
      );
    },
  });
  ref.controller = controller;
  return { controller };
}
