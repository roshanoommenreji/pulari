// Game entry. Keyboard mode and camera mode (the real camera, or a fixture replay in DEV).
import { MoveDetector } from './detector';
import { AudioEngine, createBrowserAudioContext } from './game/audio/audioEngine';
import { createDomGestureHost } from './game/audio/gestureHost';
import { bootPulari } from './game/boot';
import type { PulariApp } from './game/boot';
import { createDateClock, createMsClock } from './game/clock';
import { createCameraPoseSource } from './game/cameraPoseSource';
import { DetectorBridge } from './game/detectorBridge';
import { createDomKeyboardHost } from './game/input/keyboardHost';
import { EffectsGovernor } from './game/effectsGovernor';
import { createPulariGame } from './game/pulariGame';
import { connectEffects } from './game/reducedMotion';
import { createDomReducedMotionHost } from './game/reducedMotionHost';
import { loadDevReplayCamera, loadDevTools } from './game/sessionController';
import type { CameraFactory } from './game/sessionController';
import { PulariScene } from './game/pulariScene';
import { calibrationFigureShape, introFigureBox, moveFigureShape } from './game/figures';
import { createStreakStore } from './game/streakStore';
import { createDomVisibilityHost } from './game/visibilityHost';
import { createOverlayController } from './ui/overlayController';

/** The real camera. Called each time the player chooses Camera, after the notice. */
const realCamera: CameraFactory = (emit) => ({
  source: createCameraPoseSource(),
  bridge: new DetectorBridge(new MoveDetector(), emit),
});

async function start(stage: HTMLElement): Promise<void> {
  const clock = createMsClock();
  // Dev only: `?fixture=` swaps in a replay camera. Always undefined in a production build.
  const camera = (await loadDevReplayCamera(window.location.search, clock)) ?? realCamera;
  const ref: { app?: PulariApp } = {};
  // One update per Phaser frame; the controller reads its own clock (D25).
  const visibility = createDomVisibilityHost();
  // The effects level: read the reduced-motion setting now and on change, pause on a hidden tab.
  const governor = new EffectsGovernor();
  const reducedMotionHost = createDomReducedMotionHost();
  connectEffects(governor, reducedMotionHost, visibility);
  const scene = new PulariScene(() => ref.app?.controller.update(), governor);
  createPulariGame(stage, scene);
  ref.app = bootPulari({
    clock,
    dateClock: createDateClock(),
    store: createStreakStore(),
    keyboardHost: createDomKeyboardHost(),
    visibility,
    scene,
    createOverlay: (onAction) =>
      createOverlayController(
        document.body,
        onAction,
        { calibrationFigure: calibrationFigureShape(), moveFigure: moveFigureShape, introBox: introFigureBox },
        { now: () => performance.now(), reducedMotion: () => reducedMotionHost.matches() },
      ),
    camera,
    audio: new AudioEngine(createBrowserAudioContext, () => performance.now()),
    gestureHost: createDomGestureHost(),
  });
  // Dev only: a no-op in a production build.
  void loadDevTools(ref.app.controller);
}

const stage = document.getElementById('app');
if (stage) void start(stage);
