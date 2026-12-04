import { describe, expect, it } from 'vitest';
import { AudioEngine, leanGainFactor } from './audioEngine';
import { makeFakeContext } from './fakeAudio.testSupport';
import { NIGHT_AMBIENCE } from './voices';

/** The Lean_In's drone rise on the sustained night bed (haunted-story Requirement 5.3). */
function setup() {
  const fake = makeFakeContext();
  const engine = new AudioEngine(() => fake.ctx, () => 0);
  engine.onFirstGesture();
  engine.onAmbience(0, 'kalari');
  const night = (): number => fake.gains[1]?.gain.value ?? Number.NaN;
  return { engine, night };
}

describe('AudioEngine.onLean', () => {
  it('raises the night drone by the given dB, never more than 3, and back to its level at 0', () => {
    const s = setup();
    const base = s.night();
    expect(base).toBeCloseTo(NIGHT_AMBIENCE.peakGain);
    s.engine.onLean(3);
    s.engine.onAmbience(0, 'kalari');
    expect(s.night()).toBeCloseTo(base * leanGainFactor(3), 9);
    s.engine.onLean(30);
    s.engine.onAmbience(0, 'kalari');
    expect(s.night()).toBeCloseTo(base * leanGainFactor(3), 9);
    s.engine.onLean(0);
    s.engine.onAmbience(0, 'kalari');
    expect(s.night()).toBeCloseTo(base, 9);
  });

  it('ignores a bad number and makes no sound before the first gesture', () => {
    const s = setup();
    s.engine.onLean(Number.NaN);
    s.engine.onAmbience(0, 'kalari');
    expect(s.night()).toBeCloseTo(NIGHT_AMBIENCE.peakGain);
    const fake = makeFakeContext();
    const cold = new AudioEngine(() => fake.ctx, () => 0);
    cold.onLean(3);
    cold.onAmbience(0, 'kalari');
    expect(fake.gains).toHaveLength(0);
  });
});
