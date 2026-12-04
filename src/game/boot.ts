import { createInitialState } from '../session/sessionMachine';
import { DAWN_PORTRAIT_LABEL, LEAN_LINE, LUNGE_HINT, PHASE_BREATH_LINE, PHASE_YOGA_LINE } from '../session/texts';
import { toRenderState } from '../session/renderState';
import type { GhostId, RenderState } from '../session/renderState';
import type { DateClock, StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import type { AudioEngine } from './audio/audioEngine';
import type { GestureHost } from './audio/gestureHost';
import type { MsClock } from './clock';
import type { EffectsLevel } from './effectsLevel';
import { LeanController, NO_LEAN } from './leanController';
import type { LeanView } from './leanController';
import { cues } from './cues';
import { GHOST_ORDER, ghostFates as computeGhostFates } from './ghostFates';
import type { GhostFate } from './ghostFates';
import { EMPTY_MOVE_OUTCOMES, NO_CAUSE, moveOutcomes as foldMoveOutcomes } from './moveOutcomes';
import type { MoveOutcomeMemory } from './moveOutcomes';
import type { KeyboardHost } from './input/keyboardHost';
import { KeyboardInputSource } from './input/keyboardInputSource';
import { SessionController } from './sessionController';
import type { CameraFactory, MirrorTarget, RenderTarget, SceneTarget } from './sessionController';
import type { SpeechEngine } from './speechEngine';
import { DAWN_SPEECH_DELAY_MS, EMPTY_SPEECH_MEMORY, lungeHintVisible, speechFor, speechForDawn } from './speechFor';
import { DelayedSay } from './delayedSay';
import { dawnResult } from './dawnResult';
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
  /** The current effects level, for the Lean_In (`still` under Reduced_Motion). Defaults to `full`. */
  readonly effects?: () => EffectsLevel;
}

function isPhaseLine(text: string | undefined): boolean {
  return text === PHASE_YOGA_LINE || text === PHASE_BREATH_LINE;
}

export interface PulariApp {
  readonly controller: SessionController;
  /** The moves completed or skipped so far this session (empty after a reset). */
  moveOutcomes(): MoveOutcomeMemory;
  /**
   * The three Ghost_Fates, decided once on the edge into dawn. `undefined` before dawn and after
   * any reset, Stop or Esc, so nothing before dawn has a fate (haunted-story Requirement 4.10).
   */
  ghostFates(): Readonly<Record<GhostId, GhostFate>> | undefined;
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
  // The Move_Tracker (haunted-story Requirement 4, S14): one memory per session. The controller
  // names the cause of the dispatch that left a move; the fates are decided once, on the edge into
  // dawn, and dropped on any return to the title (reset, Stop, Esc), so nothing before dawn has one.
  let outcomes: MoveOutcomeMemory = EMPTY_MOVE_OUTCOMES;
  let fates: Readonly<Record<GhostId, GhostFate>> | undefined;
  {
    let last = controller.renderState;
    controller.onRenderStateChanged((next, _meter, cause) => {
      outcomes = foldMoveOutcomes(last, next, cause ?? NO_CAUSE, outcomes);
      if (next.screen === 'title') {
        fates = undefined;
        deps.scene.setGhostFates?.(undefined);
        overlayRef.target?.setDawnPortraits?.(undefined);
        overlayRef.target?.setDawnResult?.(undefined);
      } else if (next.screen === 'dawn' && last.screen !== 'dawn') {
        const decided = computeGhostFates(outcomes);
        fates = decided;
        // The scene gets the fates as data: a banished ghost dissolves, an escaped one retreats (R6.1).
        deps.scene.setGhostFates?.(decided);
        // The portraits first, so the one redraw that the Dawn_Result causes draws both (R6.4).
        overlayRef.target?.setDawnPortraits?.(
          GHOST_ORDER.map((ghost) => ({ ghost, fate: decided[ghost], label: DAWN_PORTRAIT_LABEL[decided[ghost]] })),
        );
        // Shown at once, spoken or not (haunted-story R6.8).
        overlayRef.target?.setDawnResult?.(dawnResult(decided));
      }
      last = next;
    });
  }
  const speech = deps.speech;
  if (speech !== undefined) deps.gestureHost?.onFirstGesture(() => speech.onFirstGesture());
  // The planner runs even without a speech engine: its per-kind memory also limits how often the
  // Lunge_Hint is shown (player-feedback R4.5, R4.6), so the spoken and shown hint share one limit.
  {
    let memory: SpeechMemory = EMPTY_SPEECH_MEMORY;
    let before = controller.renderState;
    let wasBlocked = false;
    let hintShown = false;
    // The Dawn_Result is spoken 1.5 s after dawn starts, on the injected clock, and never after a
    // reset, Stop or Esc (haunted-story R6.7, R6.13).
    const dawnSay = new DelayedSay(speech, deps.clock);
    controller.onRenderStateChanged((next, meter) => {
      const nowMs = deps.clock.nowMs();
      if (next.screen !== 'dawn') dawnSay.cancel();
      const dawnLine = speechForDawn(before, next, fates);
      if (dawnLine !== undefined) dawnSay.schedule(dawnLine, DAWN_SPEECH_DELAY_MS);
      dawnSay.poll();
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
  // The Lean_In (haunted-story Requirement 5): the controller reads each published state, the scene
  // draws the leaned ghost and the porch lamps, the audio raises the night drone, and a Lean_Line is
  // spoken at most once per move. Mute and a missing voice skip only the line; the picture and the
  // drone follow the same view. Stop and Esc reach the title, where the controller resets at once.
  let leanView: LeanView = NO_LEAN;
  {
    const lean = new LeanController({
      effects: deps.effects ?? (() => 'full'),
      onLeanBegin: (ghost, _moveId, balanceHold) => {
        if (balanceHold || muted || speech === undefined) return;
        const utterance = { kind: 'instruction', text: LEAN_LINE[ghost] } as const;
        if (isPhaseLine(speech.speakingText)) speech.sayAfterCurrent(utterance);
        else speech.say(utterance);
      },
    });
    controller.onRenderStateChanged((next) => {
      leanView = lean.update(next, deps.clock.nowMs());
      deps.scene.setLean?.(leanView);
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
      audio.onLean(leanView.pose.droneDb);
      audio.onAmbience(next.story.sunHeight, next.story.phase);
      previous = next;
    });
  }
  return { controller, moveOutcomes: () => outcomes, ghostFates: () => fates };
}
