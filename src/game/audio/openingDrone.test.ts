import { describe, expect, it } from 'vitest';
import { AudioEngine } from './audioEngine';
import { makeFakeContext } from './fakeAudio.testSupport';
import { MAX_VOICES, VOICE_BUDGET } from './mix';
import { MAX_CUE_PEAK, OPENING_DRONE } from './voices';

function setup() {
  const fake = makeFakeContext();
  let now = 0;
  const engine = new AudioEngine(() => fake.ctx, () => now);
  return { ...fake, engine, advance: (ms: number) => (now += ms) };
}

describe('OPENING_DRONE (haunted-story, Requirement 2.9, 2.10)', () => {
  it('has a peak gain above 0 and at most MAX_CUE_PEAK', () => {
    expect(OPENING_DRONE.peakGain).toBeGreaterThan(0);
    expect(OPENING_DRONE.peakGain).toBeLessThanOrEqual(MAX_CUE_PEAK);
  });

  it('is one slow drone and one short drum hit, all inside the voice duration, layer sum at most 1', () => {
    const drum = OPENING_DRONE.tones.filter((t) => t.durationMs <= 500);
    const drone = OPENING_DRONE.tones.filter((t) => t.durationMs > 500);
    expect(drum).toHaveLength(1);
    expect(drone.length).toBeGreaterThanOrEqual(1);
    for (const t of OPENING_DRONE.tones) expect(t.startMs + t.durationMs).toBeLessThanOrEqual(OPENING_DRONE.durationMs);
    expect(OPENING_DRONE.tones.reduce((s, t) => s + t.gain, 0)).toBeLessThanOrEqual(1);
    expect(OPENING_DRONE.peakGain * 2 + 0.1).toBeLessThanOrEqual(VOICE_BUDGET);
    expect(MAX_VOICES).toBeGreaterThan(1);
  });
});

describe('AudioEngine.onOpeningDrone', () => {
  it('plays nothing before the first gesture', () => {
    const s = setup();
    s.engine.onOpeningDrone();
    expect(s.oscillators).toHaveLength(0);
  });

  it('plays the drone and drum once after the first gesture, at the spec peak gain', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.engine.onOpeningDrone();
    expect(s.oscillators).toHaveLength(OPENING_DRONE.tones.length);
    const voiceGain = s.gains.find((g) => g.gain.value === OPENING_DRONE.peakGain);
    expect(voiceGain).toBeDefined();
    // A repeat while it is still sounding is dropped.
    s.engine.onOpeningDrone();
    expect(s.oscillators).toHaveLength(OPENING_DRONE.tones.length);
  });

  it('is silent while muted', () => {
    const s = setup();
    s.engine.onFirstGesture();
    s.engine.setMuted(true);
    s.engine.onOpeningDrone();
    expect(s.oscillators).toHaveLength(0);
  });

  it('counts in the Voice_Budget: refused when the budget is full, and it uses budget itself', () => {
    const full = setup();
    full.engine.onFirstGesture();
    expect(full.engine.startVoice('other', 0.75, 10000, 'kalari')).toBe(true);
    full.engine.onOpeningDrone();
    expect(full.oscillators).toHaveLength(0);

    const s = setup();
    s.engine.onFirstGesture();
    s.engine.onOpeningDrone();
    expect(s.engine.startVoice('other', 0.75, 10000, 'kalari')).toBe(false);
    s.advance(OPENING_DRONE.durationMs + 1);
    expect(s.engine.startVoice('other', 0.75, 10000, 'kalari')).toBe(true);
  });
});
