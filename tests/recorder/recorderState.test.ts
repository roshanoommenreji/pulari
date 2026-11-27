import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_FAILED_MESSAGE,
  RecorderState,
  STOPPED_EARLY_MESSAGE,
  type RecorderLabels,
} from '../../dev/recorder/recorderState';
import type { PoseFrame } from '../../src/detector';
import { buildBodyPose } from '../generators/bodyPose';

const FRAME_STEP_MS = 33;
const COUNTDOWN_S = 2;
const MOVE_DURATION_MS = 1000;
const START_MS = 1000;
const COUNTDOWN_END_MS = START_MS + COUNTDOWN_S * 1000;
const FAIL_MESSAGE = 'Stand still with your whole body in view, then try again.';

const LABELS: RecorderLabels = { moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 3 };

/** Still, fully visible standing pose: both knees straight. */
function still(timestampMs: number): PoseFrame {
  return buildBodyPose({ kneeLeftDeg: 178, kneeRightDeg: 178, timestampMs });
}

/** All landmarks invisible: never usable for calibration. */
function invisible(timestampMs: number): PoseFrame {
  return buildBodyPose({ visibility: 0, timestampMs });
}

function newState(): RecorderState {
  return new RecorderState({ countdownSeconds: COUNTDOWN_S, moveDurationMs: MOVE_DURATION_MS });
}

/** Starts and feeds still frames from the countdown end until calibration completes. */
function calibrate(state: RecorderState): { lastNeutralMs: number; neutralCount: number } {
  expect(state.start(LABELS, START_MS).ok).toBe(true);
  let t = COUNTDOWN_END_MS;
  let count = 0;
  while (state.phase !== 'move') {
    state.onFrame(still(t));
    count += 1;
    if (String(state.phase) !== 'move') t += FRAME_STEP_MS;
    expect(count).toBeLessThan(500);
  }
  return { lastNeutralMs: t, neutralCount: count };
}

