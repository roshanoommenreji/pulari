import type { RenderState } from '../../session/renderState';
import type { SessionInput } from '../../session/types';
import type { MsClock } from '../clock';
import type { InputSource } from './inputSource';
import type { KeyboardHost } from './keyboardHost';
import {
  advanceKeyboard,
  createKeyboardLogicState,
  keyDown,
  keyUp,
  releaseAll,
} from './keyboardLogic';
import type { KeyboardLogicState, KeyboardStep } from './keyboardLogic';

export interface KeyboardInputSourceOptions {
  readonly host: KeyboardHost;
  readonly clock: MsClock;
  /** The latest render state, so the source knows the screen, Move and prompted side. */
  readonly getRenderState: () => RenderState;
  /** Called once per M key press (not on repeat). Mute is not a session input. */
  readonly onToggleMute?: () => void;
  /** Called once per V key press (not on repeat). The Camera view is not a session input. */
  readonly onToggleMirror?: () => void;
}

/**
 * Thin listener over the pure keyboard logic. It owns the logic state and a
 * queue of inputs; `drain()` also advances the hold timer.
 */
export class KeyboardInputSource implements InputSource {
  private readonly options: KeyboardInputSourceOptions;
  private state: KeyboardLogicState;
  private queue: SessionInput[] = [];
  private readonly unsubscribes: Array<() => void>;

  constructor(options: KeyboardInputSourceOptions) {
    this.options = options;
    this.state = createKeyboardLogicState(options.getRenderState(), options.clock.nowMs());
    this.unsubscribes = [
      options.host.onKeyDown((e) => {
        const step = keyDown(this.state, e, this.render(), this.now());
        this.apply(step);
        if (step.toggleMute === true) this.options.onToggleMute?.();
        if (step.toggleMirror === true) this.options.onToggleMirror?.();
        if (step.handled) e.preventDefault();
      }),
      options.host.onKeyUp((e) => this.apply(keyUp(this.state, e, this.render(), this.now()))),
      options.host.onBlur(() => this.apply(releaseAll(this.state, this.render(), this.now()))),
      options.host.onHidden(() => this.apply(releaseAll(this.state, this.render(), this.now()))),
    ];
  }

  drain(): SessionInput[] {
    this.apply(advanceKeyboard(this.state, this.render(), this.now()));
    const out = this.queue;
    this.queue = [];
    return out;
  }

  releaseKeys(): void {
    this.apply(releaseAll(this.state, this.render(), this.now()));
  }

  dispose(): void {
    for (const off of this.unsubscribes) off();
    this.unsubscribes.length = 0;
    this.queue = [];
  }

  private render(): RenderState {
    return this.options.getRenderState();
  }

  private now(): number {
    return this.options.clock.nowMs();
  }

  private apply(step: KeyboardStep): void {
    this.state = step.state;
    this.queue.push(...step.inputs);
  }
}
