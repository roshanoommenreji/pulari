/**
 * Voice specs (haunted-ui-and-audio, Requirement 9): pure data for every cue
 * sound and both ambiences. Frequencies, envelopes, durations and peak gains
 * only, so the shape of each sound is testable without rendering any audio.
 * No Web Audio, no DOM, no clock, no storage.
 *
 * A missed rep, a broken hold, a hint and a skip offer have no cue and no
 * voice here, so they make no sound (Requirement 6.9).
 */
import type { Cue, CueKind, Phase } from '../cues';

/** One oscillator in a voice. */
export interface ToneLayer {
  readonly type: 'sine' | 'triangle';
  readonly hz: number;
  /** If set, the pitch glides exponentially from `hz` to this over the layer. */
  readonly endHz?: number;
  readonly startMs: number;
  readonly durationMs: number;
  readonly attackMs: number;
  /** Peak of this layer, as a fraction of the voice's peak gain. */
  readonly gain: number;
  /** A pitch wobble: a slow oscillator added to the frequency (the comic ghost wobble). */
  readonly wobble?: { readonly rateHz: number; readonly depthHz: number };
}

/** One burst of generated noise through a filter. */
export interface NoiseLayer {
  readonly filter: 'lowpass' | 'bandpass';
  readonly hz: number;
  readonly endHz?: number;
  readonly q: number;
  readonly startMs: number;
  readonly durationMs: number;
  readonly attackMs: number;
  readonly gain: number;
}

export interface VoiceSpec {
  readonly id: string;
  readonly durationMs: number;
  /** Peak gain of the whole voice before the phase gain (Voice_Budget unit). */
  readonly peakGain: number;
  readonly tones: readonly ToneLayer[];
  readonly noises: readonly NoiseLayer[];
}

/** Cue kinds that make no sound by design (a reset and a phase change are heard through other cues). */
export const SILENT_CUES: readonly CueKind[] = Object.freeze(['sessionReset', 'phaseChange'] as const);

/** The largest peak gain of any cue voice. Keeps two or three voices inside VOICE_BUDGET. */
export const MAX_CUE_PEAK = 0.4;

const REP: VoiceSpec = {
  id: 'rep',
  durationMs: 90,
  peakGain: 0.3,
  tones: [{ type: 'sine', hz: 150, endHz: 70, startMs: 0, durationMs: 90, attackMs: 3, gain: 1 }],
  noises: [],
};

export const HELD_BASE_HZ = 880;
export const HELD_STEP = 1.02;
/** Held seconds past this add no more pitch. */
export const HELD_SECONDS_CAP = 20;

/** The held-second tick. Pitch is `HELD_BASE_HZ * 1.02^seconds`, capped. Quiet by design. */
export function heldSecondVoice(heldSeconds: number): VoiceSpec {
  const n = Math.min(HELD_SECONDS_CAP, Math.max(0, Number.isFinite(heldSeconds) ? Math.floor(heldSeconds) : 0));
  return {
    id: 'heldSecond',
    durationMs: 60,
    peakGain: 0.1,
    tones: [{ type: 'triangle', hz: HELD_BASE_HZ * Math.pow(HELD_STEP, n), startMs: 0, durationMs: 60, attackMs: 4, gain: 1 }],
    noises: [],
  };
}

const SIDE_CHANGE: VoiceSpec = {
  id: 'sideChange',
  durationMs: 170,
  peakGain: 0.18,
  tones: [
    { type: 'sine', hz: 440, startMs: 0, durationMs: 70, attackMs: 4, gain: 0.9 },
    { type: 'sine', hz: 660, startMs: 90, durationMs: 80, attackMs: 4, gain: 0.9 },
  ],
  noises: [],
};

const MOVE_COMPLETE: VoiceSpec = {
  id: 'moveComplete',
  durationMs: 500,
  peakGain: 0.35,
  tones: [
    { type: 'sine', hz: 880, startMs: 0, durationMs: 500, attackMs: 5, gain: 0.7 },
    { type: 'sine', hz: 2640, startMs: 0, durationMs: 340, attackMs: 5, gain: 0.25 },
  ],
  noises: [],
};

