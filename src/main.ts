// Game entry. Keyboard mode and camera mode (the real camera, or a fixture replay in DEV).
import { DEFAULT_THRESHOLDS, MoveDetector, resolveConfig } from './detector';
import { createPoseAdapter } from './pose/poseAdapter';
import { ROUTINE } from './session/routine';
import { toViewModel } from './session/viewModel';
import { meterSpaceFor } from './ui/hudLayout';
import type { UiAction } from './session/viewModel';
import { mirrorBones, mirrorSkeleton } from './game/mirrorDraw';
import { fitBelow, mirrorRect, stepPlan } from './game/mirrorLayout';
import { SHADOW_COLOUR } from './game/shadowDraw';
import { createMirrorController } from './ui/mirrorController';
import type { MirrorKit } from './ui/mirrorController';
import { AudioEngine, createBrowserAudioContext } from './game/audio/audioEngine';
import { createDomGestureHost } from './game/audio/gestureHost';
import { bootPulari } from './game/boot';
import type { PulariApp } from './game/boot';
import { createDateClock, createMsClock } from './game/clock';
import { createCameraPoseSource } from './game/cameraPoseSource';
import { DetectorBridge } from './game/detectorBridge';
import { SpeechEngine, createBrowserSpeech } from './game/speechEngine';
import { createDomKeyboardHost } from './game/input/keyboardHost';
import { EffectsGovernor } from './game/effectsGovernor';
import { createPulariGame } from './game/pulariGame';
import { connectEffects } from './game/reducedMotion';
import { createDomReducedMotionHost } from './game/reducedMotionHost';
import { loadDevReplayCamera, loadDevTools, loadFormMeterLog } from './game/sessionController';
import type { CameraFactory, MirrorTarget } from './game/sessionController';
import { PulariScene } from './game/pulariScene';
import { calibrationFigureShape, introFigureBox, moveFigureShape } from './game/figures';
import { createStreakStore } from './game/streakStore';
import { createDomVisibilityHost } from './game/visibilityHost';
import { createOverlayController } from './ui/overlayController';
import { OpeningController } from './ui/openingController';
import { OpeningMount } from './ui/openingMount';
import { createOpeningView } from './ui/openingView';
import { readStreakRecord } from './session/streak';
import {
  GHOST_FADE_MS,
  GHOST_FADE_MS_REDUCED,
  OPENING_INPUT_GUARD_MS,
  storySchedule,
  typedChars,
  useShortOpening,
} from './game/storyOpening';
import type { GhostName } from './game/assets/storyMath';

/** Pale lavender, as a CSS colour: the skeleton's colour, the Shadow's. */
const SKELETON_CSS_COLOUR = `#${SHADOW_COLOUR.toString(16).padStart(6, '0')}`;

/**
 * The Mirror_View's planner and skeleton helpers, built from `src/game` for `src/ui` (which may not
 * import it). The play mode is read from the state: `mirrorRect` hides the view in Keyboard_Mode.
 */
function mirrorSource(state: Parameters<typeof toViewModel>[0]): ReturnType<typeof toViewModel> & { meter: ReturnType<typeof meterSpaceFor> | undefined } {
  const item = state.move === undefined ? undefined : ROUTINE.find((r) => r.moveId === state.move?.moveId);
  const meter = item === undefined ? undefined : meterSpaceFor(item.kind, item.moveId === 'ashva-vadivu');
  return { ...toViewModel(state), meter };
}

const mirrorKit: MirrorKit = {
  // The Right_Panel is planned with the Form_Meter's worst-case room, so the Step_Mode box keeps clear of it (D17).
  plan: (state, w, h) => mirrorRect(state.screen, mirrorSource(state), w, h, state.mode === 'camera' ? 'camera' : 'keyboard'),
  fit: fitBelow,
  step: (state, w, h) => stepPlan(mirrorSource(state), w, h),
  bones: mirrorBones,
  colour: SKELETON_CSS_COLOUR,
};

