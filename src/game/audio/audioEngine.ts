/**
 * The audio engine lifecycle (haunted-ui-and-audio, Requirement 8).
 * Web Audio only: no audio file, no network. The context is created lazily on
 * the first gesture, all sound passes one master gain and one compressor set as
 * a limiter, and any failure leaves the game silent instead of throwing.
 * The context is injected, so the tests need no browser. No storage is used:
 * mute lives in memory only.
 */
import type { Cue, Phase } from '../cues';
import { LEAN_DRONE_MAX_DB } from '../leanIn';
import { DUCK_LEVEL, DUCK_RAMP_S, MASTER_LEVEL, VoiceLedger, dawnAmbienceLevel, nightAmbienceLevel, phaseGain } from './mix';
import { buildAmbience, buildChirp, buildVoice } from './synth';
import { DAWN_AMBIENCE, NIGHT_AMBIENCE, OPENING_DRONE, canChirp, chirpGapMs, voiceFor } from './voices';

export interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
  cancelScheduledValues?(time: number): unknown;
}

export interface AudioNodeLike {
  connect(node: unknown): unknown;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: ParamLike;
}

export interface OscillatorLike extends AudioNodeLike {
  type: 'sine' | 'triangle' | 'square' | 'sawtooth';
  readonly frequency: ParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadLike extends AudioNodeLike {
  type: 'lowpass' | 'bandpass' | 'highpass';
  readonly frequency: ParamLike;
  readonly Q: ParamLike;
}

export interface BufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface BufferSourceLike extends AudioNodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface CompressorLike extends AudioNodeLike {
  readonly threshold: ParamLike;
  readonly knee: ParamLike;
  readonly ratio: ParamLike;
  readonly attack: ParamLike;
  readonly release: ParamLike;
}

/** The small part of AudioContext the engine uses. Same idea as dev/recorder/cues.ts. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly sampleRate: number;
  createGain(): GainNodeLike;
  createDynamicsCompressor(): CompressorLike;
  createOscillator(): OscillatorLike;
  createBiquadFilter(): BiquadLike;
  createBufferSource(): BufferSourceLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

/** Limiter settings: peaks are limited whatever the voices do (Requirement 8.7). */
export const LIMITER = Object.freeze({
  thresholdDb: -12,
  kneeDb: 0,
  ratio: 12,
  attackS: 0.003,
  releaseS: 0.1,
});

/** The gain factor of a rise of `db` decibels: 10^(db/20). 1 at 0 dB, about 1.41 at 3 dB. */
export function leanGainFactor(db: number): number {
  return Math.pow(10, Math.max(0, Number.isFinite(db) ? db : 0) / 20);
}

/** Called by a voice builder to wire its nodes into the voice's gain node. */
export type VoiceBuilder = (ctx: AudioContextLike, out: GainNodeLike) => void;

/** Held-second cues further apart than this start a new run (the pitch restarts). */
const HELD_RUN_GAP_MS = 1500;

export class AudioEngine {
  private ctx: AudioContextLike | undefined;
  private master: GainNodeLike | undefined;
  private silent = false;
  private muted = false;
  private hidden = false;
  private ducked = false;
  private readonly ledger = new VoiceLedger();
  private ambience: { night: GainNodeLike; dawn: GainNodeLike } | undefined;
  private leanDb = 0;
  private heldCount = 0;
  private lastHeldAtMs = Number.NEGATIVE_INFINITY;
  private chirpEnds: number[] = [];
  private chirpIndex = 0;
  private nextChirpAtMs = 0;

  constructor(
    private readonly factory: () => AudioContextLike,
    private readonly nowMs: () => number,
  ) {
    // No context is created here (Requirement 8.2).
  }

  /** The context exists only after the first gesture (and only if it could be made). */
  get hasContext(): boolean {
    return this.ctx !== undefined;
  }

