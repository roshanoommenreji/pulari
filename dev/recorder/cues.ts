// Audio cues for the fixture recorder (Requirement 20.23). Oscillators only:
// no audio files and no network.

export interface OscillatorLike {
  frequency: { value: number };
  connect(node: unknown): unknown;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainLike {
  gain: { value: number };
  connect(node: unknown): unknown;
}

/** The small part of AudioContext the cues use, so tests can pass a fake. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
}

export interface Cues {
  countdownTick(): void;
  moveStart(): void;
  stopped(): void;
}

export const COUNTDOWN_TICK_HZ = 660;
export const MOVE_START_HZ = 1320;
export const STOP_HZ = 880;
export const BEEP_DURATION_S = 0.12;
export const STOP_GAP_S = 0.15;
const VOLUME = 0.2;

/**
 * Whole-second marks (seconds remaining) at which a countdown beep plays:
 * the last three seconds, e.g. [3, 2, 1]. Clamped for countdowns shorter than
 * 3 s, so a 2 s countdown gives [2, 1] and 0 gives [].
 */
export function countdownBeepSeconds(total: number): number[] {
  if (!Number.isFinite(total)) return [];
  const start = Math.min(3, Math.floor(total));
  const marks: number[] = [];
  for (let s = start; s >= 1; s--) marks.push(s);
  return marks;
}

export function createCues(ctx: AudioContextLike): Cues {
  const beep = (hz: number, offsetS = 0): void => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.value = VOLUME;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const at = ctx.currentTime + offsetS;
    osc.start(at);
    osc.stop(at + BEEP_DURATION_S);
  };

  return {
    countdownTick: () => beep(COUNTDOWN_TICK_HZ),
    moveStart: () => beep(MOVE_START_HZ),
    stopped: () => {
      beep(STOP_HZ);
      beep(STOP_HZ, STOP_GAP_S);
    },
  };
}
