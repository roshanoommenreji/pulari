import { describe, expect, it } from 'vitest';
import type { RenderState } from '../session/renderState';
import type { UiAction } from '../session/viewModel';
import { bootPulari } from './boot';
import type { HostKeyEvent } from './input/keyboardHost';
import { fakeHost } from './mirrorView.testSupport';
import type { MirrorTarget } from './sessionController';

function setup(withMirror = true) {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const writes: unknown[] = [];
  const updates: Array<{ state: RenderState; frame: unknown; ageMs: number }> = [];
  const on: boolean[] = [];
  const overlayActions: Array<(a: UiAction) => void> = [];
  let mirrorAction: ((a: UiAction) => void) | undefined;
  const { video } = fakeHost();
  const target: MirrorTarget = {
    update: (state, frame, ageMs) => void updates.push({ state, frame, ageMs }),
    setOn: (v) => void on.push(v),
  };
  const app = bootPulari({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store: { read: () => null, write: (...args: unknown[]) => void writes.push(args) },
    keyboardHost: {
      onKeyDown: (l) => (keyDown.add(l), () => keyDown.delete(l)),
      onKeyUp: () => () => undefined,
      onBlur: () => () => undefined,
      onHidden: () => () => undefined,
    },
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    scene: { applyRenderState: () => undefined },
    createOverlay: (onAction) => {
      overlayActions.push(onAction);
      return { render: () => undefined };
    },
    ...(withMirror
      ? {
          mirrorVideo: video as unknown as HTMLVideoElement,
          createMirror: (_v: HTMLVideoElement, onAction: (a: UiAction) => void): MirrorTarget => {
            mirrorAction = onAction;
            return target;
          },
        }
      : {}),
  });
  const press = (key: string, repeat = false): boolean => {
    let prevented = false;
    keyDown.forEach((l) => l({ key, repeat, preventDefault: () => (prevented = true) }));
    return prevented;
  };
  const frame = (ms: number): void => {
    now += ms;
    app.controller.update();
  };
  return { app, press, frame, writes, updates, on, clickMirror: () => mirrorAction?.('toggleMirror'), overlayActions };
}

describe('the Camera view button and the V key', () => {
  it('starts on, and V toggles it once per press, ignoring repeat, without touching the session', () => {
    const t = setup();
    expect(t.on).toEqual([true]);
    t.frame(100);
    expect(t.press('v')).toBe(true);
    expect(t.on).toEqual([true, false]);
    expect(t.press('v', true)).toBe(true);
    expect(t.on).toEqual([true, false]);
    expect(t.press('V')).toBe(true);
    expect(t.on).toEqual([true, false, true]);
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.writes).toEqual([]);
  });

  it('the button does the same, and works on the notice', () => {
    const t = setup();
    t.press('Enter');
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('notice');
    t.clickMirror();
    expect(t.on.at(-1)).toBe(false);
    expect(t.app.controller.renderState.screen).toBe('notice');
    expect(t.writes).toEqual([]);
  });

  it('the overlay can send toggleMirror too, and it never reaches the session', () => {
    const t = setup();
    t.overlayActions[0]?.('toggleMirror');
    expect(t.on).toEqual([true, false]);
    expect(t.app.controller.renderState.screen).toBe('title');
  });

  it('is on again at each session start, and nothing is stored', () => {
    const t = setup();
    t.press('v');
    expect(t.on).toEqual([true, false]);
    t.press('Enter'); // leave the title: a session starts
    t.frame(100);
    expect(t.on).toEqual([true, false, true]);
    t.press('v');
    t.press('Escape'); // Stop, back to the title
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.on[t.on.length - 1]).toBe(false);
    t.frame(500); // past the 400 ms Input_Guard
    t.overlayActions[0]?.('begin'); // the Begin button
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('notice');
    expect(t.on[t.on.length - 1]).toBe(true);
    expect(t.writes).toEqual([]);
  });

  it('gives the mirror the RenderState on every publish, with no frame in Keyboard_Mode', () => {
    const t = setup();
    t.frame(100);
    expect(t.updates.length).toBeGreaterThan(1);
    expect(t.updates.every((u) => u.frame === undefined && u.ageMs === 0)).toBe(true);
  });

  it('boots without a mirror, and V is then harmless', () => {
    const t = setup(false);
    expect(t.press('v')).toBe(true);
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.updates).toEqual([]);
  });
});