  /** True once creating or resuming the context failed, or Web Audio is missing. */
  get isSilent(): boolean {
    return this.silent;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Creates the context and the master chain, or resumes it. Safe to call more than once. */
  onFirstGesture(): void {
    if (this.silent) return;
    if (this.ctx === undefined) {
      try {
        const ctx = this.factory();
        const master = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = LIMITER.thresholdDb;
        limiter.knee.value = LIMITER.kneeDb;
        limiter.ratio.value = LIMITER.ratio;
        limiter.attack.value = LIMITER.attackS;
        limiter.release.value = LIMITER.releaseS;
        master.gain.value = this.masterTarget();
        master.connect(limiter);
        limiter.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
      } catch {
        this.goSilent();
        return;
      }
    }
    if (!this.hidden) this.resume();
  }

  /** Mute sets the master gain to 0 and blocks new voices. Never stored (Requirement 8.4). */
  setMuted(on: boolean): void {
    this.muted = on;
    if (this.master !== undefined) {
      this.master.gain.cancelScheduledValues?.(this.ctx?.currentTime ?? 0);
      this.master.gain.value = this.masterTarget();
    }
    if (!on && !this.hidden) this.resume();
  }

  /**
   * Lowers the master gain to DUCK_LEVEL while an utterance speaks and restores
   * it afterwards, with a short linear ramp so the change is not a jump
   * (player-feedback, Requirement 3.19). Does nothing audible while muted.
   */
  setDuck(on: boolean): void {
    if (this.ducked === on) return;
    this.ducked = on;
    const ctx = this.ctx;
    const master = this.master;
    if (this.silent || this.muted || ctx === undefined || master === undefined) return;
    try {
      const now = ctx.currentTime;
      const gain = master.gain;
      gain.cancelScheduledValues?.(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(this.masterTarget(), now + DUCK_RAMP_S);
    } catch {
      this.goSilent();
    }
  }

  private masterTarget(): number {
    if (this.muted) return 0;
    return this.ducked ? MASTER_LEVEL * DUCK_LEVEL : MASTER_LEVEL;
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** The page is hidden: suspend the context (Requirement 8.5). */
  onVisibilityHidden(): void {
    this.hidden = true;
    if (this.ctx === undefined || this.silent) return;
    try {
      this.ctx.suspend().catch(() => this.goSilent());
    } catch {
      this.goSilent();
    }
  }

  /** The page is visible again: resume, unless muted. */
  onVisibilityVisible(): void {
    this.hidden = false;
    if (!this.muted) this.resume();
  }

  /**
   * Starts one voice if the Voice_Budget allows (Requirement 8.8). The voice's
   * gain node is set to `peakGain` scaled by the phase gain and connected to the
   * master; `build` (task 2.5) adds the oscillators and noise to it.
   * Returns whether the voice started.
   */
  startVoice(kind: string, peakGain: number, durationMs: number, phase: Phase, build?: VoiceBuilder): boolean {
    const ctx = this.ctx;
    const master = this.master;
    if (this.silent || this.muted || this.hidden || ctx === undefined || master === undefined) return false;
    const scaled = peakGain * phaseGain(phase);
    if (!this.ledger.tryStart(kind, scaled, durationMs, this.nowMs())) return false;
    try {
      const voice = ctx.createGain();
      voice.gain.value = scaled;
      voice.connect(master);
      build?.(ctx, voice);
    } catch {
      this.goSilent();
      return false;
    }
    return true;
  }

  /**
   * Plays the voice for a cue in a phase (Requirement 9.2). Silent cues, a muted
   * or silent engine and a voice the budget refuses all do nothing. A missed rep
   * is not a cue, so it never reaches here.
   */
  onCue(cue: Cue, phase: Phase): void {
    const nowMs = this.nowMs();
    if (cue.kind === 'heldSecond') {
      this.heldCount = nowMs - this.lastHeldAtMs <= HELD_RUN_GAP_MS ? this.heldCount + 1 : 1;
      this.lastHeldAtMs = nowMs;
    } else if (cue.kind !== 'ghostFlee' && cue.kind !== 'breathIn' && cue.kind !== 'breathOut') {
      this.heldCount = 0;
    }
    const spec = voiceFor(cue, phase, this.heldCount);
    if (spec === undefined) return;
    this.startVoice(spec.id, spec.peakGain, spec.durationMs, phase, buildVoice(spec));
  }

  /**
   * Plays the story opening's drone and drum once (haunted-story, Requirement
   * 2.9). Same rules as a cue: nothing before the first gesture, nothing while
   * muted or hidden, and the Voice_Budget decides. It is played at the full
   * phase gain, so its level is its `peakGain`, under MAX_CUE_PEAK.
   */
  onOpeningDrone(): void {
    this.startVoice(OPENING_DRONE.id, OPENING_DRONE.peakGain, OPENING_DRONE.durationMs, 'kalari', buildVoice(OPENING_DRONE));
  }

  /**
   * Sets the night and dawn ambience levels from the sun height (Requirement
   * 9.1) and now and then starts a bird chirp once the dawn bed is audible.
   */
  onAmbience(sunHeight: number, phase: Phase): void {
    const ctx = this.ctx;
    const master = this.master;
    if (this.silent || ctx === undefined || master === undefined) return;
    try {
      if (this.ambience === undefined) {
        const night = ctx.createGain();
        const dawn = ctx.createGain();
        night.gain.value = 0;
        dawn.gain.value = 0;
        night.connect(master);
        dawn.connect(master);
        buildAmbience(ctx, NIGHT_AMBIENCE, night);
        buildAmbience(ctx, DAWN_AMBIENCE, dawn);
        this.ambience = { night, dawn };
      }
      const calm = phaseGain(phase);
      const nightLevel = nightAmbienceLevel(sunHeight);
      const dawnLevel = dawnAmbienceLevel(sunHeight);
      this.ambience.night.gain.value = NIGHT_AMBIENCE.peakGain * nightLevel * calm * leanGainFactor(this.leanDb);
      this.ambience.dawn.gain.value = DAWN_AMBIENCE.peakGain * dawnLevel * calm;
      this.maybeChirp(dawnLevel, calm);
    } catch {
      this.goSilent();
    }
  }

  /**
   * The Lean_In's drone rise in dB (haunted-story Requirement 5.3), 0 to `LEAN_DRONE_MAX_DB`. The
   * sustained night drone is the night ambience bed, which already runs from the first gesture; the
   * rise scales its gain on the next `onAmbience`. The caller (`boot.ts`) passes the controller's
   * eased value every update, so the 1.5 s ease-back on a Progress_Event is the caller's curve.
   * Nothing is audible before the first gesture, while muted or while hidden.
   */
  onLean(db: number): void {
    this.leanDb = Math.min(LEAN_DRONE_MAX_DB, Math.max(0, Number.isFinite(db) ? db : 0));
  }

  private maybeChirp(dawnLevel: number, calm: number): void {
    const chirp = DAWN_AMBIENCE.chirp;
    const ambience = this.ambience;
    const ctx = this.ctx;
    if (chirp === undefined || ambience === undefined || ctx === undefined || dawnLevel < 0.05) return;
    if (this.muted || this.hidden) return;
    const nowMs = this.nowMs();
    this.chirpEnds = this.chirpEnds.filter((end) => end > nowMs);
    if (nowMs < this.nextChirpAtMs || !canChirp(this.chirpEnds, nowMs, chirp.maxConcurrent)) return;
    const out = ctx.createGain();
    out.gain.value = dawnLevel * calm;
    out.connect(ambience.dawn);
    buildChirp(ctx, chirp, out);
    this.chirpEnds.push(nowMs + chirp.durationMs);
    this.nextChirpAtMs = nowMs + chirpGapMs(chirp, this.chirpIndex);
    this.chirpIndex += 1;
  }

  private resume(): void {
    const ctx = this.ctx;
    if (ctx === undefined || this.silent) return;
    try {
      ctx.resume().catch(() => this.goSilent());
    } catch {
      this.goSilent();
    }
  }

  private goSilent(): void {
    this.silent = true;
    this.ledger.clear();
  }
}

/** The browser factory. Throws when Web Audio is missing, which the engine turns into silence. */
export function createBrowserAudioContext(): AudioContextLike {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (Ctor === undefined) throw new Error('Web Audio is not available');
  return new Ctor();
}
