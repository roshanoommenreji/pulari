import { createInitialState } from '../session/sessionMachine';
import { LUNGE_HINT, PHASE_BREATH_LINE, PHASE_YOGA_LINE } from '../session/texts';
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
import type { CameraFactory, MirrorTarget, RenderTarget, SceneTarget } from './sessionController';
import type { SpeechEngine } from './speechEngine';
import { EMPTY_SPEECH_MEMORY, lungeHintVisible, speechFor } from './speechFor';
import type { SpeechMemory } from './speechFor';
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
  /** The spoken-guidance engine. Built by the composition root; absent in tests and without a browser. */
  readonly speech?: SpeechEngine;
  /**
   * The Camera_Source's existing video element (`adapter.video`), for the Mirror_View. It is only
   * handed on, never cloned, re-sourced or stopped here. Needed with `createMirror`.
   */
  readonly mirrorVideo?: HTMLVideoElement;
  /** Builds the Mirror_View around `mirrorVideo`. `onAction` forwards its Camera view button. */
  readonly createMirror?: (video: HTMLVideoElement, onAction: (action: UiAction) => void) => MirrorTarget;
}

function isPhaseLine(text: string | undefined): boolean {
  return text === PHASE_YOGA_LINE || text === PHASE_BREATH_LINE;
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
    deps.speech?.setMuted(muted);
    overlayRef.target?.setMuted?.(muted);
  };

  // The Camera view is presentation too: the button and the V key land here, never in the session
  // machine. The flag lives in memory only and is on at every session start (player-feedback R2.8).
  let mirrorOn = true;
  const mirrorRef: { target?: MirrorTarget } = {};
  const setMirror = (on: boolean): void => {
    mirrorOn = on;
    mirrorRef.target?.setOn?.(on);
  };
  const toggleMirror = (): void => setMirror(!mirrorOn);

  const keyboard = new KeyboardInputSource({
    host: deps.keyboardHost,
    clock: deps.clock,
    getRenderState: () => ref.controller?.renderState ?? initial,
    onToggleMute: toggleMute,
    onToggleMirror: toggleMirror,
  });

  const overlay = deps.createOverlay((action) => {
    if (action === 'toggleMute') toggleMute();
    else if (action === 'toggleMirror') toggleMirror();
    else ref.controller?.dispatchUiAction(action);
  });
  if (deps.mirrorVideo !== undefined && deps.createMirror !== undefined) {
    mirrorRef.target = deps.createMirror(deps.mirrorVideo, (action) => {
      if (action === 'toggleMirror') toggleMirror();
    });
    mirrorRef.target.setOn?.(mirrorOn);
  }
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
    ...(mirrorRef.target !== undefined ? { mirror: mirrorRef.target } : {}),
  });
  ref.controller = controller;
  // A new session starts when the player leaves the title: the Camera view is on again.
  let sessionScreen = controller.renderState.screen;
  controller.onRenderStateChanged((next) => {
    if (sessionScreen === 'title' && next.screen !== 'title') setMirror(true);
    sessionScreen = next.screen;
  });
  const speech = deps.speech;
  if (speech !== undefined) deps.gestureHost?.onFirstGesture(() => speech.onFirstGesture());
  // The planner runs even without a speech engine: its per-kind memory also limits how often the
  // Lunge_Hint is shown (player-feedback R4.5, R4.6), so the spoken and shown hint share one limit.
  {
    let memory: SpeechMemory = EMPTY_SPEECH_MEMORY;
    let before = controller.renderState;
    let wasBlocked = false;
    let hintShown = false;
    controller.onRenderStateChanged((next, meter) => {
      const nowMs = deps.clock.nowMs();
      // Stop or Esc back to the title ends the session: cancel any speech.
      if (before.screen !== 'title' && next.screen === 'title') speech?.cancel();
      const blocked = meter?.kind === 'rep' && meter.lungeBlocked;
      const lunge = meter === undefined ? undefined : { prevBlocked: wasBlocked, blocked };
      const result = speechFor(before, next, nowMs, { ...memory, speaking: speech?.isSpeaking ?? false }, lunge);
      memory = result.memory;
      if (speech !== undefined) {
        for (const utterance of result.utterances) {
          // A phase line that is still speaking is not cut off by a later line (haunted-story R3.4):
          // the later line waits for it. Counts are still dropped, by the planner and the engine.
          const phaseSpeaking = isPhaseLine(speech.speakingText);
          if (phaseSpeaking && !isPhaseLine(utterance.text)) speech.sayAfterCurrent(utterance);
          else speech.say(utterance);
        }
      }
      const show = lungeHintVisible(memory, nowMs);
      if (show !== hintShown) {
        hintShown = show;
        overlayRef.target?.setLungeHint?.(show ? LUNGE_HINT : undefined);
      }
      wasBlocked = blocked;
      before = next;
    });
  }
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
