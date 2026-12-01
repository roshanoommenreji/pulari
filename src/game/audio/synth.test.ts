import { describe, expect, it } from 'vitest';
import { AudioEngine } from './audioEngine';
import { makeFakeContext } from './fakeAudio.testSupport';
import type { FakeGain } from './fakeAudio.testSupport';
import { MASTER_LEVEL, PHASE_GAIN } from './mix';
import { buildAmbience, buildChirp, buildVoice, makeNoiseData } from './synth';
import { DAWN_AMBIENCE, NIGHT_AMBIENCE, voiceFor } from './voices';

function setup() {
  const fake = makeFakeContext();
  const now = { ms: 0 };
  const engine = new AudioEngine(() => fake.ctx, () => now.ms);
  engine.onFirstGesture();
  return { ...fake, engine, now };
}

describe('buildVoice', () => {
  it('builds one oscillator per tone layer with an attack and a decay envelope, all into the voice gain', () => {
    const f = makeFakeContext();
    const out = f.ctx.createGain();
    const spec = voiceFor({ kind: 'sideChange' }, 'kalari')!;
    buildVoice(spec)(f.ctx, out);
    expect(f.oscillators).toHaveLength(2);
    expect(f.sources).toHaveLength(0);
    const env = f.gains[1]!;
    expect(env.targets).toEqual([out]);
    expect(env.gain.calls.map((c) => c.kind)).toEqual(['set', 'linear', 'exp']);
    expect(env.gain.calls[1]!.value).toBeCloseTo(0.9);
    const second = f.oscillators[1]!;
    expect(second.started[0]).toBeCloseTo(0.09);
    expect(second.stopped[0]!).toBeGreaterThan(0.09 + 0.08);
    expect(f.oscillators[0]!.frequency.calls[0]).toMatchObject({ kind: 'set', value: 440 });
  });

  it('glides pitch to endHz and builds a wobble oscillator only for the Kalari flee', () => {
    const kalari = makeFakeContext();
    buildVoice(voiceFor({ kind: 'ghostFlee', ghost: 'odiyan' }, 'kalari')!)(kalari.ctx, kalari.ctx.createGain());
    expect(kalari.sources).toHaveLength(1);
    expect(kalari.filters[0]!.frequency.calls.at(-1)).toMatchObject({ kind: 'exp', value: 300 });
    expect(kalari.oscillators).toHaveLength(2);
    const carrier = kalari.oscillators[0]!;
    const lfo = kalari.oscillators[1]!;
    expect(carrier.frequency.calls.at(-1)).toMatchObject({ kind: 'exp', value: 300 });
    expect(lfo.targets.length).toBe(1);

    const calm = makeFakeContext();
    buildVoice(voiceFor({ kind: 'ghostFlee', ghost: 'odiyan' }, 'yoga')!)(calm.ctx, calm.ctx.createGain());
    expect(calm.sources).toHaveLength(1);
    expect(calm.oscillators).toHaveLength(0);
  });

  it('fills the noise buffer with generated values in -1..1 and loops it', () => {
    const f = makeFakeContext();
    buildVoice(voiceFor({ kind: 'ghostFlee', ghost: 'yakshi' }, 'yoga')!)(f.ctx, f.ctx.createGain());
    expect(f.sources[0]!.loop).toBe(true);
    const data = f.sources[0]!.buffer!.getChannelData(0);
    expect(data.some((v) => v !== 0)).toBe(true);
    expect(Math.max(...data)).toBeLessThanOrEqual(1);
    expect(Math.min(...data)).toBeGreaterThanOrEqual(-1);
    expect(makeNoiseData(50)).toEqual(makeNoiseData(50));
  });
});

describe('buildAmbience and buildChirp', () => {
  it('builds night crickets (gated), drone and wind, and a warmer dawn drone with no noise bed', () => {
    const night = makeFakeContext();
    buildAmbience(night.ctx, NIGHT_AMBIENCE, night.ctx.createGain());
    expect(night.sources).toHaveLength(2);
    expect(night.oscillators.length).toBe(1 + 2);
    const dawn = makeFakeContext();
    buildAmbience(dawn.ctx, DAWN_AMBIENCE, dawn.ctx.createGain());
    expect(dawn.sources).toHaveLength(0);
    expect(dawn.oscillators).toHaveLength(2);
    const cutoff = (f: typeof night): number => f.filters[0]!.frequency.value;
    expect(cutoff(dawn)).toBeGreaterThan(cutoff(night));
  });

  it('builds a short chirp glide that stops itself', () => {
    const f = makeFakeContext();
    buildChirp(f.ctx, DAWN_AMBIENCE.chirp!, f.ctx.createGain());
    expect(f.oscillators).toHaveLength(1);
    expect(f.oscillators[0]!.stopped).toHaveLength(1);
  });
});

