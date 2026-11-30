import { describe, expect, it } from 'vitest';
import type { RenderState } from '../session/renderState';
import { dispatch as machineDispatch } from '../session/sessionMachine';
import type { StreakStore } from '../session/streak';
import type { SessionInput } from '../session/types';
import type { UiAction } from '../session/viewModel';
import type { InputSource } from './input/inputSource';
import { SessionController } from './sessionController';
import type { SessionControllerOptions } from './sessionController';
import type { VisibilityHost } from './visibilityHost';

interface Harness {
  readonly controller: SessionController;
  readonly log: string[];
  readonly overlay: RenderState[];
  readonly scene: RenderState[];
  readonly writes: string[];
  readonly queue: SessionInput[];
  advance(ms: number): void;
  hide(): void;
  show(): void;
}

function harness(opts: { stored?: string; failWrite?: boolean } = {}): Harness {
  let now = 1000;
  const log: string[] = [];
  const overlay: RenderState[] = [];
  const scene: RenderState[] = [];
  const writes: string[] = [];
  const queue: SessionInput[] = [];
  const hiddenListeners = new Set<() => void>();
  const visibleListeners = new Set<() => void>();

  const store: StreakStore = {
    read: () => opts.stored ?? null,
    write(value) {
      if (opts.failWrite === true) throw new Error('storage full');
      writes.push(value);
    },
  };
  const input: InputSource = {
    drain() {
      log.push('drain');
      return queue.splice(0, queue.length);
    },
    dispose() {
      log.push('dispose');
    },
  };
  const visibility: VisibilityHost = {
    onHidden(l) {
      hiddenListeners.add(l);
      return () => hiddenListeners.delete(l);
    },
    onVisible(l) {
      visibleListeners.add(l);
      return () => visibleListeners.delete(l);
    },
  };
  const options: SessionControllerOptions = {
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    input,
    overlay: { render: (s) => overlay.push(s) },
    scene: { applyRenderState: (s) => scene.push(s) },
    visibility,
    dispatch(state, i, nowMs) {
      log.push(i.kind);
      return machineDispatch(state, i, nowMs);
    },
  };
  return {
    controller: new SessionController(options),
    log,
    overlay,
    scene,
    writes,
    queue,
    advance: (ms) => {
      now += ms;
    },
    hide: () => hiddenListeners.forEach((l) => l()),
    show: () => visibleListeners.forEach((l) => l()),
  };
}

/** Plays a keyboard session through button actions until dawn. */
function playToDawn(h: Harness): void {
  const act = (a: UiAction): void => {
    h.advance(500); // past the 400 ms Input_Guard
    h.controller.dispatchUiAction(a);
  };
  act('begin');
  act('acknowledge');
  act('chooseKeyboard');
  for (let i = 0; i < 60 && h.controller.renderState.screen !== 'dawn'; i++) {
    const r = h.controller.renderState;
    if (r.screen === 'move' && r.move?.subState === 'intro') act('ready');
    else act('skip');
  }
}

