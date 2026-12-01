import { describe, expect, it } from 'vitest';
import { CUE_KINDS } from '../cues';
import type { Cue, Phase } from '../cues';
import { MAX_VOICES, VOICE_BUDGET, phaseGain } from './mix';
import {
  DAWN_AMBIENCE,
  HELD_BASE_HZ,
  HELD_SECONDS_CAP,
  MAX_CONCURRENT_CHIRPS,
  MAX_CUE_PEAK,
  NIGHT_AMBIENCE,
  SILENT_CUES,
  canChirp,
  chirpGapMs,
  heldSecondVoice,
  voiceFor,
} from './voices';
import type { VoiceSpec } from './voices';

const PHASES: readonly Phase[] = ['kalari', 'yoga', 'breath', 'dawn'];

function sample(kind: Cue['kind']): Cue {
  switch (kind) {
    case 'rep':
      return { kind, ghost: undefined };
    case 'ghostFlee':
      return { kind, ghost: 'yakshi' };
    case 'phaseChange':
      return { kind, phase: 'yoga' };
    default:
      return { kind } as Cue;
  }
}

/** The largest sum of layer gains sounding at the same moment. */
function maxLayerOverlap(spec: VoiceSpec): number {
  const layers = [...spec.tones, ...spec.noises];
  let worst = 0;
  for (const probe of layers) {
    const t = probe.startMs + 1;
    const sum = layers
      .filter((l) => l.startMs <= t && t < l.startMs + l.durationMs)
      .reduce((s, l) => s + l.gain, 0);
    worst = Math.max(worst, sum);
  }
  return worst;
}

describe('voiceFor', () => {
  it('maps every cue kind to a voice, except the two silent ones', () => {
    for (const kind of CUE_KINDS) {
      const spec = voiceFor(sample(kind), 'kalari');
      if (SILENT_CUES.includes(kind)) expect(spec).toBeUndefined();
      else expect(spec?.id).toBe(kind);
    }
    expect([...SILENT_CUES]).toEqual(['sessionReset', 'phaseChange']);
  });

  it('keeps every voice inside the budget and every layer sum at or under 1', () => {
    for (const phase of PHASES) {
      for (const kind of CUE_KINDS) {
        const spec = voiceFor(sample(kind), phase);
        if (spec === undefined) continue;
        expect(spec.peakGain).toBeGreaterThan(0);
        expect(spec.peakGain).toBeLessThanOrEqual(MAX_CUE_PEAK);
        expect(maxLayerOverlap(spec)).toBeLessThanOrEqual(1);
        const end = Math.max(...[...spec.tones, ...spec.noises].map((l) => l.startMs + l.durationMs));
        expect(end).toBeLessThanOrEqual(spec.durationMs);
      }
    }
    // Two of the largest voices plus a third still fit one budget.
    expect(MAX_CUE_PEAK * 2 + 0.1).toBeLessThanOrEqual(VOICE_BUDGET);
    expect(MAX_VOICES).toBeGreaterThan(0);
  });

  it('has the right shapes: drum tap, triangle tick, fifth, bell, whoosh, breaths, dawn chord', () => {
    const rep = voiceFor(sample('rep'), 'kalari')!;
    expect(rep.tones[0]).toMatchObject({ type: 'sine', durationMs: 90 });
    expect(rep.tones[0]!.hz).toBeLessThan(200);
    expect(rep.tones[0]!.endHz!).toBeLessThan(rep.tones[0]!.hz);

    expect(voiceFor(sample('heldSecond'), 'yoga')!.tones[0]).toMatchObject({ type: 'triangle', durationMs: 60 });

    const side = voiceFor(sample('sideChange'), 'kalari')!;
    expect(side.tones).toHaveLength(2);
    expect(side.tones[1]!.hz / side.tones[0]!.hz).toBeCloseTo(1.5);

    const bell = voiceFor(sample('moveComplete'), 'kalari')!;
    expect(bell.durationMs).toBe(500);
    expect(bell.tones[1]!.hz).toBeGreaterThan(bell.tones[0]!.hz);

    const flee = voiceFor(sample('ghostFlee'), 'kalari')!;
    expect(flee.noises[0]).toMatchObject({ filter: 'lowpass', durationMs: 700 });
    expect(flee.noises[0]!.endHz!).toBeLessThan(flee.noises[0]!.hz);

    const inn = voiceFor(sample('breathIn'), 'breath')!;
    const out = voiceFor(sample('breathOut'), 'breath')!;
    expect(inn.durationMs).toBe(1500);
    expect(inn.tones[0]!.endHz!).toBeGreaterThan(inn.tones[0]!.hz);
    expect(out.tones[0]!.endHz!).toBeLessThan(out.tones[0]!.hz);
    expect(inn.tones[0]!.attackMs).toBeGreaterThan(out.tones[0]!.attackMs);

    const dawn = voiceFor(sample('dawn'), 'dawn')!;
    expect(dawn.durationMs).toBe(2000);
    const notes = dawn.tones.map((t) => t.hz);
    expect(notes).toEqual([...notes].sort((a, b) => a - b));
    expect(dawn.tones.map((t) => t.startMs)).toEqual([0, 350, 700]);
  });
});

