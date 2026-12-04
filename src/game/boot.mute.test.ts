import { describe, expect, it } from 'vitest';
import type { UiAction } from '../session/viewModel';
import type { AudioEngine } from './audio/audioEngine';
import { bootPulari } from './boot';
import type { HostKeyEvent } from './input/keyboardHost';

function setup(withAudio: boolean) {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const writes: unknown[] = [];
  const mutedStates: boolean[] = [];
  let toggles = 0;
  let muted = false;
  const audio = {
    onFirstGesture: () => undefined,
    onVisibilityHidden: () => undefined,
    onVisibilityVisible: () => undefined,
    onCue: () => undefined,
    onAmbience: () => undefined,
    onLean: () => undefined,
    toggleMuted: () => {
      toggles += 1;
      muted = !muted;
      return muted;
    },
  } as unknown as AudioEngine;
  let overlayAction: ((a: UiAction) => void) | undefined;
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
      overlayAction = onAction;
      return { render: () => undefined, setMuted: (m) => void mutedStates.push(m) };
    },
    ...(withAudio ? { audio } : {}),
  });
  const press = (key: string, repeat = false) => {
    let prevented = false;
    keyDown.forEach((l) => l({ key, repeat, preventDefault: () => (prevented = true) }));
    return prevented;
  };
  const frame = (ms: number): void => {
    now += ms;
    app.controller.update();
  };
  return {
    app,
    press,
    frame,
    writes,
    mutedStates,
    click: () => overlayAction?.('toggleMute'),
    get toggles() {
      return toggles;
    },
  };
}

describe('the Mute_Button and the M key', () => {
  it('M toggles the engine once per press, ignores repeat, prevents default, and leaves the session alone', () => {
    const t = setup(true);
    t.frame(100);
    expect(t.press('m')).toBe(true);
    t.frame(100);
    expect(t.toggles).toBe(1);
    expect(t.mutedStates).toEqual([true]);
    expect(t.press('m', true)).toBe(true);
    expect(t.toggles).toBe(1);
    expect(t.press('M')).toBe(true);
    expect(t.toggles).toBe(2);
    expect(t.mutedStates).toEqual([true, false]);
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.writes).toEqual([]);
  });

  it('M works on every screen reached by keys, including the notice, and the button click does the same', () => {
    const t = setup(true);
    t.press('Enter');
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('notice');
    t.press('m');
    expect(t.toggles).toBe(1);
    t.click();
    expect(t.toggles).toBe(2);
    expect(t.app.controller.renderState.screen).toBe('notice');
    expect(t.writes).toEqual([]);
  });

  it('Escape and other keys behave as before', () => {
    const t = setup(true);
    t.press('Enter');
    t.frame(100);
    t.press('Escape');
    t.frame(100);
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.press('x')).toBe(false);
    expect(t.toggles).toBe(0);
  });

  it('still toggles the button state with no audio engine', () => {
    const t = setup(false);
    t.press('m');
    t.click();
    expect(t.mutedStates).toEqual([true, false]);
  });
});