const WHOOSH: NoiseLayer = {
  filter: 'lowpass',
  hz: 2400,
  endHz: 300,
  q: 0.7,
  startMs: 0,
  durationMs: 700,
  attackMs: 60,
  gain: 0.7,
};

const FLEE_SOFT: VoiceSpec = {
  id: 'ghostFlee',
  durationMs: 700,
  peakGain: 0.3,
  tones: [],
  noises: [WHOOSH],
};

/** The whoosh plus a small comic wobble. Kalari only (Requirement 9.7). */
const FLEE_COMIC: VoiceSpec = {
  ...FLEE_SOFT,
  tones: [
    {
      type: 'sine',
      hz: 480,
      endHz: 300,
      startMs: 100,
      durationMs: 450,
      attackMs: 30,
      gain: 0.3,
      wobble: { rateHz: 14, depthHz: 60 },
    },
  ],
};

const BREATH_IN: VoiceSpec = {
  id: 'breathIn',
  durationMs: 1500,
  peakGain: 0.15,
  tones: [{ type: 'sine', hz: 220, endHz: 330, startMs: 0, durationMs: 1500, attackMs: 1200, gain: 1 }],
  noises: [],
};

const BREATH_OUT: VoiceSpec = {
  id: 'breathOut',
  durationMs: 1500,
  peakGain: 0.15,
  tones: [{ type: 'sine', hz: 330, endHz: 200, startMs: 0, durationMs: 1500, attackMs: 150, gain: 1 }],
  noises: [],
};

const DAWN: VoiceSpec = {
  id: 'dawn',
  durationMs: 2000,
  peakGain: 0.25,
  tones: [
    { type: 'sine', hz: 261.63, startMs: 0, durationMs: 2000, attackMs: 300, gain: 0.33 },
    { type: 'sine', hz: 329.63, startMs: 350, durationMs: 1650, attackMs: 300, gain: 0.33 },
    { type: 'sine', hz: 392.0, startMs: 700, durationMs: 1300, attackMs: 300, gain: 0.33 },
  ],
  noises: [],
};

/** Every cue voice that does not depend on the phase or a counter. */
export const FIXED_VOICES: Readonly<Record<'rep' | 'sideChange' | 'moveComplete' | 'breathIn' | 'breathOut' | 'dawn', VoiceSpec>> =
  Object.freeze({
    rep: REP,
    sideChange: SIDE_CHANGE,
    moveComplete: MOVE_COMPLETE,
    breathIn: BREATH_IN,
    breathOut: BREATH_OUT,
    dawn: DAWN,
  });

/**
 * The story opening's sound (haunted-story, Requirement 2.9): one slow drone and
 * one soft drum hit, played once at the start of Story_Line 5. A sound level
 * set by ear like the other voice gains, kept under MAX_CUE_PEAK (design S8).
 * It is not a Cue, so `voiceFor` never returns it.
 */
export const OPENING_DRONE: VoiceSpec = {
  id: 'openingDrone',
  durationMs: 5000,
  peakGain: 0.3,
  tones: [
    // The drone: two low sines a fifth apart, a slow swell and a long fall.
    { type: 'sine', hz: 55, startMs: 0, durationMs: 5000, attackMs: 1500, gain: 0.35 },
    { type: 'sine', hz: 82.5, startMs: 0, durationMs: 5000, attackMs: 1800, gain: 0.2 },
    // The drum: one soft low thump with a short pitch drop.
    { type: 'sine', hz: 110, endHz: 48, startMs: 0, durationMs: 380, attackMs: 6, gain: 0.4 },
  ],
  noises: [],
};

export const FLEE_VOICE_SOFT = FLEE_SOFT;
export const FLEE_VOICE_COMIC = FLEE_COMIC;

