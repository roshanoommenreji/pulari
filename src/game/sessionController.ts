import type { MoveId, PoseFrame } from '../detector';
import { createInitialState, dispatch as machineDispatch } from '../session/sessionMachine';
import { toRenderState } from '../session/renderState';
import type { GhostId, RenderState } from '../session/renderState';
import { readStreakRecord, recordSessionFinished } from '../session/streak';
import type { DateClock, StreakStore } from '../session/streak';
import type { SessionInput, SessionState } from '../session/types';
import type { UiAction } from '../session/viewModel';
import type { MsClock } from './clock';
import type { DetectorBridge } from './detectorBridge';
import type { InputSource } from './input/inputSource';
import type { DawnPortrait } from '../ui/dawnPortraits';
import type { GhostFate } from './ghostFates';
import { causeOf } from './moveOutcomes';
import type { MoveCause } from './moveOutcomes';
import type { PoseSource, PoseSourceError } from './poseSource';
import { formMeter } from './formMeter';
import type { LeanView } from './leanController';
import type { FormMeterView } from './formMeter';
import type { FormMeterLogInput } from './formMeterLog';
import { shadowFromPoseFrame } from './shadowLayout';
import type { ShadowJoints } from './shadowLayout';
import type { VisibilityHost } from './visibilityHost';

/**
 * Owns the SessionState and the one millisecond clock. Each `update()` reads
 * the clock once, drains the input source, dispatches those inputs, then
 * dispatches `tick` (D25), then publishes one RenderState to the overlay and
 * the scene. It does not know which mode it is in beyond the input source it
 * was given. Phaser's own time is never used.
 */

type Unsubscribe = () => void;

/**
 * A render subscriber. `meter` is the Form_Meter view; `cause` is the cause of the dispatch that
 * left the previous move, if one was left since the last publish (haunted-story S14). Both come
 * beside the RenderState, never inside it.
 */
export type RenderSubscriber = (state: RenderState, meter?: FormMeterView, cause?: MoveCause) => void;

export interface RenderTarget {
  /**
   * `meter` is the Form_Meter view, passed beside the RenderState and never inside it
   * (player-feedback Requirement 1.1). Undefined in keyboard mode and off the playing steps.
   */
  render(state: RenderState, meter?: FormMeterView): void;
  /** The Mute_Button's state. Optional: only the real overlay draws a button. */
  setMuted?(muted: boolean): void;
  /** The Lunge_Hint text to show in the Right_Panel, or undefined to hide it. Optional like `setMuted`. */
  setLungeHint?(text: string | undefined): void;
  /** The Dawn_Result sentence for the dawn Dock_Panel, or undefined to clear it (haunted-story R6.7, R6.8). */
  setDawnResult?(text: string | undefined): void;
  /** The Ghost_Portraits for the dawn Dock_Panel, or undefined to clear them (haunted-story R6.4). Set before the Dawn_Result. */
  setDawnPortraits?(portraits: ReadonlyArray<DawnPortrait> | undefined): void;
}

export interface SceneTarget {
  /**
   * `shadow` is the player's tracked joints in camera mode, passed beside the
   * RenderState so `src/session` never carries pose data (haunted-ui-and-audio
   * Requirement 12.1). Undefined in keyboard mode and when no frame has come.
   */
  applyRenderState(state: RenderState, shadow?: ShadowJoints, meter?: FormMeterView): void;
  /** The Lean_In of the current move's ghost (haunted-story R5). Optional: only the real scene draws it. */
  setLean?(view: LeanView): void;
  /**
   * The fate of each ghost, given once when the dawn begins and cleared (undefined) on the return to the
   * title (haunted-story R6.1). Optional: only the real scene draws the escape.
   */
  setGhostFates?(fates: Readonly<Record<GhostId, GhostFate>> | undefined): void;
}

/**
 * The Mirror_View (player-feedback Requirement 2). It gets the Live_Frame beside the RenderState,
 * as the scene gets the Shadow, so `src/session` never carries pose data. `frame` is undefined in
 * keyboard mode and when no frame has come; `ageMs` is the time since that frame arrived.
 */
export interface MirrorTarget {
  update(state: RenderState, frame: PoseFrame | undefined, ageMs: number): void;
  /** The Camera view toggle's state, set by the caller. Not session state. */
  setOn?(on: boolean): void;
}

/** The part of the DetectorBridge the controller calls. */
export type CameraBridge = Pick<
  DetectorBridge,
  | 'startFraming'
  | 'startCalibration'
  | 'startMoveCalibration'
  | 'setGentler'
  | 'setSupportAid'
  | 'processFrame'
  | 'tick'
  | 'reset'