describe('RecorderState', () => {
  it('goes countdown, neutral, move, stopped and records no countdown frames', () => {
    const state = newState();
    expect(state.phase).toBe('idle');
    expect(state.start(LABELS, START_MS).ok).toBe(true);
    expect(state.phase).toBe('countdown');
    expect(state.countdownRemainingSeconds).toBe(COUNTDOWN_S);

    for (let t = START_MS; t < COUNTDOWN_END_MS; t += FRAME_STEP_MS) state.onFrame(still(t));
    expect(state.phase).toBe('countdown');
    expect(state.frameCount).toBe(0);
    expect(state.neutralFrameCount).toBe(0);
    expect(state.countdownRemainingSeconds).toBeGreaterThanOrEqual(1);

    state.tick(START_MS + 1500);
    expect(state.countdownRemainingSeconds).toBe(1);

    let t = COUNTDOWN_END_MS;
    state.onFrame(still(t));
    expect(state.phase).toBe('neutral');
    expect(state.countdownRemainingSeconds).toBe(0);
    expect(state.neutralFrameCount).toBe(1);

    while (state.phase === 'neutral') {
      t += FRAME_STEP_MS;
      state.onFrame(still(t));
    }
    expect(state.phase).toBe('move');
    const neutralCount = state.neutralFrameCount;
    expect(neutralCount).toBeGreaterThanOrEqual(30);

    state.onFrame(still(t + FRAME_STEP_MS));
    expect(state.phase).toBe('move');
    expect(state.frameCount).toBe(neutralCount + 1);

    const result = state.stop(t + 2 * FRAME_STEP_MS);
    expect(result.ok).toBe(true);
    expect(state.phase).toBe('stopped');
    expect(state.outcome).toBe('stopped');
  });

  it('ends the neutral segment on the calibration-complete frame', () => {
    const state = newState();
    const { lastNeutralMs, neutralCount } = calibrate(state);
    expect(state.neutralFrameCount).toBe(neutralCount);
    expect(neutralCount).toBeGreaterThanOrEqual(30);

    state.onFrame(still(lastNeutralMs + FRAME_STEP_MS));
    state.onFrame(still(lastNeutralMs + 2 * FRAME_STEP_MS));
    const result = state.stop(lastNeutralMs + 3 * FRAME_STEP_MS);
    if (!result.ok) throw new Error('expected a saved fixture');

    const { fixture } = result;
    expect(fixture.neutralSegmentEnd).toBe(neutralCount);
    expect(fixture.frames).toHaveLength(neutralCount + 2);
    // The first move frame is the one right after the calibration-complete frame.
    expect(fixture.frames[neutralCount - 1]?.t).toBe(lastNeutralMs);
    expect(fixture.frames[neutralCount]?.t).toBe(lastNeutralMs + FRAME_STEP_MS);
    expect(fixture.moveId).toBe('gaja-vadivu');
    expect(fixture.expected).toEqual({ kind: 'reps', count: 3 });
  });

  it('has no name field and stores only numbers for each frame', () => {
    const state = newState();
    const { lastNeutralMs } = calibrate(state);
    state.onFrame(still(lastNeutralMs + FRAME_STEP_MS));
    const result = state.stop(lastNeutralMs + 2 * FRAME_STEP_MS);
    if (!result.ok) throw new Error('expected a saved fixture');
    expect(Object.keys(result.fixture).sort()).toEqual(
      ['expected', 'formatVersion', 'frames', 'moveId', 'neutralSegmentEnd', 'playMode'].sort(),
    );
    const frame = result.fixture.frames[0];
    expect(frame && Object.keys(frame).sort()).toEqual(['h', 'image', 't', 'w']);
    for (const landmark of frame?.image ?? []) {
      expect(landmark.every((v) => typeof v === 'number')).toBe(true);
    }
  });

  it('fails calibration through frames when the timeout elapses and saves nothing', () => {
    const state = newState();
    expect(state.start(LABELS, START_MS).ok).toBe(true);
    let t = COUNTDOWN_END_MS;
    while (state.phase !== 'stopped') {
      state.onFrame(invisible(t));
      t += FRAME_STEP_MS;
      expect(t).toBeLessThan(COUNTDOWN_END_MS + 20000);
    }
    expect(state.outcome).toBe('failed');
    expect(state.message).toBe(FAIL_MESSAGE);
    expect(CALIBRATION_FAILED_MESSAGE).toBe(FAIL_MESSAGE);
    expect(state.frameCount).toBe(0);
    const result = state.stop(t);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('calibration-failed');
    expect(() => state.toFixture()).toThrow();
  });

  it('fails calibration through tick when no frames arrive', () => {
    const state = newState();
    expect(state.start(LABELS, START_MS).ok).toBe(true);
    state.tick(COUNTDOWN_END_MS);
    expect(state.phase).toBe('neutral');
    state.tick(COUNTDOWN_END_MS + 7000);
    expect(state.phase).toBe('neutral');
    state.tick(COUNTDOWN_END_MS + 9000);
    expect(state.phase).toBe('stopped');
    expect(state.outcome).toBe('failed');
    expect(state.message).toBe(FAIL_MESSAGE);
    expect(state.frameCount).toBe(0);
  });

  it('auto-stops from a frame once the move period reaches moveDurationMs', () => {
    const state = newState();
    const { lastNeutralMs } = calibrate(state);
    const firstMove = lastNeutralMs + FRAME_STEP_MS;
    state.onFrame(still(firstMove));
    state.onFrame(still(firstMove + MOVE_DURATION_MS - 1));
    expect(state.phase).toBe('move');
    state.onFrame(still(firstMove + MOVE_DURATION_MS));
    expect(state.phase).toBe('stopped');
    expect(state.outcome).toBe('stopped');
    const result = state.stop(firstMove + MOVE_DURATION_MS + 1);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.fixture.frames).toHaveLength(state.frameCount);
  });

  it('auto-stops from tick measured from the first move frame', () => {
    const state = newState();
    const { lastNeutralMs } = calibrate(state);
    // Time passing before any move frame does not start the move period.
    state.tick(lastNeutralMs + MOVE_DURATION_MS * 5);
    expect(state.phase).toBe('move');
    const firstMove = lastNeutralMs + MOVE_DURATION_MS * 5 + FRAME_STEP_MS;
    state.onFrame(still(firstMove));
    state.tick(firstMove + MOVE_DURATION_MS - 1);
    expect(state.phase).toBe('move');
    state.tick(firstMove + MOVE_DURATION_MS);
    expect(state.phase).toBe('stopped');
    expect(state.outcome).toBe('stopped');
  });

  it('refuses to save when stopped before any move frame', () => {
    const state = newState();
    const { lastNeutralMs } = calibrate(state);
    const result = state.stop(lastNeutralMs + 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('stopped-early');
    expect(state.outcome).toBe('stopped-early');
    expect(state.message).toBe(STOPPED_EARLY_MESSAGE);
    expect(state.frameCount).toBe(0);
    expect(() => state.toFixture()).toThrow();
  });

  it('refuses to save when stopped during the neutral period', () => {
    const state = newState();
    expect(state.start(LABELS, START_MS).ok).toBe(true);
    state.onFrame(still(COUNTDOWN_END_MS));
    expect(state.phase).toBe('neutral');
    const result = state.stop(COUNTDOWN_END_MS + FRAME_STEP_MS);
    expect(result.ok).toBe(false);
    expect(state.outcome).toBe('stopped-early');
  });

  it('refuses to start without a Move_Id', () => {
    for (const moveId of [undefined, ''] as const) {
      const state = newState();
      const result = state.start({ moveId, playMode: 'standing', expectedReps: 1 }, START_MS);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe('missing-move-id');
      expect(state.phase).toBe('idle');
    }
  });
});
