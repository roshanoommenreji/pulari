/** The Lean_In wired through bootPulari (haunted-story task 2.4; Requirements 5.5, 5.10, 5.13, 5.15). */
import { describe, expect, it } from 'vitest';
import { LEAN_LINE } from '../session/texts';
import { bootPulari } from './boot';
import type { HostKeyEvent } from './input/keyboardHost';
import type { LeanView } from './leanController';
import { LEAN_WAIT_MS } from './leanIn';
import { SpeechEngine } from './speechEngine';
import type { SpeechSynthesisLike, SpeechSynthesisUtteranceLike } from './speechEngine';
import type { UiAction } from '../session/viewModel';

function setup() {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const log: string[] = [];
  const views: LeanView[] = [];
  const synth: SpeechSynthesisLike = {
    speak: (u) => void log.push(u.text),
    cancel: () => undefined,
    getVoices: () => [{ lang: 'en-IN', localService: true, name: 'fake' }],
    addEventListener: () => undefined,
  };
  const speech = new SpeechEngine(
    synth,
    (text): SpeechSynthesisUtteranceLike => ({ text, voice: null, onend: null, onerror: null }),
    { setDuck: () => undefined },
  );
  let gesture: () => void = () => undefined;
  let click: (a: UiAction) => void = () => undefined;
  const app = bootPulari({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store: { read: () => null, write: () => undefined },
    keyboardHost: {
      onKeyDown: (l) => (keyDown.add(l), () => keyDown.delete(l)),
      onKeyUp: () => () => undefined,
      onBlur: () => () => undefined,
      onHidden: () => () => undefined,
    },
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    scene: { applyRenderState: () => undefined, setLean: (v) => void views.push(v) },
    createOverlay: (onAction) => {
      click = onAction;
      return { render: () => undefined };
    },
    gestureHost: { onFirstGesture: (cb) => ((gesture = cb), () => undefined) },
    speech,
  });
  gesture();
  const press = (key: string): void =>
    keyDown.forEach((l) => l({ key, repeat: false, preventDefault: () => undefined }));
  const frame = (ms = 500): void => {
    now += ms;
    app.controller.update();
  };
  /** Title to the playing step of the first move, in keyboard mode. */
  const toPlaying = (): void => {
    frame();
    press('Enter');
    frame();
    press('Enter');
    frame();
    click('chooseKeyboard');
    frame();
    click('ready');
    for (let i = 0; i < 40 && app.controller.renderState.move?.subState !== 'playing'; i++) frame();
  };
  const idle = (ms: number): void => {
    for (let t = 0; t < ms; t += 500) frame();
  };
  return { app, log, views, press, frame, toPlaying, idle };
}

describe('bootPulari speaks the Lean_Line (R5.5, R5.13, R5.15)', () => {
  it('speaks the Yakshi line once, in keyboard mode, after the wait with no progress', () => {
    const t = setup();
    t.toPlaying();
    expect(t.app.controller.renderState.move?.subState).toBe('playing');
    const before = t.log.length;
    t.idle(LEAN_WAIT_MS - 1000);
    expect(t.log.slice(before)).not.toContain(LEAN_LINE.yakshi);
    t.idle(4000);
    expect(t.log.filter((l) => l === LEAN_LINE.yakshi)).toHaveLength(1);
    t.idle(10000);
    expect(t.log.filter((l) => l === LEAN_LINE.yakshi)).toHaveLength(1);
    expect(t.views.some((v) => v.ghost === 'yakshi' && v.pose.growth > 0)).toBe(true);
  });

  it('shows the picture but speaks no line while muted', () => {
    const t = setup();
    t.toPlaying();
    t.press('m');
    t.frame();
    t.idle(LEAN_WAIT_MS + 4000);
    expect(t.log).not.toContain(LEAN_LINE.yakshi);
    expect(t.views.some((v) => v.pose.growth > 0)).toBe(true);
  });

  it('rests the picture at once on Esc', () => {
    const t = setup();
    t.toPlaying();
    t.idle(LEAN_WAIT_MS + 4000);
    expect(t.views.at(-1)?.pose.growth).toBeGreaterThan(0);
    t.press('Escape');
    t.frame();
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.views.at(-1)?.ghost).toBeUndefined();
    expect(t.views.at(-1)?.pose.growth).toBe(0);
  });
});

describe('Lean_Line texts (R5.6)', () => {
  it('are verbatim, and Odiyan and Chathan share one constant', () => {
    expect(LEAN_LINE.yakshi).toBe("She's coming closer. Keep moving.");
    expect(LEAN_LINE.odiyan).toBe("He's coming closer. Keep moving.");
    expect(LEAN_LINE.chathan).toBe(LEAN_LINE.odiyan);
  });
});
