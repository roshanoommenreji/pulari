// Regression: a fixture built by the Fixture_Recorder must replay through the
// Fixture_Replayer. The old recorder used a fixed-length neutral period, so the
// Neutral_Segment could be shorter than the calibration window and replay failed
// with "no calibration profile".
// **Validates: Requirements 20.13, 20.14, 20.15, 21.6, 22.1, 22.12**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RecorderState } from '../../dev/recorder/recorderState';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { parseFixture, serializeFixture } from '../../src/detector/fixture';
import type { Fixture } from '../../src/detector/fixture';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { replayFixture } from '../helpers/replayer';

const CALIBRATION = DEFAULT_THRESHOLDS.calibration;
const MOVE_DURATION_MS = 3000;
const SQUAT_CYCLE_MS = 1500;
const BENT_KNEE_DEG = 90;
const STRAIGHT_DEG = 180;

interface Scenario {
  countdownSeconds: number;
  /** Time between frames, in whole milliseconds. */
  frameMs: number;
  /** Delay from the end of the countdown to the first still frame. 0 is the realistic case. */
  stillStartDelayMs: number;
}

/** Knee angle for a squat cycle: straight, down to bent, back up. */
function squatKnee(elapsedMs: number): number {
  const phase = (elapsedMs % SQUAT_CYCLE_MS) / SQUAT_CYCLE_MS;
  const depth = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
  return STRAIGHT_DEG - depth * (STRAIGHT_DEG - BENT_KNEE_DEG);
}

function squatFrame(timestampMs: number, elapsedMs: number): PoseFrame {
  const knee = squatKnee(elapsedMs);
  return buildBodyPose({ kneeLeftDeg: knee, kneeRightDeg: knee, timestampMs });
}

function stillFrame(timestampMs: number): PoseFrame {
  return buildBodyPose({ timestampMs });
}

interface Recorded {
  fixture: Fixture;
  text: string;
  countdownFrames: number;
}

/** Feeds countdown (moving), still and move frames through a RecorderState, as the page would. */
function record(s: Scenario): Recorded {
  const recorder = new RecorderState({ countdownSeconds: s.countdownSeconds, moveDurationMs: MOVE_DURATION_MS });
  const started = recorder.start({ moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 2 }, 0);
  expect(started.ok).toBe(true);
  const countdownEndMs = s.countdownSeconds * 1000;

  let countdownFrames = 0;
  let t = 0;
  for (; t < countdownEndMs; t += s.frameMs) {
    recorder.onFrame(squatFrame(t, t));
    countdownFrames++;
  }
  // The first still frame lands right when the countdown ends (plus an optional delay).
  t = countdownEndMs + s.stillStartDelayMs;
  const guard = 100000;
  for (let i = 0; i < guard && (recorder.phase === 'neutral' || recorder.phase === 'countdown'); i++, t += s.frameMs) {
    recorder.onFrame(stillFrame(t));
  }
  expect(recorder.phase).toBe('move');
  expect(recorder.outcome).toBeUndefined();

  const moveStart = t;
  for (let i = 0; i < guard && recorder.phase === 'move'; i++, t += s.frameMs) {
    recorder.onFrame(squatFrame(t, t - moveStart));
  }
  const result = recorder.stop(t);
  if (!result.ok) throw new Error(`recorder did not produce a fixture: ${result.error.message}`);
  return { fixture: result.fixture, text: result.text, countdownFrames };
}

function parseOk(text: string): Fixture {
  const parsed = parseFixture(text);
  if (!parsed.ok) throw new Error(`parseFixture failed at ${parsed.error.field}: ${parsed.error.message}`);
  return parsed.fixture;
}

/** Records, then checks every property of the recorder-to-replayer round trip. */
function checkRoundTrip(s: Scenario): void {
  const { fixture, text, countdownFrames } = record(s);
  const parsed = parseOk(text);
  expect(serializeFixture(parsed)).toBe(text);

  // Countdown frames are not recorded.
  const first = parsed.frames[0];
  expect(first).toBeDefined();
  expect(first!.t).toBe(s.countdownSeconds * 1000 + s.stillStartDelayMs);
  expect(countdownFrames).toBeGreaterThan(0);

  // The Neutral_Segment is as long as the detector needed, not a fixed length.
  const end = parsed.neutralSegmentEnd;
  expect(end).toBe(fixture.neutralSegmentEnd);
  expect(end).toBeGreaterThanOrEqual(CALIBRATION.minFrames);
  expect(end).toBeLessThan(parsed.frames.length);
  const lastNeutral = parsed.frames[end - 1]!;
  expect(lastNeutral.t - first!.t).toBeGreaterThanOrEqual(CALIBRATION.durationMs);

  // Replay finishes without ReplayError or calibration-failed, from the Neutral_Segment alone.
  const result = replayFixture(parsed, 'recorder-regression.json');
  expect(result.calibrationEvents.some((e) => e.type === 'calibration-failed')).toBe(false);
  const complete = result.calibrationEvents.filter((e) => e.type === 'calibration-complete');
  expect(complete).toHaveLength(1);
  // The completing event comes from the last neutral frame, so neutralSegmentEnd matches.
  expect(complete[0]!.timestampMs).toBe(lastNeutral.t);
  expect(result.moveEvents.some((e) => e.type === 'calibration-complete')).toBe(false);
}

describe('recorder to replayer regression', () => {
  it('replays a fixture whose still frames start right when the countdown ends', () => {
    const s: Scenario = { countdownSeconds: 3, frameMs: 33, stillStartDelayMs: 0 };
    const { fixture } = record(s);
    // Old bug: a neutral segment no longer than calibration.durationMs left no profile.
    const spanMs = fixture.frames[fixture.neutralSegmentEnd - 1]!.t - fixture.frames[0]!.t;
    expect(spanMs).toBeGreaterThan(CALIBRATION.durationMs);
    expect(fixture.neutralSegmentEnd).toBeGreaterThan(CALIBRATION.minFrames);
    checkRoundTrip(s);
  });

  it('needs at least minFrames and durationMs in the Neutral_Segment at a slow frame rate', () => {
    // 66 ms per frame: 30 frames span only 1914 ms, so the duration is the binding limit.
    checkRoundTrip({ countdownSeconds: 1, frameMs: 66, stillStartDelayMs: 0 });
  });

  it('needs at least minFrames and durationMs in the Neutral_Segment at a fast frame rate', () => {
    // 20 ms per frame: 100 frames span 2000 ms, so the frame count is not binding.
    checkRoundTrip({ countdownSeconds: 1, frameMs: 20, stillStartDelayMs: 0 });
  });

  it('holds for any countdown length, frame interval and start delay (fast-check)', () => {
    fc.assert(
      fc.property(
        fc.record({
          countdownSeconds: fc.integer({ min: 1, max: 4 }),
          frameMs: fc.integer({ min: 20, max: 66 }),
          stillStartDelayMs: fc.integer({ min: 0, max: 300 }),
        }),
        checkRoundTrip,
      ),
      { numRuns: 100 },
    );
  }, 60000);
});
