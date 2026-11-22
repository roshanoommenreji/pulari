// Feature: move-detector, Property 18: Hold timer accounting
// **Validates: Requirements 9.1, 9.2, 9.4, 9.11**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { HoldTracker } from '../../src/detector/holdTracker';
import { measureFrame } from '../../src/detector/measure';
import type { DetectorEvent } from '../../src/detector/types';
import { holdSequence } from '../generators/holdSequence';
import type { HoldSequence } from '../generators/holdSequence';

const D = DEFAULT_THRESHOLDS;

interface Replay {
  events: DetectorEvent[];
  /** Hold timer after each frame. */
  holdAfter: number[];
}

function replay(seq: HoldSequence): Replay {
  const tracker = new HoldTracker(D);
  tracker.start({ moveId: seq.moveId, targetMs: seq.targetMs, supportAid: seq.supportAid });
  const events: DetectorEvent[] = [];
  const holdAfter: number[] = [];
  for (const frame of seq.frames) {
    events.push(...tracker.update(measureFrame(frame, D), frame.timestampMs));
    holdAfter.push(tracker.currentHoldMs);
  }
  return { events, holdAfter };
}

const anySequence = fc
  .record({ supportAid: fc.boolean(), requireBreak: fc.boolean() })
  .chain((o) => holdSequence(o));

describe('Property 18: Hold timer accounting', () => {
  it('emits one hold-progress per credited frame, with the summed holdMs and the targetMs', () => {
    fc.assert(
      fc.property(anySequence, (seq) => {
        const { events } = replay(seq);
        const progress = events.filter((e) => e.type === 'hold-progress');
        expect(progress.map((e) => ({ timestampMs: e.timestampMs, holdMs: e.holdMs }))).toEqual(
          seq.expected.progress.map((p) => ({ timestampMs: p.timestampMs, holdMs: p.holdMs })),
        );
        for (const e of progress) expect(e.targetMs).toBe(seq.targetMs);
        // Within a run each credit is min(dt, maxFrameGapMs), and a break restarts at one credit.
        const credit = Math.min(seq.dtMs, seq.maxFrameGapMs);
        let previous = 0;
        for (const e of progress) {
          expect([credit, previous + credit]).toContain(e.holdMs);
          previous = e.holdMs;
        }
      }),
    );
  });

  it('ends with the expected timer and completion state', () => {
    fc.assert(
      fc.property(anySequence, (seq) => {
        const { events, holdAfter } = replay(seq);
        expect(events.some((e) => e.type === 'hold-complete')).toBe(seq.expected.completes);
        expect(holdAfter[holdAfter.length - 1]).toBe(seq.expected.finalHoldMs);
      }),
    );
  });

  it('leaves the timer unchanged across invalid spans no longer than the grace', () => {
    fc.assert(
      fc.property(holdSequence({ outcome: 'incomplete' }), (seq) => {
        const { holdAfter } = replay(seq);
        let index = 0;
        for (const span of seq.spans) {
          const before = index === 0 ? 0 : holdAfter[index - 1]!;
          const survives = span.kind === 'invalid' && span.durationMs <= seq.graceMs;
          for (let j = 0; j < span.frames; j++, index++) {
            if (survives) expect(holdAfter[index]).toBe(before);
          }
        }
      }),
    );
  });
});
