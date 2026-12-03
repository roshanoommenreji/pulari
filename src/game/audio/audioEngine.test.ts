import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine, LIMITER } from './audioEngine';
import { makeFakeContext } from './fakeAudio.testSupport';
import { createDomGestureHost } from './gestureHost';
import { DUCK_LEVEL, DUCK_RAMP_S, MASTER_LEVEL, MAX_VOICES, PHASE_GAIN, VOICE_BUDGET, VoiceLedger, dawnAmbienceLevel, nightAmbienceLevel } from './mix';

const makeFake = makeFakeContext;

function setup() {
  const fake = makeFake();
  let now = 0;
  let created = 0;
  const engine = new AudioEngine(
    () => {
      created += 1;
      return fake.ctx;
    },
    () => now,
  );
  return { ...fake, engine, created: () => created, advance: (ms: number) => (now += ms) };
}

afterEach(() => vi.unstubAllGlobals());

describe('AudioEngine lifecycle', () => {
  it('creates no context and plays no voice before the first gesture', () => {
    const s = setup();
    expect(s.created()).toBe(0);
    expect(s.engine.hasContext).toBe(false);
    expect(s.engine.startVoice('rep', 0.3, 100, 'kalari')).toBe(false);
    s.engine.onVisibilityVisible();
    expect(s.created()).toBe(0);
  });

  it('creates the context and resumes it on the first gesture, once', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.engine.onFirstGesture();
    expect(s.created()).toBe(1);
    expect(s.engine.hasContext).toBe(true);
    expect(s.calls).toContain('resume');
  });

  it('suspends on hidden and resumes on visible', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.calls.length = 0;
    s.engine.onVisibilityHidden();
    expect(s.calls).toEqual(['suspend']);
    s.engine.onVisibilityVisible();
    expect(s.calls).toEqual(['suspend', 'resume']);
  });

  it('does not resume on visible while muted', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.engine.setMuted(true);
    s.engine.onVisibilityHidden();
    s.calls.length = 0;
    s.engine.onVisibilityVisible();
    expect(s.calls).toEqual([]);
  });

  it('stays silent and throws nothing when the context constructor throws', () => {
    const engine = new AudioEngine(() => {
      throw new Error('no audio');
    }, () => 0);
    expect(() => engine.onFirstGesture()).not.toThrow();
    expect(engine.isSilent).toBe(true);
    expect(engine.startVoice('rep', 0.3, 100, 'kalari')).toBe(false);
    expect(() => engine.onVisibilityHidden()).not.toThrow();
    expect(engine.toggleMuted()).toBe(true);
    expect(engine.toggleMuted()).toBe(false);
  });

  it('stays silent when Web Audio is missing from the environment', async () => {
    const { createBrowserAudioContext } = await import('./audioEngine');
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const engine = new AudioEngine(createBrowserAudioContext, () => 0);
    expect(() => engine.onFirstGesture()).not.toThrow();
    expect(engine.isSilent).toBe(true);
  });

  it('goes silent when resume rejects', async () => {
    const s = setup();
    s.ctx.resume = () => Promise.reject(new Error('blocked'));
    s.engine.onFirstGesture();
    await Promise.resolve();
    await Promise.resolve();
    expect(s.engine.isSilent).toBe(true);
  });
});

describe('mute', () => {
  it('sets the master gain to 0, blocks voices, restores on unmute, and touches no storage', () => {
    const touched: string[] = [];
    const trap = new Proxy({}, { get: (_t, p) => (touched.push(String(p)), undefined) });
    vi.stubGlobal('localStorage', trap);
    vi.stubGlobal('sessionStorage', trap);
    const s = setup();
    s.engine.onFirstGesture();
    const master = s.gains[0]!;
    expect(master.gain.value).toBe(MASTER_LEVEL);
    s.engine.setMuted(true);
    expect(master.gain.value).toBe(0);
    expect(s.engine.startVoice('rep', 0.3, 100, 'kalari')).toBe(false);
    s.engine.setMuted(false);
    expect(master.gain.value).toBe(MASTER_LEVEL);
    expect(s.engine.startVoice('rep', 0.3, 100, 'kalari')).toBe(true);
    expect(touched).toEqual([]);
  });

  it('applies a mute made before the first gesture', () => {
    const s = setup();
    s.engine.setMuted(true);
    s.engine.onFirstGesture();
    expect(s.gains[0]!.gain.value).toBe(0);
  });
});

describe('limiter and levels', () => {
  it('chains master gain -> compressor limiter -> destination', () => {
    const s = setup();
    s.engine.onFirstGesture();
    const master = s.gains[0]!;
    const limiter = s.compressors[0]!;
    expect(master.targets).toEqual([limiter]);
    expect(limiter.targets).toEqual([s.destination]);
    expect(limiter.threshold.value).toBe(LIMITER.thresholdDb);
    expect(limiter.ratio.value).toBe(LIMITER.ratio);
  });

  it('connects every voice to the master, never straight to the destination', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.engine.startVoice('rep', 0.3, 100, 'kalari');
    expect(s.gains[1]!.targets).toEqual([s.gains[0]]);
  });

  it('scales the voice gain by phase: Kalari louder than yoga and breath', () => {
    const levels = (['kalari', 'yoga', 'breath', 'dawn'] as const).map((phase) => {
      const s = setup();
      s.engine.onFirstGesture();
      s.engine.startVoice('rep', 0.5, 100, phase);
      return s.gains[1]!.gain.value;
    });
    expect(levels[0]).toBeCloseTo(0.5 * PHASE_GAIN.kalari);
    expect(levels[1]).toBeCloseTo(0.5 * PHASE_GAIN.yoga);
    expect(levels[2]).toBeCloseTo(0.5 * PHASE_GAIN.breath);
    expect(levels[3]).toBeCloseTo(0.5 * PHASE_GAIN.breath);
    expect(levels[0]!).toBeGreaterThan(levels[1]!);
    expect(levels[1]!).toBeGreaterThan(levels[2]!);
  });
});