describe('SessionController', () => {
  it('publishes the first render state to the overlay and the scene at construction', () => {
    const h = harness();
    expect(h.controller.renderState.screen).toBe('title');
    expect(h.overlay).toHaveLength(1);
    expect(h.scene).toHaveLength(1);
  });

  it('drains the input source before it dispatches tick, and applies drained inputs in order', () => {
    const h = harness();
    h.queue.push({ kind: 'startSession' }, { kind: 'acknowledgeNotice' });
    h.log.length = 0;
    h.controller.update();
    expect(h.log).toEqual(['drain', 'startSession', 'acknowledgeNotice', 'tick']);
  });

  it('publishes to overlay, scene and subscribers once per update, and stops after unsubscribe', () => {
    const h = harness();
    const seen: RenderState[] = [];
    const off = h.controller.onRenderStateChanged((s) => seen.push(s));
    h.controller.update();
    expect(seen).toHaveLength(1);
    expect(h.overlay).toHaveLength(2);
    expect(h.scene).toHaveLength(2);
    off();
    h.controller.update();
    expect(seen).toHaveLength(1);
  });

  it('forwards each UI action as the matching session input', () => {
    const h = harness();
    const forwarded: Array<[UiAction, string]> = [
      ['begin', 'startSession'],
      ['acknowledge', 'acknowledgeNotice'],
      ['chooseKeyboard', 'chooseMode'],
    ];
    for (const [action, kind] of forwarded) {
      h.advance(500);
      h.log.length = 0;
      h.controller.dispatchUiAction(action);
      expect(h.log).toEqual([kind]);
    }
    expect(h.controller.renderState.screen).toBe('move');
    h.advance(500);
    h.log.length = 0;
    h.controller.dispatchUiAction('ready');
    h.controller.dispatchUiAction('gentler');
    h.controller.dispatchUiAction('toggleSupportAid');
    h.controller.dispatchUiAction('skip');
    h.controller.dispatchUiAction('stop');
    expect(h.log).toEqual(['moveReady', 'setGentler', 'setSupportAid', 'skip', 'stop']);
    expect(h.controller.renderState.screen).toBe('title');
    expect(h.controller.renderState.stoppedNotice).toBe(true);
  });

  it('calls the camera hook for chooseCamera and dispatches nothing', () => {
    let calls = 0;
    const log: string[] = [];
    const controller = new SessionController({
      clock: { nowMs: () => 1 },
      dateClock: { now: () => new Date(2026, 9, 31) },
      store: { read: () => null, write: () => undefined },
      input: { drain: () => [], dispose: () => undefined },
      overlay: { render: () => undefined },
      scene: { applyRenderState: () => undefined },
      visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
      onChooseCamera: () => {
        calls++;
      },
      dispatch(state, i) {
        log.push(i.kind);
        return state;
      },
    });
    controller.dispatchUiAction('chooseCamera');
    expect(calls).toBe(1);
    expect(log).toEqual([]);
  });

  it('shifts pending deadlines by the hidden time when the page returns', () => {
    const h = harness();
    h.advance(500);
    h.controller.dispatchUiAction('begin');
    h.advance(500);
    h.controller.dispatchUiAction('acknowledge');
    h.advance(500);
    h.controller.dispatchUiAction('chooseKeyboard');
    expect(h.controller.renderState.move?.subState).toBe('intro');
    const before = h.controller.renderState.move?.introCountdownS;

    h.hide();
    h.advance(120_000); // far longer than the intro card
    h.log.length = 0;
    h.show();
    expect(h.log).toEqual(['shiftTime']);
    h.controller.update();
    expect(h.controller.renderState.move?.subState).toBe('intro');
    expect(h.controller.renderState.move?.introCountdownS).toBe(before);
  });

  it('does not dispatch shiftTime for a visible event without a hide', () => {
    const h = harness();
    h.log.length = 0;
    h.show();
    expect(h.log).toEqual([]);
  });

  it('records the streak once at dawn, shows it, and not again on later ticks or Continue', () => {
    const h = harness();
    playToDawn(h);
    expect(h.controller.renderState.screen).toBe('dawn');
    expect(h.writes).toHaveLength(1);
    expect(JSON.parse(h.writes[0] ?? '{}')).toEqual({
      version: 1,
      lastCompletedDate: '2026-10-31',
      currentStreak: 1,
    });
    expect(h.controller.renderState.streak).toEqual({ days: 1 });

    h.advance(1000);
    h.controller.update();
    h.controller.update();
    expect(h.writes).toHaveLength(1);

    h.advance(500);
    h.controller.dispatchUiAction('continue');
    expect(h.controller.renderState.screen).toBe('title');
    expect(h.writes).toHaveLength(1);
  });

  it('records nothing when the session is stopped before dawn', () => {
    const h = harness();
    h.advance(500);
    h.controller.dispatchUiAction('begin');
    h.advance(500);
    h.controller.dispatchUiAction('acknowledge');
    h.advance(500);
    h.controller.dispatchUiAction('stop');
    h.controller.update();
    expect(h.writes).toEqual([]);
  });

  it('adds one day to yesterday and keeps the streak on screen when the write fails', () => {
    const stored = JSON.stringify({ version: 1, lastCompletedDate: '2026-10-30', currentStreak: 4 });
    const ok = harness({ stored });
    playToDawn(ok);
    expect(ok.controller.renderState.streak).toEqual({ days: 5 });

    const failing = harness({ stored, failWrite: true });
    playToDawn(failing);
    expect(failing.controller.renderState.screen).toBe('dawn');
    expect(failing.controller.renderState.streak).toEqual({ days: 5 });
  });

  it('runs a keyboard session from title to dawn with Skip at every step', () => {
    const h = harness();
    const screens = new Set<string>();
    h.controller.onRenderStateChanged((s) => screens.add(s.screen));
    playToDawn(h);
    expect(screens).toContain('breath');
    expect(h.controller.renderState.screen).toBe('dawn');
    expect(h.controller.renderState.story.sunHeight).toBe(1);
  });

  it('stops listening on dispose', () => {
    const h = harness();
    h.controller.dispose();
    expect(h.log).toContain('dispose');
    h.log.length = 0;
    h.hide();
    h.advance(1000);
    h.show();
    expect(h.log).toEqual([]);
  });
});
