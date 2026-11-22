// Feature: move-detector, Property 20: Hold break and restart
// **Validates: Requirements 9.5, 9.6, 9.7, 19.5, 23.6**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { HoldTracker } from '../../src/detector/holdTracker';
import { measureFrame } from '../../src/detector/measure';
import type { DetectorEvent } from '../../src/detector/types';
import { holdSequence } from '../generators/holdSequence';
import type { HoldSequence } from '../generators/holdSequence';

const CONFIG = DEFAULT_THRESHOLDS;

interface Replay {
  tracker: HoldTracker;
  events: DetectorEvent[];
  /** Hold timer and state read right after each hold-broken event. */
  afterBreak: Array<{ holdMs: number; state: string; timestampMs: number }>;
  lastTs: number;
}

function replay(seq: HoldSequence): Replay {
  const tracker = new HoldTracker(CONFIG);
  tracker.start({ moveId: seq.moveId, targetMs: seq.targetMs, supportAid: seq.supportAid });
  const events: DetectorEvent[] = [];
  const afterBreak: Replay['afterBreak'] = [];
  for (const frame of seq.frames) {
    const out = tracker.update(measureFrame(frame, CONFIG), frame.timestampMs);
    for (const e of out) {
      events.push(e);
      if (e.type === 'hold-broken') {
        afterBreak.push({
          holdMs: tracker.currentHoldMs,
          state: tracker.currentState,
          timestampMs: e.timestampMs,
        });
      }
    }
  }
  return { tracker, events, afterBreak, lastTs: seq.frames[seq.frames.length - 1]!.timestampMs };
}

describe('Property 20: Hold break and restart', () => {
  it('emits one hold-broken per break, resets the timer, and carries no severity or failure field', () => {
    let brokenSeen = 0;
    fc.assert(
      fc.property(
        holdSequence({ requireBreak: true, outcome: 'incomplete', supportAid: false }),
        (seq) => {
          const { events, afterBreak } = replay(seq);
          const broken = events.filter((e) => e.type === 'hold-broken');
          brokenSeen += broken.length;

          expect(broken.map((e) => e.timestampMs)).toEqual(seq.expected.brokenAtMs);
          expect(broken.length).toBeGreaterThanOrEqual(1);
          for (const e of broken) {
            expect(Object.keys(e).sort()).toEqual(['moveId', 'timestampMs', 'type']);
            expect(e).not.toHaveProperty('severity');
            expect(e).not.toHaveProperty('failure');
          }
          // Timer is 0 afterwards and the tracker is tracking again, with no game call.
          expect(afterBreak).toHaveLength(broken.length);
          for (const a of afterBreak) {
            expect(a.holdMs).toBe(0);
            // A break reported on a valid frame re-enters Holding in the same update.
            expect(['seeking', 'holding']).toContain(a.state);
          }
        },
      ),
    );
    // Non-vacuous (23.6): breaks really happened.
    expect(brokenSeen).toBeGreaterThan(0);
  });

  it('a later valid run restarts from 0 and completes without a game call', () => {
    fc.assert(
      fc.property(holdSequence({ requireBreak: true, outcome: 'incomplete' }), (seq) => {
        const { tracker, events, lastTs } = replay(seq);
        expect(events.filter((e) => e.type === 'hold-broken').length).toBeGreaterThanOrEqual(1);
        expect(events.some((e) => e.type === 'hold-complete')).toBe(false);

        // The sequence ends with a valid run after the last break. Keep feeding valid frames.
        expect(seq.frameValid[seq.frameValid.length - 1]).toBe(true);
        const validFrame = seq.frames[seq.frames.length - 1]!;
        const credit = Math.min(seq.dtMs, seq.maxFrameGapMs);
        const needed = Math.ceil(seq.targetMs / credit) + 2;
        const more: DetectorEvent[] = [];
        for (let i = 1; i <= needed; i++) {
          const ts = lastTs + i * seq.dtMs;
          const frame = { ...validFrame, timestampMs: ts };
          more.push(...tracker.update(measureFrame(frame, CONFIG), ts));
        }
        expect(more.filter((e) => e.type === 'hold-broken')).toHaveLength(0);
        expect(more.filter((e) => e.type === 'hold-complete')).toHaveLength(1);
        expect(tracker.currentState).toBe('complete');
      }),
    );
  });

  it('a long invalid stretch ends with exactly one hold-broken, even with supportAid grace', () => {
    fc.assert(
      fc.property(holdSequence({ requireBreak: true, outcome: 'incomplete', supportAid: true }), (seq) => {
        const { events } = replay(seq);
        expect(events.filter((e) => e.type === 'hold-broken').map((e) => e.timestampMs)).toEqual(
          seq.expected.brokenAtMs,
        );
      }),
    );
  });
});
