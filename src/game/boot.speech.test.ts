import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bootPulari } from './boot';
import type { HostKeyEvent } from './input/keyboardHost';
import { SpeechEngine } from './speechEngine';
import type { SpeechSynthesisLike, SpeechSynthesisUtteranceLike } from './speechEngine';
import { speechFor, EMPTY_SPEECH_MEMORY } from './speechFor';
import type { UiAction } from '../session/viewModel';

const SETTLE_MS = 500;

/** Real boot wiring with a fake clock, a fake speechSynthesis and a fake first-gesture host. */
function setup(opts: { gesture?: boolean } = {}) {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const log: string[] = [];
  const duck: boolean[] = [];
  const synth: SpeechSynthesisLike = {
    speak: (u) => void log.push(`speak:${u.text}`),
    cancel: () => void log.push('cancel'),
    getVoices: () => [{ lang: 'en-IN', localService: true, name: 'fake' }],
    addEventListener: () => undefined,
  };
  const speech = new SpeechEngine(
    synth,
    (text): SpeechSynthesisUtteranceLike => ({ text, voice: null, onend: null, onerror: null }),
    { setDuck: (on) => void duck.push(on) },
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
    scene: { applyRenderState: () => undefined },
    createOverlay: (onAction) => {
      click = onAction;
      return { render: () => undefined };
    },
    gestureHost: { onFirstGesture: (cb) => ((gesture = cb), () => undefined) },
    speech,
  });
  if (opts.gesture !== false) gesture();
  const press = (key: string): void =>
    keyDown.forEach((l) => l({ key, repeat: false, preventDefault: () => undefined }));
  const frame = (ms = SETTLE_MS): void => {
    now += ms;
    app.controller.update();
  };
  const toFirstMove = (): void => {
    frame();
    press('Enter');
    frame();
    press('Enter');
    frame();
    click('chooseKeyboard');
    frame();
  };
  return { app, log, duck, press, frame, toFirstMove };
}

describe('bootPulari feeds the speech engine', () => {
  it('speaks the planner output on entering the first Move', () => {
    const t = setup();
    t.toFirstMove();
    expect(t.app.controller.renderState.move?.subState).toBe('intro');
    const spoken = t.log.filter((l) => l.startsWith('speak:'));
    expect(spoken).toHaveLength(1);
    // It is exactly what the planner gives for the same two states.
    const ref = speechFor(
      { ...t.app.controller.renderState, move: undefined, screen: 'modeChoice' },
      t.app.controller.renderState,
      0,
      EMPTY_SPEECH_MEMORY,
    );
    expect(spoken[0]).toBe(`speak:${ref.utterances[0]!.text}`);
    expect(t.duck).toEqual([true]);
  });

  it('says nothing before the first gesture', () => {
    const t = setup({ gesture: false });
    t.toFirstMove();
    expect(t.log).toEqual([]);
  });

  it('says nothing while muted', () => {
    const t = setup();
    t.frame();
    t.press('m');
    t.toFirstMove();
    expect(t.log).toEqual([]);
  });

  it('cancels speech when Esc ends the session', () => {
    const t = setup();
    t.toFirstMove();
    expect(t.log.some((l) => l.startsWith('speak:'))).toBe(true);
    t.press('Escape');
    t.frame();
    expect(t.app.controller.renderState.screen).toBe('title');
    expect(t.log.at(-1)).toBe('cancel');
    expect(t.duck.at(-1)).toBe(false);
  });
});

describe('README (player-feedback requirement 3.21)', () => {
  it('has the spoken-prompts sentence in "Art and sound sources", keeping the earlier text', () => {
    const text = readFileSync('README.md', 'utf8');
    const section = text.split(/^## /m).find((s) => s.startsWith('Art and sound sources')) ?? '';
    expect(section).toContain('No third-party art or audio.');
    expect(section).toContain("Spoken prompts use the browser's built-in text-to-speech, with local voices only.");
  });
});
