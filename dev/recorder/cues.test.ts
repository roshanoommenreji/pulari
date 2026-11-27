import { describe, expect, it } from 'vitest';
import {
  countdownBeepSeconds,
  createCues,
  type AudioContextLike,
} from './cues';

interface Beep {
  hz: number;
  start: number;
  stop: number;
  connectedToDestination: boolean;
}

function fakeContext(now = 10) {
  const beeps: Beep[] = [];
  const destination = { id: 'dest' };
  const ctx: AudioContextLike = {
    currentTime: now,
    destination,
    createOscillator() {
      const beep: Beep = { hz: 0, start: -1, stop: -1, connectedToDestination: false };
      beeps.push(beep);
      return {
        frequency: {
          set value(v: number) {
            beep.hz = v;
          },
          get value() {
            return beep.hz;
          },
        },
        connect() {},
        start: (t = 0) => {
          beep.start = t;
        },
        stop: (t = 0) => {
          beep.stop = t;
        },
      };
    },
    createGain() {
      return {
        gain: { value: 1 },
        connect(node: unknown) {
          if (node === destination && beeps.length > 0) {
            beeps[beeps.length - 1]!.connectedToDestination = true;
          }
        },
      };
    },
  };
  return { ctx, beeps };
}

describe('countdownBeepSeconds', () => {
  it('returns the last 3 whole seconds', () => {
    expect(countdownBeepSeconds(10)).toEqual([3, 2, 1]);
    expect(countdownBeepSeconds(3)).toEqual([3, 2, 1]);
  });

  it('clamps for short countdowns', () => {
    expect(countdownBeepSeconds(2)).toEqual([2, 1]);
    expect(countdownBeepSeconds(1.5)).toEqual([1]);
    expect(countdownBeepSeconds(0)).toEqual([]);
    expect(countdownBeepSeconds(-4)).toEqual([]);
    expect(countdownBeepSeconds(Number.NaN)).toEqual([]);
  });
});

describe('createCues', () => {
  it('plays one tick beep', () => {
    const { ctx, beeps } = fakeContext();
    createCues(ctx).countdownTick();
    expect(beeps).toHaveLength(1);
    expect(beeps[0]!.hz).toBe(660);
    expect(beeps[0]!.start).toBe(10);
    expect(beeps[0]!.stop).toBeGreaterThan(10);
  });

  it('plays a higher beep when the move starts', () => {
    const { ctx, beeps } = fakeContext();
    const cues = createCues(ctx);
    cues.countdownTick();
    cues.moveStart();
    expect(beeps).toHaveLength(2);
    expect(beeps[1]!.hz).toBe(1320);
    expect(beeps[1]!.hz).toBeGreaterThan(beeps[0]!.hz);
  });

  it('plays two beeps 150 ms apart when stopped', () => {
    const { ctx, beeps } = fakeContext();
    createCues(ctx).stopped();
    expect(beeps).toHaveLength(2);
    expect(beeps.map((b) => b.hz)).toEqual([880, 880]);
    expect(beeps[1]!.start - beeps[0]!.start).toBeCloseTo(0.15, 6);
    expect(beeps.every((b) => b.connectedToDestination)).toBe(true);
  });
});
