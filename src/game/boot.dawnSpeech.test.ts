import { describe, expect, it } from 'vitest';
import type { RenderState } from '../session/renderState';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import { bootPulari } from './boot';
import { DelayedSay } from './delayedSay';
import { SpeechEngine } from './speechEngine';
import type { SpeechSynthesisUtteranceLike } from './speechEngine';
import type { HostKeyEvent, KeyboardHost } from './input/keyboardHost';
import { DAWN_SPEECH_DELAY_MS } from './speechFor';
import { displayViewModel } from '../ui/overlayLogic';
import { toViewModel } from '../session/viewModel';

/** The Dawn_Result, spoken 1.5 s after dawn and shown at once (haunted-story task 2.5). */

const NONE_BANISHED = 'First light. They slipped into the trees, until tomorrow night.';

function setup(withSpeech = true) {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const keyUp = new Set<(e: HostKeyEvent) => void>();
  const host: KeyboardHost = {
    onKeyDown: (l) => (keyDown.add(l), () => keyDown.delete(l)),
    onKeyUp: (l) => (keyUp.add(l), () => keyUp.delete(l)),
    onBlur: () => () => undefined,
    onHidden: () => () => undefined,
  };
  const store: StreakStore = { read: () => null, write: () => undefined };
  const spoken: string[] = [];
  const synth = {
    speak: (u: SpeechSynthesisUtteranceLike) => void spoken.push(u.text),
    cancel: () => undefined,
    getVoices: () => [{ lang: 'en-IN', localService: true, name: 'test' }],
    addEventListener: () => undefined,
  };
  const speech = new SpeechEngine(synth, (text) => ({ text, voice: null, onend: null, onerror: null }));
  speech.onFirstGesture();
  const shown: Array<string | undefined> = [];
  let click: (a: UiAction) => void = () => undefined;
  const app = bootPulari({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    keyboardHost: host,
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    scene: { applyRenderState: () => undefined },
    ...(withSpeech ? { speech } : {}),
    createOverlay: (onAction) => {
      click = onAction;
      return { render: () => undefined, setDawnResult: (t) => void shown.push(t) };
    },
  });
  const frame = (ms = 500): void => {
    now += ms;
    app.controller.update();
  };
  const key = (k: string): void => {
    const down: HostKeyEvent = { key: k, repeat: false, preventDefault: () => undefined };
    keyDown.forEach((l) => l(down));
    frame();
    keyUp.forEach((l) => l(down));
    frame();
  };
  const act = (a: UiAction): void => {
    frame();
    click(a);
  };
  const r = (): RenderState => app.controller.renderState;
  const toFirstMove = (): void => {
    frame();
    key('Enter');
    key('Enter');
    act('chooseKeyboard');
    frame();
  };
  const toDawn = (): void => {
    toFirstMove();
    for (let i = 0; i < 10; i += 1) act('skip');
    expect(r().screen).toBe('dawn');
  };
  return { app, spoken, shown, speech, frame, key, act, r, toFirstMove, toDawn };
}

describe('Dawn_Result speech', () => {
  it('speaks the result 1.5 s after dawn starts, once, and shows it at once', () => {
    const t = setup();
    const before = t.spoken.length;
    t.toDawn();
    expect(t.shown).toContain(NONE_BANISHED);
    expect(t.spoken).not.toContain(NONE_BANISHED);
    t.frame(DAWN_SPEECH_DELAY_MS - 1);
    expect(t.spoken).not.toContain(NONE_BANISHED);
    t.frame(1);
    expect(t.spoken.filter((s) => s === NONE_BANISHED)).toHaveLength(1);
    t.frame(5000);
    expect(t.spoken.filter((s) => s === NONE_BANISHED)).toHaveLength(1);
    expect(before).toBeGreaterThanOrEqual(0);
  });

  it('Continue before the delay cancels the line and clears the sentence', () => {
    const t = setup();
    t.toDawn();
    t.frame(500);
    t.act('continue');
    expect(t.r().screen).toBe('title');
    t.frame(5000);
    expect(t.spoken).not.toContain(NONE_BANISHED);
    expect(t.shown[t.shown.length - 1]).toBeUndefined();
  });

  it('shows the sentence with no speech engine at all', () => {
    const t = setup(false);
    t.toDawn();
    t.frame(5000);
    expect(t.shown).toContain(NONE_BANISHED);
  });

  it('muted: nothing is spoken but the sentence is still shown', () => {
    const t = setup();
    t.speech.setMuted(true);
    t.toDawn();
    t.frame(5000);
    expect(t.spoken).not.toContain(NONE_BANISHED);
    expect(t.shown).toContain(NONE_BANISHED);
  });

  it('Stop and Esc before dawn start no narration of the result', () => {
    const t = setup();
    t.toFirstMove();
    t.act('stop');
    t.frame(5000);
    t.toFirstMove();
    t.key('Escape');
    t.frame(5000);
    expect(t.r().screen).toBe('title');
    expect(t.shown.filter((s) => s !== undefined)).toEqual([]);
    expect(t.spoken).not.toContain(NONE_BANISHED);
  });
});

describe('DelayedSay', () => {
  it('speaks at the deadline only, and cancel drops it', () => {
    let now = 0;
    const said: string[] = [];
    const d = new DelayedSay({ say: (r) => void said.push(r.text) }, { nowMs: () => now });
    d.schedule({ kind: 'instruction', text: 'a' }, 1500);
    now = 1499;
    d.poll();
    expect(said).toEqual([]);
    now = 1500;
    d.poll();
    expect(said).toEqual(['a']);
    d.schedule({ kind: 'instruction', text: 'b' }, 10);
    d.cancel();
    now = 9999;
    d.poll();
    expect(said).toEqual(['a']);
  });
});

describe('the dawn panel content', () => {
  it('puts the Dawn_Result first and keeps the streak line, Come back tomorrow and Continue', () => {
    const t = setup();
    t.toDawn();
    const vm = toViewModel(t.r());
    const plain = displayViewModel(vm);
    const withResult = displayViewModel(vm, NONE_BANISHED);
    expect(plain.lines).toEqual(vm.lines);
    expect(withResult.lines).toEqual([NONE_BANISHED, ...vm.lines]);
    expect(withResult.buttons).toEqual(vm.buttons);
    expect(withResult.headline).toBe(vm.headline);
  });
});