describe('voice stacking', () => {
  it('drops a repeat of a kind that is still sounding, accepts it after it ends', () => {
    const s = setup();
    s.engine.onFirstGesture();
    expect(s.engine.startVoice('rep', 0.2, 100, 'kalari')).toBe(true);
    expect(s.engine.startVoice('rep', 0.2, 100, 'kalari')).toBe(false);
    s.advance(101);
    expect(s.engine.startVoice('rep', 0.2, 100, 'kalari')).toBe(true);
  });

  it('drops a voice that would push the summed peak gain over the budget', () => {
    const s = setup();
    s.engine.onFirstGesture();
    expect(s.engine.startVoice('moveComplete', 0.7, 500, 'kalari')).toBe(true);
    expect(s.engine.startVoice('dawn', 0.5, 500, 'kalari')).toBe(false);
    expect(s.engine.startVoice('rep', 0.3, 500, 'kalari')).toBe(true);
  });
});

describe('VoiceLedger', () => {
  it('caps simultaneous voices and never exceeds the budget', () => {
    const ledger = new VoiceLedger();
    let started = 0;
    for (let i = 0; i < 20; i++) if (ledger.tryStart(`k${i}`, 0.05, 1000, 0)) started += 1;
    expect(started).toBe(MAX_VOICES);
    expect(ledger.total(0)).toBeLessThanOrEqual(VOICE_BUDGET);
    expect(ledger.count(1000)).toBe(0);
  });

  it('rejects zero, negative and non-finite gains', () => {
    const ledger = new VoiceLedger();
    expect(ledger.canStart('a', 0, 0)).toBe(false);
    expect(ledger.canStart('a', -1, 0)).toBe(false);
    expect(ledger.canStart('a', Number.NaN, 0)).toBe(false);
  });
});

describe('ambience crossfade', () => {
  it('follows the endpoints of Requirement 9.1', () => {
    expect(nightAmbienceLevel(0)).toBe(1);
    expect(nightAmbienceLevel(0.9)).toBe(0);
    expect(nightAmbienceLevel(1)).toBe(0);
    expect(dawnAmbienceLevel(0.3)).toBe(0);
    expect(dawnAmbienceLevel(0)).toBe(0);
    expect(dawnAmbienceLevel(1)).toBe(1);
  });
});

describe('gesture host', () => {
  it('fires once for the first pointerdown or keydown', () => {
    const handlers = new Map<string, () => void>();
    const doc = {
      addEventListener: (t: string, h: () => void) => void handlers.set(t, h),
      removeEventListener: (t: string) => void handlers.delete(t),
    } as unknown as Document;
    const listener = vi.fn();
    createDomGestureHost(doc).onFirstGesture(listener);
    const keydown = handlers.get('keydown')!;
    keydown();
    keydown();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(handlers.size).toBe(0);
  });
});

describe('speech ducking', () => {
  it('ramps the master gain down to DUCK_LEVEL and back, never a jump', () => {
    const s = setup();
    s.engine.onFirstGesture();
    const master = s.gains[0]!;
    s.clock.time = 2;
    s.engine.setDuck(true);
    expect(master.gain.calls).toEqual([
      { kind: 'set', value: MASTER_LEVEL, time: 2 },
      { kind: 'linear', value: MASTER_LEVEL * DUCK_LEVEL, time: 2 + DUCK_RAMP_S },
    ]);
    expect(master.gain.value).toBe(MASTER_LEVEL);
    master.gain.calls.length = 0;
    s.clock.time = 5;
    s.engine.setDuck(false);
    expect(master.gain.calls[1]).toEqual({ kind: 'linear', value: MASTER_LEVEL, time: 5 + DUCK_RAMP_S });
  });

  it('ignores a repeated state, stays at 0 while muted, and honours a duck made before the context exists', () => {
    const s = setup();
    s.engine.setDuck(true);
    s.engine.onFirstGesture();
    const master = s.gains[0]!;
    expect(master.gain.value).toBe(MASTER_LEVEL * DUCK_LEVEL);
    s.engine.setDuck(true);
    expect(master.gain.calls).toEqual([]);
    s.engine.setMuted(true);
    s.engine.setDuck(false);
    expect(master.gain.value).toBe(0);
    expect(master.gain.calls).toEqual([]);
    s.engine.setMuted(false);
    expect(master.gain.value).toBe(MASTER_LEVEL);
  });

  it('DUCK_LEVEL is 0.4', () => {
    expect(DUCK_LEVEL).toBe(0.4);
  });
});