> &
  /** What the Form_Meter reads. Optional so a camera without them (a replay, a test fake) simply has no meter. */
  Partial<Pick<DetectorBridge, 'holdPhase' | 'getThresholds' | 'getCalibrationProfile'>>;

export interface CameraParts {
  readonly source: PoseSource;
  readonly bridge: CameraBridge;
}

export type CameraFactory = (emit: (input: SessionInput) => void) => CameraParts;

/** What one camera session holds. Replaced or cleared when the camera is left. */
interface CameraSession {
  readonly parts: CameraParts | undefined;
  readonly offs: Array<() => void>;
  /** The latest frame and when it arrived, for the player Shadow. */
  latestFrame?: PoseFrame;
  latestFrameAtMs?: number;
  /** The last Form_Meter view and its Move, so a frame that cannot be measured keeps it. */
  lastMeter?: { readonly moveId: MoveId; readonly view: FormMeterView };
}

export interface SessionControllerOptions {
  readonly clock: MsClock;
  readonly dateClock: DateClock;
  readonly store: StreakStore;
  readonly input: InputSource;
  readonly overlay: RenderTarget;
  readonly scene: SceneTarget;
  readonly visibility: VisibilityHost;
  /** The Mirror_View, when the page has one. Gets the latest frame on every publish. */
  readonly mirror?: MirrorTarget;
  /**
   * Builds the camera parts for one camera session: a fresh Pose_Source and a
   * DetectorBridge whose outputs go to `emit`. Called each time the player
   * chooses Camera (after the notice). Without it, choosing Camera ends in the
   * keyboard offer, so the player is never stranded.
   */
  readonly camera?: CameraFactory;
  /** The session machine's `dispatch`. Injectable so tests can observe the order of calls. */
  readonly dispatch?: (state: SessionState, input: SessionInput, nowMs: number) => SessionState;
}

/**
 * Dev only: a camera factory that replays the fixtures named by `?fixture=` (R21, R22).
 * `src/dev` is reached only through this dynamic import behind `import.meta.env.DEV`,
 * which Vite replaces with `false` in a production build, so the bundler drops it.
 */
export async function loadDevReplayCamera(
  search: string,
  clock: MsClock,
): Promise<CameraFactory | undefined> {
  if (import.meta.env.DEV) {
    const dev = await import('../dev/replayCamera');
    return dev.createReplayCameraFromQuery(search, clock);
  }
  return undefined;
}

/** How a Move ended, with the values in force when it ended. */
export interface CaptureMoveEnd {
  readonly moveId: MoveId;
  readonly kind: 'completed' | 'skipped';
  readonly gentler: boolean;
  readonly supportAid: boolean;
  readonly mode: 'camera' | 'keyboard';
  /** The Move reached its playing step. */
  readonly reachedPlaying: boolean;
  /** Recalibration failed three times and the Move ran on the previous profile. */
  readonly usedPreviousProfile: boolean;
}

/**
 * Dev only: watches a camera session so a Move's frames can be offered as a fixture.
 * The controller calls it only when one is set; in production none is ever set.
 */
export interface CaptureObserver {
  /** A camera session started with this Pose_Source. */
  cameraStarted(source: PoseSource): void;
  /** A Move's intro card appeared. */
  moveStarted(moveId: MoveId): void;
  /** The Move's recalibration began (the detector was told to calibrate). */
  recalibrationStarted(moveId: MoveId): void;
  /** A frame, before the detector bridge sees it. */
  frame(frame: PoseFrame): void;
  /** An input the detector bridge emitted, while the frame that caused it is the latest frame. */
  cameraInput(input: SessionInput): void;
  /** The Move ended by completion or skip. */
  moveEnded(end: CaptureMoveEnd): void;
  /** The Move ended some other way (Stop, camera lost, new session). Nothing is saved. */
  moveAbandoned(): void;
}

/**
 * Dev only: turns on fixture capture. `src/dev` is reached only through this dynamic
 * import behind `import.meta.env.DEV`, so a production build drops it.
 */
export async function loadDevTools(controller: SessionController): Promise<void> {
  if (import.meta.env.DEV) {
    const dev = await import('../dev/captureBridge');
    dev.installDevTools(controller);
  }
}

/**
 * Dev only: turns on the once-per-second Form_Meter console log. `./formMeterLog` is reached
 * only through this dynamic import behind `import.meta.env.DEV`, so a production build drops it.
 */