/**
 * The voice for a cue in a phase, or `undefined` for a silent cue.
 * `ghostFlee` gets the comic wobble only in the Kalari phase; in yoga, breath
 * and dawn it is the soft whoosh alone (Requirement 9.7). `heldSeconds` is the
 * count of consecutive held seconds, used for the tick's pitch.
 */
export function voiceFor(cue: Cue, phase: Phase, heldSeconds = 1): VoiceSpec | undefined {
  switch (cue.kind) {
    case 'sessionReset':
    case 'phaseChange':
      return undefined;
    case 'heldSecond':
      return heldSecondVoice(heldSeconds);
    case 'ghostFlee':
      return phase === 'kalari' ? FLEE_COMIC : FLEE_SOFT;
    case 'rep':
    case 'sideChange':
    case 'moveComplete':
    case 'breathIn':
    case 'breathOut':
    case 'dawn':
      return FIXED_VOICES[cue.kind];
  }
}

/** A drone: one oscillator through a lowpass filter. */
export interface DroneLayer {
  readonly type: 'sine' | 'triangle';
  readonly hz: number;
  readonly cutoffHz: number;
  readonly gain: number;
}

/** A looping noise bed: crickets (gated bandpass) or wind (drifting lowpass). */
export interface NoiseBed {
  readonly filter: 'lowpass' | 'bandpass';
  readonly hz: number;
  readonly q: number;
  readonly gain: number;
  /** Chops the bed on and off at this rate (crickets). */
  readonly gateHz?: number;
  /** Slowly moves the filter frequency (wind). */
  readonly drift?: { readonly rateHz: number; readonly depthHz: number };
}

/** A short bird chirp, played now and then in the dawn ambience. */
export interface ChirpSpec {
  readonly hz: number;
  readonly endHz: number;
  readonly durationMs: number;
  readonly gain: number;
  readonly maxConcurrent: number;
  readonly minGapMs: number;
  readonly maxGapMs: number;
}

export interface AmbienceSpec {
  readonly id: 'night' | 'dawn';
  /** Level at full crossfade, before the phase gain. Low, so cues stay on top. */
  readonly peakGain: number;
  readonly drones: readonly DroneLayer[];
  readonly beds: readonly NoiseBed[];
  readonly chirp?: ChirpSpec;
}

export const NIGHT_AMBIENCE: AmbienceSpec = {
  id: 'night',
  peakGain: 0.14,
  drones: [{ type: 'sine', hz: 55, cutoffHz: 120, gain: 0.45 }],
  beds: [
    { filter: 'bandpass', hz: 4600, q: 8, gain: 0.2, gateHz: 7 },
    { filter: 'lowpass', hz: 380, q: 0.7, gain: 0.3, drift: { rateHz: 0.12, depthHz: 150 } },
  ],
};

export const DAWN_AMBIENCE: AmbienceSpec = {
  id: 'dawn',
  peakGain: 0.14,
  drones: [
    { type: 'sine', hz: 110, cutoffHz: 900, gain: 0.35 },
    { type: 'triangle', hz: 165, cutoffHz: 900, gain: 0.15 },
  ],
  beds: [],
  chirp: { hz: 2600, endHz: 3600, durationMs: 140, gain: 0.4, maxConcurrent: 2, minGapMs: 1800, maxGapMs: 4200 },
};

/** At most this many bird chirps sound at once (Requirement 9.6). */
export const MAX_CONCURRENT_CHIRPS = 2;

/** Whether a new chirp may start: fewer than the cap are still sounding at `nowMs`. */
export function canChirp(activeEndsMs: readonly number[], nowMs: number, max: number = MAX_CONCURRENT_CHIRPS): boolean {
  return activeEndsMs.filter((end) => end > nowMs).length < max;
}

/** A deterministic gap before chirp number `index`, between the spec's min and max. */
export function chirpGapMs(chirp: ChirpSpec, index: number): number {
  const x = Math.sin((index + 1) * 12.9898) * 43758.5453;
  const frac = x - Math.floor(x);
  return chirp.minGapMs + frac * (chirp.maxGapMs - chirp.minGapMs);
}
