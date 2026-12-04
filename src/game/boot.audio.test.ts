import { describe, expect, it } from 'vitest';
import type { AudioEngine } from './audio/audioEngine';
import { bootPulari } from './boot';
import type { Cue, Phase } from './cues';
import type { HostKeyEvent } from './input/keyboardHost';

/** The audio engine is fed cues and the sun height from the controller's RenderState. */
describe('bootPulari feeds the audio engine', () => {
  it('calls onAmbience each update and onCue with the cues between two states', () => {
    let now = 1000;
    const keyDown = new Set<(e: HostKeyEvent) => void>();
    const cueCalls: Array<[Cue, Phase]> = [];
    const ambienceCalls: Array<[number, Phase]> = [];
    const audio = {
      onFirstGesture: () => undefined,
      onVisibilityHidden: () => undefined,
      onVisibilityVisible: () => undefined,
      onCue: (c: Cue, p: Phase) => void cueCalls.push([c, p]),
      onAmbience: (h: number, p: Phase) => void ambienceCalls.push([h, p]),
      onLean: () => undefined,
    } as unknown as AudioEngine;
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
      createOverlay: () => ({ render: () => undefined }),
      audio,
    });
    const press = (key: string): void =>
      keyDown.forEach((l) => l({ key, repeat: false, preventDefault: () => undefined }));
    const frame = (ms: number): void => {
      now += ms;
      app.controller.update();
    };
    frame(500);
    expect(ambienceCalls.length).toBeGreaterThan(0);
    expect(ambienceCalls.at(-1)![0]).toBe(0);
    press('Enter');
    frame(500);
    expect(app.controller.renderState.screen).toBe('notice');
    expect(cueCalls).toEqual([]);
    press('Escape');
    frame(100);
    expect(app.controller.renderState.screen).toBe('title');
    expect(cueCalls.map(([c]) => c.kind)).toEqual(['sessionReset']);
    expect(ambienceCalls.every(([h]) => Number.isFinite(h))).toBe(true);
  });
});