export async function loadFormMeterLog(controller: SessionController, clock: MsClock): Promise<void> {
  if (import.meta.env.DEV) {
    const dev = await import('./formMeterLog');
    controller.setMeterLogger(dev.createFormMeterLog(clock));
  }
}

/** The session input a UI action stands for in the current render, if any. */
export function uiActionToInput(action: UiAction, render: RenderState): SessionInput | undefined {
  switch (action) {
    case 'begin':
      return { kind: 'startSession' };
    case 'acknowledge':
      return { kind: 'acknowledgeNotice' };
    case 'chooseKeyboard':
      return { kind: 'chooseMode', mode: 'keyboard' };
    case 'chooseCamera':
      return { kind: 'chooseMode', mode: 'camera' };
    case 'ready':
      return { kind: 'moveReady' };
    case 'skip':
      return { kind: 'skip' };
    case 'gentler':
      return { kind: 'setGentler' };
    case 'toggleSupportAid':
      return { kind: 'setSupportAid', on: !render.supportAid };
    case 'continue':
      return { kind: 'continueToTitle' };
    case 'stop':
      return { kind: 'stop' };
    default:
      return undefined;
  }
}

/** Phases that need the camera. Breath and dawn use no pose result (R6), so the camera is off there. */
const CAMERA_PHASES: ReadonlySet<SessionState['phase']> = new Set<SessionState['phase']>([
  'cameraSetup',
  'framing',
  'calibrating',
  'kalari',
  'yoga',
]);

function errorToInput(error: PoseSourceError): SessionInput {
  return error.kind === 'camera-lost'
    ? { kind: 'cameraLost' }
    : { kind: 'cameraFailed', reason: error.kind };
}

export class SessionController {
  private readonly options: SessionControllerOptions;
  private readonly step: (state: SessionState, input: SessionInput, nowMs: number) => SessionState;
  private state: SessionState;
  private render: RenderState;
  private hiddenAtMs: number | undefined;
  private session: CameraSession | undefined;
  /** Camera results waiting for the next update, in arrival order. */
  private readonly cameraQueue: SessionInput[] = [];
  private readonly subscribers = new Set<RenderSubscriber>();
  /**
   * The cause of the first dispatch since the last publish that took the routine away from a move
   * (haunted-story S14). Passed beside the RenderState on the next publish, then cleared.
   */
  private advanceCause: MoveCause | undefined;
  private readonly unsubscribes: Unsubscribe[];
  /** Dev only. Never set in production. */
  private capture: CaptureObserver | undefined;
  /** Dev only. Never set in production. */
  private meterLog: ((input: FormMeterLogInput) => void) | undefined;

  constructor(options: SessionControllerOptions) {
    this.options = options;
    this.step = options.dispatch ?? machineDispatch;
    const nowMs = options.clock.nowMs();
    this.state = createInitialState(readStreakRecord(options.store, options.dateClock));
    this.render = toRenderState(this.state, nowMs);
    this.unsubscribes = [
      options.visibility.onHidden(() => {
        this.hiddenAtMs ??= this.options.clock.nowMs();
      }),
      options.visibility.onVisible(() => this.onVisible()),
    ];
    this.publish();
  }

  get renderState(): RenderState {
    return this.render;
  }

