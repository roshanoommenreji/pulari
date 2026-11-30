import { createInitialState, dispatch as machineDispatch } from '../session/sessionMachine';
import { toRenderState } from '../session/renderState';
import type { RenderState } from '../session/renderState';
import { readStreakRecord, recordSessionFinished } from '../session/streak';
import type { DateClock, StreakStore } from '../session/streak';
import type { SessionInput, SessionState } from '../session/types';
import type { UiAction } from '../session/viewModel';
import type { MsClock } from './clock';
import type { InputSource } from './input/inputSource';
import type { VisibilityHost } from './visibilityHost';

/**
 * Owns the SessionState and the one millisecond clock. Each `update()` reads
 * the clock once, drains the input source, dispatches those inputs, then
 * dispatches `tick` (D25), then publishes one RenderState to the overlay and
 * the scene. It does not know which mode it is in beyond the input source it
 * was given. Phaser's own time is never used.
 */

type Unsubscribe = () => void;

export interface RenderTarget {
  render(state: RenderState): void;
}

export interface SceneTarget {
  applyRenderState(state: RenderState): void;
}

export interface SessionControllerOptions {
  readonly clock: MsClock;
  readonly dateClock: DateClock;
  readonly store: StreakStore;
  readonly input: InputSource;
  readonly overlay: RenderTarget;
  readonly scene: SceneTarget;
  readonly visibility: VisibilityHost;
  /** Camera mode is wired in task 7.3. Without this hook the choice is ignored. */
  readonly onChooseCamera?: () => void;
  /**
   * The Pose_Source, when camera mode has one attached (task 7.3). Stop calls
   * its `stop()` once (D58). The real source plugs in here.
   */
  readonly poseSource?: { stop(): void };
  /** The session machine's `dispatch`. Injectable so tests can observe the order of calls. */
  readonly dispatch?: (state: SessionState, input: SessionInput, nowMs: number) => SessionState;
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
      return undefined; // handled by the camera hook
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

export class SessionController {
  private readonly options: SessionControllerOptions;
  private readonly step: (state: SessionState, input: SessionInput, nowMs: number) => SessionState;
  private state: SessionState;
  private render: RenderState;
  private hiddenAtMs: number | undefined;
  private readonly subscribers = new Set<(state: RenderState) => void>();
  private readonly unsubscribes: Unsubscribe[];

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

  onRenderStateChanged(callback: (state: RenderState) => void): Unsubscribe {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  /** Once per render frame: drain inputs, then tick, then publish. */
  update(): void {
    const nowMs = this.options.clock.nowMs();
    for (const input of this.options.input.drain()) this.apply(input, nowMs);
    this.apply({ kind: 'tick' }, nowMs);
    this.render = toRenderState(this.state, nowMs);
    this.publish();
  }

  dispatchUiAction(action: UiAction): void {
    if (action === 'chooseCamera') {
      this.options.onChooseCamera?.();
      return;
    }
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
    // Stop (R27.6, R27.7, D58): leaving a session for the title with the notice set.
    if (before.phase !== 'title' && next.phase === 'title' && next.stoppedNotice) {
      this.options.poseSource?.stop();
      this.options.input.releaseKeys?.();
    }
  }

  private publish(): void {
    this.options.overlay.render(this.render);
    this.options.scene.applyRenderState(this.render);
    for (const callback of [...this.subscribers]) callback(this.render);
  }
}
