import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { HoldTracker } from '../../src/detector/holdTracker';
import { emptyMeasurements } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';

const CONFIG = DEFAULT_THRESHOLDS;
const FRAME_MS = 100;
const TARGET_MS = 1000;
const GOOD: Measurements = {
  ...emptyMeasurements(),
  elbowLeft: 70,
  elbowRight: 70,
  shoulderWidth: 0.2,
  positionsAvailable: true,
  wristDistance: 0.1,
  chestBand: { left: 0.3, right: 0.3 },
};
const BAD: Measurements = { ...GOOD, wristDistance: 2 };

function run(tracker: HoldTracker, frames: readonly Measurements[], startMs = 0) {
  return frames.flatMap((m, i) => tracker.update(m, startMs + i * FRAME_MS));
}

function started(opts: { supportAid?: boolean } = {}): HoldTracker {
  const tracker = new HoldTracker(CONFIG);
  tracker.start({ moveId: 'pranamasana', targetMs: TARGET_MS, ...opts });
  return tracker;
}

describe('HoldTracker with pranamasana', () => {
  it('completes once after the target, with no events afterwards', () => {
    const tracker = started();
    const events = run(tracker, Array.from({ length: 15 }, () => GOOD));
    expect(events.filter((e) => e.type === 'hold-complete')).toHaveLength(1);
    expect(events.at(-1)?.type).toBe('hold-complete');
    expect(events.filter((e) => e.type === 'hold-progress')).toHaveLength(10);
  });

  it('keeps the timer through an invalid stretch within the grace', () => {
    const tracker = started();
    const events = run(tracker, [GOOD, GOOD, GOOD, BAD, BAD, GOOD, GOOD]);
    expect(events.some((e) => e.type === 'hold-broken')).toBe(false);
    // Two credits before the gap, none for the gap interval, one after.
    expect(tracker.currentHoldMs).toBe(3 * FRAME_MS);
  });

  it('emits one hold-broken after the grace, then restarts from 0 without a new start', () => {
    const tracker = started();
    const bad = Array.from({ length: 10 }, () => BAD);
    const events = run(tracker, [GOOD, GOOD, ...bad, GOOD, GOOD]);
    expect(events.filter((e) => e.type === 'hold-broken')).toHaveLength(1);
    expect(tracker.currentState).toBe('holding');
    expect(tracker.currentHoldMs).toBe(FRAME_MS);
  });

  it('credits at most maxFrameGapMs across a long gap between valid frames', () => {
    const tracker = started();
    tracker.update(GOOD, 0);
    tracker.update(GOOD, CONFIG.hold.graceMs);
    expect(tracker.currentHoldMs).toBe(CONFIG.hold.maxFrameGapMs);
  });

  it('breaks on tick when no frames arrive past the grace', () => {
    const tracker = started();
    run(tracker, [GOOD, GOOD]);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.graceMs)).toEqual([]);
    const events = tracker.tick(FRAME_MS + CONFIG.hold.graceMs + 1);
    expect(events.map((e) => e.type)).toEqual(['hold-broken']);
  });

  it('uses the longer grace when a support aid is declared', () => {
    const tracker = started({ supportAid: true });
    tracker.update(GOOD, 0);
    tracker.update(BAD, FRAME_MS);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.graceMs + 1)).toEqual([]);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.supportedGraceMs + 1)).toHaveLength(1);
  });

  it('enters with the narrower tolerance and keeps with the wider one', () => {
    const between = { ...GOOD, wristDistance: 0.7 };
    const seeking = started();
    run(seeking, [between, between]);
    expect(seeking.currentState).toBe('seeking');

    const holding = started();
    run(holding, [GOOD, between, between]);
    expect(holding.currentHoldMs).toBe(2 * FRAME_MS);
  });

  it('uses the configured default target when the game supplies none', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'pranamasana' });
    const events = [GOOD, GOOD].flatMap((m, i) => tracker.update(m, i * FRAME_MS));
    expect(events[0]).toMatchObject({ targetMs: CONFIG.hold.targetMs.pranamasana });
  });

  it('rejects a hold move without an evaluator', () => {
    expect(() => new HoldTracker(CONFIG, {}).start({ moveId: 'vrikshasana' })).toThrow(TypeError);
  });
});

describe('HoldTracker side locking', () => {
  const WARRIOR_BASE: Measurements = {
    ...emptyMeasurements(),
    shoulderLeft: 90,
    shoulderRight: 90,
    wristHeight: { left: 0, right: 0 },
  };
  const LEFT_FRONT: Measurements = { ...WARRIOR_BASE, kneeLeft: 120, kneeRight: 175 };
  const RIGHT_FRONT: Measurements = { ...WARRIOR_BASE, kneeLeft: 175, kneeRight: 120 };

  function startedWarrior(side?: 'left' | 'right'): HoldTracker {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'virabhadrasana-ii', targetMs: TARGET_MS, ...(side === undefined ? {} : { side }) });
    return tracker;
  }

  it('locks the side of the first valid frame and reports it', () => {
    const tracker = startedWarrior();
    const events = run(tracker, [RIGHT_FRONT, RIGHT_FRONT, RIGHT_FRONT]);
    expect(events.filter((e) => e.type === 'hold-progress')).toHaveLength(2);
    expect(events.every((e) => !('side' in e) || e.side === 'right')).toBe(true);
    expect(events.find((e) => e.type === 'hold-progress')).toMatchObject({ side: 'right' });
  });

  it('ignores frames of the other side once locked', () => {
    const tracker = startedWarrior();
    run(tracker, [LEFT_FRONT, LEFT_FRONT]);
    const before = tracker.currentHoldMs;
    run(tracker, [RIGHT_FRONT, RIGHT_FRONT], 2 * FRAME_MS);
    expect(tracker.currentHoldMs).toBe(before);
  });

  it('uses the side from the start options and never enters on the other side', () => {
    const tracker = startedWarrior('left');
    run(tracker, [RIGHT_FRONT, RIGHT_FRONT]);
    expect(tracker.currentState).toBe('seeking');
    const events = run(tracker, Array.from({ length: 15 }, () => LEFT_FRONT), 2 * FRAME_MS);
    expect(events.at(-1)).toMatchObject({ type: 'hold-complete', moveId: 'virabhadrasana-ii', side: 'left' });
  });

  it('leaves events of a pose without a side free of a side field', () => {
    const events = run(started(), [GOOD, GOOD]);
    expect(events[0]).not.toHaveProperty('side');
  });
});