describe('AudioEngine.onCue', () => {
  it('plays nothing before the first gesture or for silent cues', () => {
    const fake = makeFakeContext();
    const engine = new AudioEngine(() => fake.ctx, () => 0);
    engine.onCue({ kind: 'rep', ghost: undefined }, 'kalari');
    expect(fake.oscillators).toHaveLength(0);
    engine.onFirstGesture();
    const before = fake.gains.length;
    engine.onCue({ kind: 'sessionReset' }, 'kalari');
    engine.onCue({ kind: 'phaseChange', phase: 'yoga' }, 'yoga');
    expect(fake.gains.length).toBe(before);
  });

  it('starts the rep voice scaled by the phase gain and connected to the master', () => {
    const s = setup();
    s.engine.onCue({ kind: 'rep', ghost: undefined }, 'yoga');
    const voice = s.gains[1]!;
    expect(voice.gain.value).toBeCloseTo(0.3 * PHASE_GAIN.yoga);
    expect(voice.targets).toEqual([s.gains[0]]);
    expect(s.oscillators).toHaveLength(1);
    expect(s.gains[0]!.gain.value).toBe(MASTER_LEVEL);
  });

  it('drops a repeat while sounding and a voice while muted', () => {
    const s = setup();
    s.engine.onCue({ kind: 'rep', ghost: undefined }, 'kalari');
    s.engine.onCue({ kind: 'rep', ghost: undefined }, 'kalari');
    expect(s.oscillators).toHaveLength(1);
    s.engine.setMuted(true);
    s.now.ms = 1000;
    s.engine.onCue({ kind: 'rep', ghost: undefined }, 'kalari');
    expect(s.oscillators).toHaveLength(1);
  });

  it('raises the tick pitch for consecutive held seconds and restarts after a gap', () => {
    const s = setup();
    const hzs: number[] = [];
    for (let i = 0; i < 4; i++) {
      s.now.ms = i * 1000;
      s.engine.onCue({ kind: 'heldSecond' }, 'yoga');
      hzs.push(s.oscillators.at(-1)!.frequency.calls[0]!.value);
    }
    expect(hzs[1]!).toBeGreaterThan(hzs[0]!);
    expect(hzs[3]!).toBeGreaterThan(hzs[2]!);
    s.now.ms = 20000;
    s.engine.onCue({ kind: 'heldSecond' }, 'yoga');
    expect(s.oscillators.at(-1)!.frequency.calls[0]!.value).toBeCloseTo(hzs[0]!);
  });

  it('gives the calm flee no wobble oscillator and the Kalari flee one', () => {
    const calm = setup();
    calm.engine.onCue({ kind: 'ghostFlee', ghost: 'chathan' }, 'yoga');
    expect(calm.oscillators).toHaveLength(0);
    expect(calm.sources).toHaveLength(1);
    const kalari = setup();
    kalari.engine.onCue({ kind: 'ghostFlee', ghost: 'chathan' }, 'kalari');
    expect(kalari.oscillators).toHaveLength(2);
  });

  it('stays silent and throws nothing when a node cannot be built', () => {
    const s = setup();
    s.ctx.createOscillator = () => {
      throw new Error('boom');
    };
    expect(() => s.engine.onCue({ kind: 'rep', ghost: undefined }, 'kalari')).not.toThrow();
    expect(s.engine.isSilent).toBe(true);
  });
});

describe('AudioEngine.onAmbience', () => {
  function levels(s: ReturnType<typeof setup>): { night: number; dawn: number } {
    const [, night, dawn] = s.gains as [FakeGain, FakeGain, FakeGain];
    return { night: night.gain.value, dawn: dawn.gain.value };
  }

  it('does nothing before the first gesture', () => {
    const fake = makeFakeContext();
    const engine = new AudioEngine(() => fake.ctx, () => 0);
    engine.onAmbience(0, 'kalari');
    expect(fake.gains).toHaveLength(0);
  });

  it('is all night at sun 0 and all dawn near the top, crossfading between', () => {
    const s = setup();
    s.engine.onAmbience(0, 'kalari');
    expect(levels(s).night).toBeCloseTo(NIGHT_AMBIENCE.peakGain);
    expect(levels(s).dawn).toBe(0);
    s.engine.onAmbience(0.6, 'yoga');
    const mid = levels(s);
    expect(mid.night).toBeGreaterThan(0);
    expect(mid.dawn).toBeGreaterThan(0);
    s.engine.onAmbience(1, 'dawn');
    expect(levels(s).night).toBe(0);
    expect(levels(s).dawn).toBeCloseTo(DAWN_AMBIENCE.peakGain * PHASE_GAIN.breath);
  });

  it('builds the ambience once and is quieter in yoga than in Kalari at the same sun', () => {
    const s = setup();
    s.engine.onAmbience(0.1, 'kalari');
    const count = s.oscillators.length;
    const loud = levels(s).night;
    s.engine.onAmbience(0.1, 'yoga');
    expect(s.oscillators.length).toBe(count);
    expect(levels(s).night).toBeLessThan(loud);
  });

  it('starts bird chirps only once the dawn bed is audible, never more than 2 at once', () => {
    const s = setup();
    s.engine.onAmbience(0, 'kalari');
    const base = s.oscillators.length;
    s.engine.onAmbience(0.2, 'kalari');
    expect(s.oscillators.length).toBe(base);
    let maxAtOnce = 0;
    for (let ms = 0; ms < 30000; ms += 16) {
      s.now.ms = ms;
      const before = s.oscillators.length;
      s.engine.onAmbience(0.95, 'dawn');
      maxAtOnce = Math.max(maxAtOnce, s.oscillators.length - before);
    }
    const chirps = s.oscillators.length - base;
    expect(chirps).toBeGreaterThan(0);
    expect(maxAtOnce).toBeLessThanOrEqual(1);
    // The gap is at least 1800 ms, so 30 s holds at most 17 chirps.
    expect(chirps).toBeLessThanOrEqual(17);
  });
});