  /** `meter` is the same Form_Meter view the overlay got, passed beside the state (player-feedback R4.9). */
  onRenderStateChanged(callback: RenderSubscriber): Unsubscribe {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  /** Once per render frame: drain inputs, then tick, then publish. */
  update(): void {
    const nowMs = this.options.clock.nowMs();
    for (const input of this.options.input.drain()) this.apply(input, nowMs);
    // Camera results first (frames queued since the last update), then the
    // detector's own timers, then the machine's tick (D25).
    this.flushCameraInputs(nowMs);
    this.session?.parts?.bridge.tick(nowMs);
    this.flushCameraInputs(nowMs);
    this.apply({ kind: 'tick' }, nowMs);
    this.render = toRenderState(this.state, nowMs);
    this.publish();
  }

  /** Dev only (see `loadFormMeterLog`). */
  setMeterLogger(logger: ((input: FormMeterLogInput) => void) | undefined): void {
    this.meterLog = logger;
  }

  /** Dev only (see `loadDevTools`). */
  setCaptureObserver(observer: CaptureObserver | undefined): void {
    this.capture = observer;
  }

  dispatchUiAction(action: UiAction): void {
    const input = uiActionToInput(action, this.render);
    if (input === undefined) return;
    const nowMs = this.options.clock.nowMs();
    this.apply(input, nowMs);
    this.render = toRenderState(this.state, nowMs);
    this.publish();
  }

  dispose(): void {
    for (const off of this.unsubscribes) off();
    this.unsubscribes.length = 0;
    this.endCamera();
    this.subscribers.clear();
    this.options.input.dispose();
  }

  private onVisible(): void {
    const hiddenAt = this.hiddenAtMs;
    this.hiddenAtMs = undefined;
    if (hiddenAt === undefined) return;
    const nowMs = this.options.clock.nowMs();
    const byMs = nowMs - hiddenAt;
    if (byMs > 0) this.apply({ kind: 'shiftTime', byMs }, nowMs);
    this.render = toRenderState(this.state, nowMs);
    this.publish();
  }

  /** One dispatch. The streak is recorded exactly once, on the transition into dawn (D36). */
  private apply(input: SessionInput, nowMs: number): void {
    const before = this.state;
    let next = this.step(before, input, nowMs);
    if (before.phase !== 'dawn' && next.phase === 'dawn') {
      const record = recordSessionFinished(this.options.store, this.options.dateClock, next.streak);
      next = { ...next, streak: record };
    }
    this.state = next;
    // The first dispatch of this publish that leaves a move names why (S14).
    if (
      this.advanceCause === undefined &&
      before.activeMove !== undefined &&
      next.activeMove?.moveId !== before.activeMove.moveId
    ) {
      this.advanceCause = causeOf(input);
    }
    this.syncCamera(before, next);
    this.observeMoves(before, next, input);
    // Stop (R27.6, R27.7, D58): leaving a session for the title with the notice set.
    if (before.phase !== 'title' && next.phase === 'title' && next.stoppedNotice) {
      this.options.input.releaseKeys?.();
    }
  }

  // ---- camera mode -----------------------------------------------------------

  private flushCameraInputs(nowMs: number): void {
    while (this.cameraQueue.length > 0) {
      const input = this.cameraQueue.shift();
      if (input !== undefined) this.apply(input, nowMs);
    }
  }

  /**
   * Starts, drives and ends the camera session from the state change a
   * dispatch made. The machine decides; this only follows it.
   */
  private syncCamera(before: SessionState, next: SessionState): void {
    const wanted = next.mode === 'camera' && CAMERA_PHASES.has(next.phase);
    if (!wanted) {
      this.endCamera();
      return;
    }
    if (this.session === undefined && next.phase === 'cameraSetup' && before.phase !== 'cameraSetup') {
      this.startCamera();
    }
    const bridge = this.session?.parts?.bridge;
    if (bridge === undefined) return;
    if (next.phase === 'framing' && before.phase !== 'framing') bridge.startFraming();
    if (
      next.phase === 'calibrating' &&
      (before.phase !== 'calibrating' ||
        (before.calibrationRetryAtMs !== undefined && next.calibrationRetryAtMs === undefined))
    ) {
      bridge.startCalibration();
    }
    const move = next.activeMove;
    if (move?.subState === 'recalibrating' && before.activeMove?.subState !== 'recalibrating') {
      bridge.startMoveCalibration(move.moveId);
      this.capture?.recalibrationStarted(move.moveId);
    }
    if (next.gentler !== before.gentler) bridge.setGentler(next.gentler);
    if (next.supportAid !== before.supportAid) bridge.setSupportAid(next.supportAid);
  }

  /** Tells the dev capture observer when a Move starts and how it ended. A no-op without one. */
  private observeMoves(before: SessionState, next: SessionState, input: SessionInput): void {
    const capture = this.capture;
    if (capture === undefined) return;
    const was = before.activeMove;
    const now = next.activeMove;
    if (was !== undefined && (now === undefined || now.moveId !== was.moveId)) {
      // The machine goes straight to the next Move: a skip or an auto skip (tick) is a
      // skip; a rep or hold input that ends the Move is a completion.
      const ending =
        input.kind === 'skip' || input.kind === 'tick'
          ? 'skipped'
          : input.kind === 'repProgress' || input.kind === 'holdProgress' || input.kind === 'holdDone'
            ? 'completed'
            : undefined;
      if (ending === undefined || before.mode === undefined) {
        capture.moveAbandoned();
      } else {
        capture.moveEnded({
          moveId: was.moveId,
          kind: ending,
          gentler: before.gentler,
          supportAid: before.supportAid,
          mode: before.mode,
          reachedPlaying:
            was.subState === 'playing' || was.subState === 'hinted' || was.subState === 'offer',
          usedPreviousProfile: was.usedPreviousProfile,
        });
      }
    }
    if (now !== undefined && (was === undefined || was.moveId !== now.moveId)) {
      capture.moveStarted(now.moveId);
    }
  }

  private startCamera(): void {
    const offs: Array<() => void> = [];
    if (this.options.camera === undefined) {
      // No camera is wired: end in the keyboard offer.
      this.session = { parts: undefined, offs };
      this.cameraQueue.push({ kind: 'cameraFailed', reason: 'model-load-failed' });
      return;
    }
    const emit = (input: SessionInput): void => {
      if (this.session !== session) return;
      this.capture?.cameraInput(input);
      this.cameraQueue.push(input);
    };
    const parts = this.options.camera(emit);
    const session: CameraSession = { parts, offs };
    this.session = session;
    this.capture?.cameraStarted(parts.source);
    offs.push(
      parts.source.onFrame((frame) => {
        if (this.session !== session) return;
        session.latestFrame = frame;
        session.latestFrameAtMs = this.options.clock.nowMs();
        this.capture?.frame(frame);
        parts.bridge.processFrame(frame);
      }),
      parts.source.onError((error) => {
        if (this.session === session) this.cameraQueue.push(errorToInput(error));
      }),
    );
    parts.source.start().then(
      () => {
        if (this.session === session) this.cameraQueue.push({ kind: 'cameraReady' });
      },
      () => {
        if (this.session === session) {
          this.cameraQueue.push({ kind: 'cameraFailed', reason: 'model-load-failed' });
        }
      },
    );
  }

  /**
   * Leaves camera mode: callbacks off, source stopped once, bridge reset, and
   * anything it still had queued dropped (D58). Safe to call again.
   */
  private endCamera(): void {
    const session = this.session;
    if (session === undefined) return;
    this.session = undefined;
    for (const off of session.offs) off();
    this.cameraQueue.length = 0;
    session.parts?.source.stop();
    session.parts?.bridge.reset();
  }

  /** The Shadow for this publish: camera mode only, from the latest frame (Requirement 12.1). */
  private buildShadow(): ShadowJoints | undefined {
    const session = this.session;
    if (this.render.mode !== 'camera' || session?.latestFrame === undefined) return undefined;
    const ageMs = this.options.clock.nowMs() - (session.latestFrameAtMs ?? 0);
    return shadowFromPoseFrame(session.latestFrame, ageMs);
  }

  /** The Live_Frame for the Mirror_View: camera mode only, from the latest frame. */
  private publishMirror(): void {
    const mirror = this.options.mirror;
    if (mirror === undefined) return;
    const session = this.session;
    const frame = this.render.mode === 'camera' ? session?.latestFrame : undefined;
    const ageMs = frame === undefined ? 0 : this.options.clock.nowMs() - (session?.latestFrameAtMs ?? 0);
    mirror.update(this.render, frame, ageMs);
  }

  /**
   * The Form_Meter for this publish: camera mode, on a Move's running steps, from the latest frame
   * and the thresholds, profile and hold phase the detector bridge is using (player-feedback D8, D9).
   * Undefined in keyboard mode, before a frame, or when the bridge cannot say.
   */
  private buildMeter(): FormMeterView | undefined {
    const session = this.session;
    const move = this.render.move;
    const bridge = session?.parts?.bridge;
    if (this.render.mode !== 'camera' || session === undefined || move === undefined) return undefined;
    if (move.subState !== 'playing' && move.subState !== 'hinted' && move.subState !== 'offer') return undefined;
    const frame = session.latestFrame;
    if (frame === undefined || bridge?.getThresholds === undefined) return undefined;
    const previous = session.lastMeter?.moveId === move.moveId ? session.lastMeter.view : undefined;
    const view = formMeter(
      move.moveId,
      'standing',
      frame,
      bridge.getThresholds(),
      bridge.getCalibrationProfile?.(),
      bridge.holdPhase?.(),
      move.side,
      previous,
      this.render.supportAid,
    );
    session.lastMeter = { moveId: move.moveId, view };
    this.meterLog?.({
      moveId: move.moveId,
      side: move.side,
      frame,
      thresholds: bridge.getThresholds(),
      profile: bridge.getCalibrationProfile?.(),
      view,
    });
    return view;
  }

  private publish(): void {
    const meter = this.buildMeter();
    this.options.overlay.render(this.render, meter);
    this.options.scene.applyRenderState(this.render, this.buildShadow(), meter);
    this.publishMirror();
    const cause = this.advanceCause;
    this.advanceCause = undefined;
    for (const callback of [...this.subscribers]) {
      if (cause === undefined) callback(this.render, meter);
      else callback(this.render, meter, cause);
    }
  }
}