describe('the comic wobble', () => {
  it('is in the Kalari flee only; calm phases get the same soft whoosh with no wobble', () => {
    const kalari = voiceFor(sample('ghostFlee'), 'kalari')!;
    expect(kalari.tones.some((t) => t.wobble !== undefined)).toBe(true);
    for (const phase of ['yoga', 'breath', 'dawn'] as const) {
      const calm = voiceFor(sample('ghostFlee'), phase)!;
      expect(calm.tones).toEqual([]);
      expect(calm.tones.some((t) => t.wobble !== undefined)).toBe(false);
      expect(calm.noises).toEqual(kalari.noises);
      expect(calm.peakGain).toBe(kalari.peakGain);
    }
  });

  it('is the only comic voice: no other cue has a wobble in any phase', () => {
    for (const phase of PHASES) {
      for (const kind of CUE_KINDS) {
        if (kind === 'ghostFlee') continue;
        const spec = voiceFor(sample(kind), phase);
        expect(spec?.tones.some((t) => t.wobble !== undefined) ?? false).toBe(false);
      }
    }
  });

  it('has no voice for a missed rep: the only rep voice belongs to the rep cue', () => {
    expect(CUE_KINDS.some((k) => (k as string) === 'missedRep' || (k as string) === 'miss')).toBe(false);
  });
});

describe('held-second tick', () => {
  it('rises with held seconds, is capped, and stays quiet', () => {
    const hz = (n: number): number => heldSecondVoice(n).tones[0]!.hz;
    for (let n = 1; n <= HELD_SECONDS_CAP; n++) expect(hz(n)).toBeGreaterThan(hz(n - 1));
    expect(hz(HELD_SECONDS_CAP + 50)).toBe(hz(HELD_SECONDS_CAP));
    expect(hz(0)).toBe(HELD_BASE_HZ);
    expect(hz(Number.NaN)).toBe(HELD_BASE_HZ);
    const quiet = Math.max(...CUE_KINDS.map((k) => voiceFor(sample(k), 'kalari')?.peakGain ?? 0));
    expect(heldSecondVoice(10).peakGain).toBeLessThan(quiet);
    expect(heldSecondVoice(20).peakGain).toBeLessThanOrEqual(0.1);
  });
});

describe('calm phases are quieter than Kalari', () => {
  it('scales every cue voice down in yoga, breath and dawn', () => {
    for (const kind of CUE_KINDS) {
      const spec = voiceFor(sample(kind), 'kalari');
      if (spec === undefined) continue;
      expect(spec.peakGain * phaseGain('yoga')).toBeLessThan(spec.peakGain * phaseGain('kalari'));
      expect(spec.peakGain * phaseGain('breath')).toBeLessThan(spec.peakGain * phaseGain('yoga'));
    }
  });
});

describe('ambience specs', () => {
  it('night has crickets, a low drone and wind; dawn has a warmer drone and capped birds', () => {
    expect(NIGHT_AMBIENCE.beds.some((b) => b.filter === 'bandpass' && b.gateHz !== undefined)).toBe(true);
    expect(NIGHT_AMBIENCE.beds.some((b) => b.filter === 'lowpass' && b.drift !== undefined)).toBe(true);
    const nightDrone = NIGHT_AMBIENCE.drones[0]!;
    expect(nightDrone.hz).toBeLessThan(80);
    for (const d of DAWN_AMBIENCE.drones) {
      expect(d.cutoffHz).toBeGreaterThan(nightDrone.cutoffHz);
      expect(d.hz).toBeGreaterThan(nightDrone.hz);
    }
    expect(DAWN_AMBIENCE.chirp?.maxConcurrent).toBe(MAX_CONCURRENT_CHIRPS);
    expect(NIGHT_AMBIENCE.chirp).toBeUndefined();
  });

  it('keeps ambience peaks well under the cue peaks and layer gains at or under 1', () => {
    for (const a of [NIGHT_AMBIENCE, DAWN_AMBIENCE]) {
      expect(a.peakGain).toBeLessThan(0.2);
      const sum = [...a.drones, ...a.beds].reduce((s, l) => s + l.gain, 0);
      expect(sum).toBeLessThanOrEqual(1);
    }
  });

  it('caps concurrent chirps at 2 and gives deterministic gaps inside the range', () => {
    expect(canChirp([], 0)).toBe(true);
    expect(canChirp([100], 0)).toBe(true);
    expect(canChirp([100, 120], 0)).toBe(false);
    expect(canChirp([100, 120], 100)).toBe(true);
    const chirp = DAWN_AMBIENCE.chirp!;
    for (let i = 0; i < 50; i++) {
      const gap = chirpGapMs(chirp, i);
      expect(gap).toBeGreaterThanOrEqual(chirp.minGapMs);
      expect(gap).toBeLessThanOrEqual(chirp.maxGapMs);
      expect(chirpGapMs(chirp, i)).toBe(gap);
    }
  });
});
