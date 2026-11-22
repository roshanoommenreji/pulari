// Feature: move-detector, Property 19: Hold completion
// **Validates: Requirements 9.3, 9.8, 9.12, 9.15, 23.7**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { HoldTracker } from '../../src/detector/holdTracker';
import { measureFrame } from '../../src/detector/measure';
import type { DetectorEvent } from '../../src/detector/types';
import { holdSequence } from '../generators/holdSequence';
import type { HoldSequence } from '../generators/holdSequence';

const D = DEFAULT_THRESHOLDS;

/** Replays a sequence through a started tracker. Returns events per frame. */
function replay(tracker: HoldTracker, seq: HoldSequence): DetectorEvent[][] {
  return seq.frames.map((frame) => tracker.update(measureFrame(frame, D), frame.timestampMs));
}

function startedTracker(seq: HoldSequence, useTarget = true): HoldTracker {
  const tracker = new HoldTracker(D);
  tracker.start({
    moveId: seq.moveId,
    ...(useTarget ? { targetMs: seq.targetMs } : {}),
    supportAid: seq.supportAid,
  });
  return tracker;
}

function ofType(events: readonly DetectorEvent[], type: DetectorEvent['type']): DetectorEvent[] {
  return events.filter((e) => e.type === type);
}

/** Checks the invariants that hold for every sequence. */
function checkInvariants(seq: HoldSequence, perFrame: DetectorEvent[][]): void {
  const all = perFrame.flat();
  const completes = ofType(all, 'hold-complete');
  expect(completes.length).toBeLessThanOrEqual(1);
  expect(completes.length).toBe(seq.expected.completes ? 1 : 0);

  // No progress or broken event after the frame that completed the hold (9.8).
  const completeIndex = perFrame.findIndex((events) => events.some((e) => e.type === 'hold-complete'));
  if (completeIndex >= 0) {
    expect(perFrame.slice(completeIndex + 1).flat()).toEqual([]);
    const sameFrame = perFrame[completeIndex]!;
    expect(sameFrame.at(-1)?.type).toBe('hold-complete');
    expect(sameFrame.some((e) => e.type === 'hold-broken')).toBe(false);
  }
}

describe('Property 19: Hold completion', () => {
  it('complete sequences emit exactly one hold-complete at the expected frame, and it is produced (non-vacuous)', () => {
    let produced = 0;
    fc.assert(
      fc.property(holdSequence({ outcome: 'complete' }), (s) => {
        const perFrame = replay(startedTracker(s), s);
        const all = perFrame.flat();
        const completes = ofType(all, 'hold-complete');
        expect(s.expected.completes).toBe(true);
        expect(completes).toHaveLength(1);
        expect(completes[0]!.timestampMs).toBe(s.expected.completeAtMs);
        produced += completes.length;

        // The total first reaches the target on the completing frame, not earlier.
        const progress = ofType(all, 'hold-progress') as Extract<DetectorEvent, { type: 'hold-progress' }>[];
        expect(progress.at(-1)!.holdMs).toBeGreaterThanOrEqual(s.targetMs);
        for (const p of progress.slice(0, -1)) expect(p.holdMs).toBeLessThan(s.targetMs);
        expect(progress.map((p) => ({ timestampMs: p.timestampMs, holdMs: p.holdMs }))).toEqual(
          s.expected.progress,
        );
        checkInvariants(s, perFrame);
      }),
    );
    expect(produced).toBeGreaterThan(0);
  });

  it('complete sequences with a declared support aid still complete', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'complete', supportAid: true }), (seq) => {
        const perFrame = replay(startedTracker(seq), seq);
        expect(ofType(perFrame.flat(), 'hold-complete')).toHaveLength(1);
        checkInvariants(seq, perFrame);
      }),
    );
  });

  it('incomplete sequences never emit hold-complete', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'incomplete' }), (seq) => {
        const perFrame = replay(startedTracker(seq), seq);
        expect(ofType(perFrame.flat(), 'hold-complete')).toEqual([]);
        checkInvariants(seq, perFrame);
      }),
    );
  });

  it('any sequence: completion matches the expected result, at most once, with breaks in between', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'any', requireBreak: true }), (seq) => {
        const perFrame = replay(startedTracker(seq), seq);
        const all = perFrame.flat();
        checkInvariants(seq, perFrame);
        // A break resets the total, so progress never carries time across one.
        expect(ofType(all, 'hold-broken').map((e) => e.timestampMs)).toEqual(
          seq.expected.completes
            ? seq.expected.brokenAtMs.filter((t) => t < seq.expected.completeAtMs!)
            : seq.expected.brokenAtMs,
        );
      }),
    );
  });

  it('uses the game-supplied target, and the default target when none is given', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'any' }), (seq) => {
        const supplied = ofType(replay(startedTracker(seq), seq).flat(), 'hold-progress');
        for (const e of supplied) {
          expect((e as Extract<DetectorEvent, { type: 'hold-progress' }>).targetMs).toBe(seq.targetMs);
        }
        const dflt = ofType(replay(startedTracker(seq, false), seq).flat(), 'hold-progress');
        for (const e of dflt) {
          expect((e as Extract<DetectorEvent, { type: 'hold-progress' }>).targetMs).toBe(
            D.hold.targetMs[seq.moveId],
          );
        }
      }),
    );
  });

  it('after hold-complete, events resume only after the next startHold', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'complete' }), (seq) => {
        const tracker = startedTracker(seq);
        expect(ofType(replay(tracker, seq).flat(), 'hold-complete')).toHaveLength(1);
        expect(tracker.currentState).toBe('complete');
        expect(replay(tracker, seq).flat()).toEqual([]);

        tracker.start({ moveId: seq.moveId, targetMs: seq.targetMs, supportAid: seq.supportAid });
        expect(ofType(replay(tracker, seq).flat(), 'hold-complete')).toHaveLength(1);
      }),
    );
  });
});
