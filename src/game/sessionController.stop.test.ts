import { describe, expect, it } from 'vitest';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import type { InputSource } from './input/inputSource';
import { SessionController } from './sessionController';

function setup() {
  let now = 1000;
  const writes: string[] = [];
  const calls = { poseStop: 0, release: 0 };
  const store: StreakStore = { read: () => null, write: (v) => void writes.push(v) };
  const input: InputSource = {
    drain: () => [],
    dispose: () => undefined,
    releaseKeys: () => {
      calls.release += 1;
    },
  };
  const controller = new SessionController({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    input,
    overlay: { render: () => undefined },
    scene: { applyRenderState: () => undefined },
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    poseSource: {
      stop: () => {
        calls.poseStop += 1;
      },
    },
  });
  const act = (a: UiAction): void => {
    now += 500;
    controller.dispatchUiAction(a);
  };
  return { controller, writes, calls, act };
}

describe('SessionController: Stop', () => {
  it('returns from a Move to the title with REST_WELL and writes no streak', () => {
    const { controller, writes, calls, act } = setup();
    act('begin');
    act('acknowledge');
    act('chooseKeyboard');
    act('ready');
    act('skip');
    act('stop');
    expect(controller.renderState.screen).toBe('title');
    expect(controller.renderState.stoppedNotice).toBe(true);
    expect(writes).toEqual([]);
    expect(calls.poseStop).toBe(1);
    expect(calls.release).toBe(1);
  });

  it('stops the pose source once even when Stop is doubled, and not on Continue', () => {
    const { controller, calls, act } = setup();
    act('begin');
    act('stop');
    act('stop');
    expect(calls.poseStop).toBe(1);

    const other = setup();
    other.act('begin');
    other.act('acknowledge');
    other.act('chooseKeyboard');
    for (let i = 0; i < 60 && other.controller.renderState.screen !== 'dawn'; i++) {
      const r = other.controller.renderState;
      other.act(r.screen === 'move' && r.move?.subState === 'intro' ? 'ready' : 'skip');
    }
    expect(other.controller.renderState.screen).toBe('dawn');
    other.act('continue');
    expect(other.controller.renderState.screen).toBe('title');
    expect(other.calls.poseStop).toBe(0);
    expect(controller.renderState.screen).toBe('title');
  });

  it('does nothing on the title', () => {
    const { controller, calls, act } = setup();
    act('stop');
    expect(controller.renderState.stoppedNotice).toBe(false);
    expect(calls.poseStop).toBe(0);
  });
});