async function start(stage: HTMLElement): Promise<void> {
  const clock = createMsClock();
  // One adapter for the page: its video element is the one the pose tracker reads and the one the
  // Mirror_View shows. Creating it opens no camera; `start()` does, once per camera session.
  const adapter = createPoseAdapter();
  /** The real camera. Called each time the player chooses Camera, after the notice. */
  const realCamera: CameraFactory = (emit) => {
    // One config, resolved once, for the detector and the bridge, so the Form_Meter reads exactly the
    // thresholds the detector counts with (player-feedback D9). The values are the defaults, as before.
    const thresholds = resolveConfig();
    return {
      source: createCameraPoseSource(adapter),
      bridge: new DetectorBridge(new MoveDetector(thresholds), emit, thresholds),
    };
  };
  // Dev only: `?fixture=` swaps in a replay camera. Always undefined in a production build.
  const replayCamera = await loadDevReplayCamera(window.location.search, clock);
  const camera = replayCamera ?? realCamera;
  const ref: { app?: PulariApp } = {};
  const audio = new AudioEngine(createBrowserAudioContext, () => performance.now());
  // The real speechSynthesis, only in a browser that has it. Local voices only (see speechEngine.ts).
  const browserSpeech = createBrowserSpeech();
  const speech =
    browserSpeech !== undefined
      ? new SpeechEngine(browserSpeech.synth, browserSpeech.makeUtterance, { setDuck: (on) => audio.setDuck(on) })
      : undefined;
  // One update per Phaser frame; the controller reads its own clock (D25).
  const visibility = createDomVisibilityHost();
  // The effects level: read the reduced-motion setting now and on change, pause on a hidden tab.
  const governor = new EffectsGovernor();
  const reducedMotionHost = createDomReducedMotionHost();
  connectEffects(governor, reducedMotionHost, visibility);
  const openingRef: { current?: OpeningMount } = {};
  const scene = new PulariScene(() => {
    ref.app?.controller.update();
    openingRef.current?.update();
  }, governor);
  createPulariGame(stage, scene);
  const dateClock = createDateClock();
  const store = createStreakStore();
  const keyboardHost = createDomKeyboardHost();
  ref.app = bootPulari({
    clock,
    dateClock,
    store,
    keyboardHost,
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
    audio,
    effects: () => governor.level,
    ...(speech !== undefined ? { speech } : {}),
    gestureHost: createDomGestureHost(),
    // A dev replay has no camera video, so it gets no Mirror_View.
    ...(replayCamera === undefined
      ? {
          mirrorVideo: adapter.video,
          createMirror: (video: HTMLVideoElement, onAction: (action: UiAction) => void): MirrorTarget => {
            const view = createMirrorController(document.body, video, mirrorKit, onAction);
            return {
              update: (state, frame, ageMs) =>
                view.update(state, mirrorSkeleton(frame, ageMs, DEFAULT_THRESHOLDS.visibility.min)),
              setOn: (on) => view.setOn(on),
            };
          },
        }
      : {}),
  });
  // The Story_Opening (haunted-story R2). It is not a session state: when the notice is acknowledged
  // the session is already in the mode choice, and the opening is drawn over it. No camera is
  // requested here. It ends by time or Skip (the mode choice is then simply uncovered), by Stop
  // (the existing stop input), or when the session leaves the mode choice by another route.
  const controller = ref.app.controller;
  scene.setOpeningClock(() => clock.nowMs());
  const buildOpening = (ended: () => void): OpeningController => {
    const short = useShortOpening(readStreakRecord(store, dateClock));
    return new OpeningController({
      slots: storySchedule(short),
      now: () => clock.nowMs(),
      reducedMotion: () => reducedMotionHost.matches(),
      typedChars,
      guardMs: OPENING_INPUT_GUARD_MS,
      ghostFadeMs: GHOST_FADE_MS,
      ghostFadeMsReduced: GHOST_FADE_MS_REDUCED,
      onKeyDown: (listener) => keyboardHost.onKeyDown(listener),
      createView: (handlers) => createOpeningView(document.body, handlers),
      scene: {
        hideGhosts: () => scene.hideGhostsForOpening(),
        fadeInGhost: (ghost, ms) => scene.fadeInGhost(ghost as GhostName, ms),
        endGhosts: () => scene.endOpening(),
      },
      ...(speech !== undefined
        ? {
            speech: {
              canSpeak: () => !speech.isSilent && !speech.isMuted && speech.currentVoice !== undefined,
              say: (text: string, rate: number, pitch: number) => speech.say({ kind: 'instruction', text, rate, pitch }),
              cancel: () => speech.cancel(),
            },
          }
        : {}),
      playDrone: () => audio.onOpeningDrone(),
      onDone: () => ended(),
      onStop: () => {
        ended();
        controller.dispatchUiAction('stop');
      },
    });
  };
  openingRef.current = new OpeningMount(buildOpening, controller.renderState.screen);
  controller.onRenderStateChanged((next) => openingRef.current?.onScreen(next.screen));
  // Dev only: a no-op in a production build.
  void loadDevTools(ref.app.controller);
  void loadFormMeterLog(ref.app.controller, clock);
}

const stage = document.getElementById('app');
if (stage) void start(stage);
