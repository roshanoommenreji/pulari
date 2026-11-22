import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import type { Measurements } from '../../src/detector/measure';
import { getRepMove } from '../../src/detector/moves/repMoves';
import { RepCounter } from '../../src/detector/repCounter';

const STEP_MS = 100;

function frame(knee: number, hipRise = 0): Measurements {
  return {
    kneeLeft: knee,
    kneeRight: knee,
    elbowLeft: undefined,
    elbowRight: undefined,
    shoulderWidth: 0.2,
    positionsAvailable: true,
    hipRise,
    wristDistance: undefined,
    chestBand: { left: undefined, right: undefined },
  };
}

function makeCounter(): RepCounter {
  const def = getRepMove('gaja-vadivu', 'standing');
  if (def === undefined) throw new Error('gaja-vadivu is not registered');
  return new RepCounter(def, DEFAULT_THRESHOLDS);
}

/** Feeds knee angles at 100 ms steps and returns the completed rep count. */
function run(counter: RepCounter, knees: number[], start = 0): number {
  knees.forEach((k, i) => counter.processFrame(frame(k), start + i * STEP_MS, false));
  return counter.count;
}

const STRAIGHT = 175;
const BENT = 100;
const MID = 148;

describe('RepCounter gaja-vadivu (standing)', () => {
  it('counts one rep per bend then straighten cycle', () => {
    const c = makeCounter();
    const cycle = [STRAIGHT, STRAIGHT, BENT, BENT, BENT, BENT, STRAIGHT];
    expect(run(c, [...cycle, ...cycle.slice(1)])).toBe(2);
  });

  it('emits rep-completed with a running count and no side', () => {
    const c = makeCounter();
    const events = [STRAIGHT, BENT, BENT, BENT, BENT, STRAIGHT].flatMap((k, i) =>
      c.processFrame(frame(k), i * STEP_MS, false),
    );
    expect(events).toEqual([
      { type: 'rep-completed', moveId: 'gaja-vadivu', count: 1, timestampMs: 5 * STEP_MS },
    ]);
  });

  it('does not count a partial cycle when starting already bent', () => {
    const c = makeCounter();
    expect(run(c, [BENT, BENT, BENT, STRAIGHT])).toBe(0);
  });

  it('does not count a bend that stays between the thresholds', () => {
    const c = makeCounter();
    expect(run(c, [STRAIGHT, MID, MID, STRAIGHT])).toBe(0);
  });

  it('does not count a cycle shorter than the minimum duration', () => {
    const c = makeCounter();
    expect(run(c, [STRAIGHT, BENT, STRAIGHT])).toBe(0);
  });

  it('does not count when a jump happens during the cycle', () => {
    const c = makeCounter();
    const jump = DEFAULT_THRESHOLDS.safety.noJumpTolerance + 1;
    [STRAIGHT, BENT, BENT].forEach((k, i) => c.processFrame(frame(k), i * STEP_MS, false));
    c.processFrame(frame(BENT, jump), 3 * STEP_MS, false);
    [BENT, BENT, STRAIGHT].forEach((k, i) => c.processFrame(frame(k), (4 + i) * STEP_MS, false));
    expect(c.count).toBe(0);
  });

  it('pauses while gated and does not count', () => {
    const c = makeCounter();
    [STRAIGHT, BENT, BENT, BENT, BENT].forEach((k, i) => c.processFrame(frame(k), i * STEP_MS, false));
    c.processFrame(frame(STRAIGHT), 5 * STEP_MS, true);
    expect(c.count).toBe(0);
  });

  it('disarms after the grace period without frames', () => {
    const c = makeCounter();
    [STRAIGHT, BENT, BENT, BENT, BENT].forEach((k, i) => c.processFrame(frame(k), i * STEP_MS, false));
    c.tick(4 * STEP_MS + DEFAULT_THRESHOLDS.rep.graceMs + 1);
    const later = 10000;
    c.processFrame(frame(STRAIGHT), later, false);
    expect(c.count).toBe(0);
  });

  it('resets the count', () => {
    const c = makeCounter();
    run(c, [STRAIGHT, BENT, BENT, BENT, BENT, STRAIGHT]);
    expect(c.count).toBe(1);
    c.reset();
    expect(c.count).toBe(0);
  });

  it('treats a missing hip rise as unavailable', () => {
    const c = makeCounter();
    const noHip = { ...frame(STRAIGHT), hipRise: undefined };
    c.processFrame(noHip, 0, false);
    expect(c.count).toBe(0);
  });
});
