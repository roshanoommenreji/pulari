/**
 * Mix rules for the audio engine (haunted-ui-and-audio, Requirements 8.8, 8.9, 9.3).
 * Pure: no Web Audio, no DOM, no clock of its own, no storage.
 */
import type { CueKind, Phase } from '../cues';

/** The most the peak gains of all sounding voices may add up to. */
export const VOICE_BUDGET = 1.0;

/** A hard cap on simultaneous voices, a second guard next to the gain sum. */
export const MAX_VOICES = 6;

/** Master level when not muted. Leaves headroom before the limiter. */
export const MASTER_LEVEL = 0.8;

/** Master gain factor while an utterance is speaking (player-feedback, Requirement 3.19). */
export const DUCK_LEVEL = 0.4;

/** Seconds the master gain takes to move to or from the ducked level. */
export const DUCK_RAMP_S = 0.12;

/** Cue gain by phase: Kalari is the loudest, yoga and breath are calmer. */
export const PHASE_GAIN: Readonly<Record<'kalari' | 'yoga' | 'breath', number>> = Object.freeze({
  kalari: 1.0,
  yoga: 0.6,
  breath: 0.45,
});

/** The gain for a phase. The dawn screen is as quiet as the breath phase. */
export function phaseGain(phase: Phase): number {
  return phase === 'dawn' ? PHASE_GAIN.breath : PHASE_GAIN[phase];
}

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** Night ambience level: 1 at sun height 0, falling linearly to 0 at 0.9 and above (Requirement 9.1). */
export function nightAmbienceLevel(sunHeight: number): number {
  return clamp01(1 - sunHeight / 0.9);
}

/** Dawn ambience level: 0 at sun height 0.3 and below, rising linearly to 1 at 0.9 (Requirement 9.1). */
export function dawnAmbienceLevel(sunHeight: number): number {
  return clamp01((sunHeight - 0.3) / 0.6);
}

/** One voice that is sounding, or was, with the time it ends. */
interface LedgerEntry {
  readonly kind: CueKind | string;
  readonly endsAtMs: number;
  readonly peakGain: number;
}

/**
 * The Voice_Budget ledger. A voice may start only if the peak gains of all
 * sounding voices plus its own stay within the budget and the voice cap, and a
 * repeat of a kind that is still sounding is dropped.
 */
export class VoiceLedger {
  private entries: LedgerEntry[] = [];

  constructor(
    private readonly budget: number = VOICE_BUDGET,
    private readonly maxVoices: number = MAX_VOICES,
  ) {}

  private prune(nowMs: number): void {
    this.entries = this.entries.filter((e) => e.endsAtMs > nowMs);
  }

  /** Sum of the peak gains of the voices sounding at `nowMs`. */
  total(nowMs: number): number {
    this.prune(nowMs);
    return this.entries.reduce((sum, e) => sum + e.peakGain, 0);
  }

  count(nowMs: number): number {
    this.prune(nowMs);
    return this.entries.length;
  }

  canStart(kind: string, peakGain: number, nowMs: number): boolean {
    this.prune(nowMs);
    if (!(peakGain > 0) || !Number.isFinite(peakGain)) return false;
    if (this.entries.some((e) => e.kind === kind)) return false;
    if (this.entries.length >= this.maxVoices) return false;
    return this.total(nowMs) + peakGain <= this.budget + 1e-9;
  }

  /** Records the voice if it may start. Returns whether it did. */
  tryStart(kind: string, peakGain: number, durationMs: number, nowMs: number): boolean {
    if (!this.canStart(kind, peakGain, nowMs)) return false;
    this.entries.push({ kind, endsAtMs: nowMs + Math.max(0, durationMs), peakGain });
    return true;
  }

  clear(): void {
    this.entries = [];
  }
}
