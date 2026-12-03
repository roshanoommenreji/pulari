import { describe, expect, it } from 'vitest';
import { bootPulari } from './boot';
import type { HostKeyEvent } from './input/keyboardHost';
import { SpeechEngine } from './speechEngine';
import type { SpeechSynthesisLike, SpeechSynthesisUtteranceLike } from './speechEngine';
import type { UiAction } from '../session/viewModel';
import { PHASE_YOGA_LINE, speechNextMove } from '../session/texts';

const SETTLE_MS = 500;

/**
 * The real boot wiring with a fake clock and a fake `speechSynthesis` whose utterances end only when
 * the test says so (haunted-story R3.4, design S11).
 */
function setup() {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const log: string[] = [];
  const live: SpeechSynthesisUtteranceLike[] = [];
  const synth: SpeechSynthesisLike = {
    speak: (u) => {
      log.push(`speak:${u.text}`);
      live.push(u);
    },
    cancel: () => void log.push('cancel'),
    getVoices: () => [{ lang: 'en-IN', localService: true, name: 'fake' }],
    addEventListener: () => undefined,
  };
  const speech = new SpeechEngine(
    synth,
    (text): SpeechSynthesisUtteranceLike => ({ text, voice: null, onend: null, onerror: null }),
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
  gesture();
  const press = (key: string): void =>
    keyDown.forEach((l) => l({ key, repeat: false, preventDefault: () => undefined }));
  const frame = (ms = SETTLE_MS): void => {
    now += ms;
    app.controller.update();
  };
  /** Ends the utterance that is speaking, as the browser does. */
  const endSpeaking = (): void => {
    const u = live.pop();
    u?.onend?.();
  };
  const toRoutine = (): void => {
    frame();
    press('Enter');
    frame();
    press('Enter');
    frame();
    click('chooseKeyboard');
    frame();
  };
  const spoken = (): string[] => log.filter((l) => l.startsWith('speak:')).map((l) => l.slice('speak:'.length));
  return { app, log, press, frame, endSpeaking, toRoutine, spoken, speech };
}

describe('bootPulari: a phase line is not cut off by a later line (R3.4)', () => {
  const toYoga = (t: ReturnType<typeof setup>): void => {
    t.toRoutine();
    // Skip through the six Kalari moves; the yoga phase line comes with the first yoga move.
    for (let i = 0; i < 12 && t.app.controller.renderState.story.phase !== 'yoga'; i += 1) {
      t.press('s');
      t.frame();
    }
    expect(t.app.controller.renderState.story.phase).toBe('yoga');
  };

  it('speaks the intro line that follows a phase line after it, with no cancel in between', () => {
    const t = setup();
    toYoga(t);
    expect(t.speech.speakingText).toBe(PHASE_YOGA_LINE);
    const before = t.log.length;
    const moveBefore = t.app.controller.renderState.move?.moveId;

    // Skipping the move brings the next Intro_Card while the phase line is still speaking.
    t.press('s');
    t.frame();
    const next = t.app.controller.renderState.move;
    expect(next?.moveId).not.toBe(moveBefore);
    expect(next?.subState).toBe('intro');
    // Nothing was cancelled and nothing new was spoken yet: the intro line waits.
    expect(t.log.slice(before)).toEqual([]);
    expect(t.speech.speakingText).toBe(PHASE_YOGA_LINE);

    // The phase line ends; the waiting intro line follows it.
    t.endSpeaking();
    const after = t.log.slice(before);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatch(/^speak:/);
    expect(after[0]).toContain(speechNextMove(next!.displayName));
  });

  it('still lets a line cut off a line that is not a phase line', () => {
    const t = setup();
    t.toRoutine();
    // The first Kalari intro is speaking (not a phase line). Skipping brings the next intro, which replaces it.
    expect(t.speech.speakingText).toBeDefined();
    expect(t.speech.speakingText).not.toBe(PHASE_YOGA_LINE);
    const before = t.log.length;
    t.press('s');
    t.frame();
    const after = t.log.slice(before);
    expect(after[0]).toBe('cancel');
    expect(after[1]).toMatch(/^speak:/);
  });
});