// RecorderState file mode (video file source): held frames, then clip frames, no countdown.
// **Validates: Requirements 20.34, 20.35, 20.37, 20.38, 20.39, 20.40, 20.41, 20.42**
import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_FAILED_MESSAGE,
  RecorderState,
  STOPPED_EARLY_MESSAGE,
} from '../../dev/recorder/recorderState';
import type { RecorderEvent, RecorderLabels } from '../../dev/recorder/recorderState';
import { heldPoseFrames, neutralMinHoldFrames, planVideoFrames } from '../../dev/recorder/videoSource';
import type { PlannedFrame } from '../../dev/recorder/videoSource';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { parseFixture, serializeFixture } from '../../src/detector/fixture';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { replayFixture } from '../helpers/replayer';

const FPS = 30;
const LABELS: RecorderLabels = { moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 2 };
const MIN_HOLD = neutralMinHoldFrames(DEFAULT_THRESHOLDS, FPS);
const SQUAT_CYCLE_MS = 1500;

function squatFrame(timestampMs: number, elapsedMs: number): PoseFrame {
  const phase = (elapsedMs % SQUAT_CYCLE_MS) / SQUAT_CYCLE_MS;
  const knee = 180 - (phase < 0.5 ? phase * 2 : (1 - phase) * 2) * 90;
  return buildBodyPose({ kneeLeftDeg: knee, kneeRightDeg: knee, timestampMs });
}

function plan(holdFrames: number, clipS: number, minHoldFrames = MIN_HOLD): PlannedFrame[] {
  const p = planVideoFrames({
    startS: 0,
    endS: clipS,
    durationS: clipS,
    fps: FPS,
    holdS: holdFrames / FPS,
    minHoldFrames,
  });
  if (!p.ok) throw new Error(p.error.message);
  return p.frames;
}

function heldCountOf(frames: readonly PlannedFrame[]): number {
  return frames.filter((f) => f.kind === 'held').length;
}

/** Held frames from `first`, then clip frames from `clipFrame(plannedFrame)`. */
function buildFrames(
  planned: readonly PlannedFrame[],
  first: PoseFrame,
  clipFrame: (f: PlannedFrame, clipStartMs: number) => PoseFrame,
): { held: PoseFrame[]; clip: PoseFrame[] } {
  const held = heldPoseFrames(first, planned);
  const clipPlanned = planned.filter((f) => f.kind === 'clip');
  const clipStartMs = clipPlanned[0]!.timestampMs;
  return { held, clip: clipPlanned.map((f) => clipFrame(f, clipStartMs)) };
}

function stillFirst(): PoseFrame {
  return buildBodyPose({ timestampMs: 0 });
}

function squatClip(f: PlannedFrame, clipStartMs: number): PoseFrame {
  return squatFrame(f.timestampMs, f.timestampMs - clipStartMs);
}

function startFile(recorder: RecorderState, heldFrameCount: number) {
  return recorder.start(LABELS, 0, { source: 'file', heldFrameCount });
}

describe('RecorderState file mode', () => {
  it('goes straight to neutral without a countdown phase or cues', () => {
    const recorder = new RecorderState();
    const events: RecorderEvent[] = [];
    recorder.onEvent((e) => events.push(e));
    expect(startFile(recorder, MIN_HOLD).ok).toBe(true);
    expect(recorder.phase).toBe('neutral');
    expect(recorder.prompt).toBe('stand still');

    const planned = plan(MIN_HOLD + 20, 3);
    const { held, clip } = buildFrames(planned, stillFirst(), squatClip);
    const recorderB = new RecorderState();
    recorderB.onEvent((e) => events.push(e));
    startFile(recorderB, heldCountOf(planned));
    for (const f of [...held, ...clip]) recorderB.onFrame(f);

    const phases = events.filter((e) => e.type === 'phase-change').map((e) => (e as { to: string }).to);
    expect(phases).not.toContain('countdown');
    expect(phases.slice(0, 3)).toEqual(['neutral', 'neutral', 'move']);
    expect(events.some((e) => e.type === 'neutral-started' || e.type === 'move-started')).toBe(false);
  });

  it('records held then clip frames: neutralSegmentEnd is H and the first move frame is the first clip frame', () => {
    const planned = plan(MIN_HOLD + 30, 4);
    const H = heldCountOf(planned);
    const { held, clip } = buildFrames(planned, stillFirst(), squatClip);
    const recorder = new RecorderState({ moveDurationMs: 100 });
    startFile(recorder, H);
    for (const f of held) recorder.onFrame(f);
    expect(recorder.phase).toBe('move');
    expect(recorder.prompt).toBe('perform the move');
    for (const f of clip) recorder.onFrame(f);
    // "Record for" does not apply: 100 ms would have stopped a camera recording.
    expect(recorder.phase).toBe('move');
    const result = recorder.finishInput();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(recorder.outcome).toBe('stopped');
    const fx = result.fixture;
    expect(fx.neutralSegmentEnd).toBe(H);
    expect(fx.frames).toHaveLength(H + clip.length);
    expect(fx.frames[H]!.t).toBeCloseTo(clip[0]!.timestampMs, 5);
    for (let i = 1; i < fx.frames.length; i++) expect(fx.frames[i]!.t).toBeGreaterThan(fx.frames[i - 1]!.t);
  });

  it('fails with the existing message and saves nothing when there are too few held frames', () => {
    const planned = plan(40, 3, 0);
    const { held, clip } = buildFrames(planned, stillFirst(), squatClip);
    const recorder = new RecorderState();
    startFile(recorder, heldCountOf(planned));
    for (const f of [...held, ...clip]) recorder.onFrame(f);
    expect(recorder.phase).toBe('stopped');
    expect(recorder.outcome).toBe('failed');
    expect(recorder.message).toBe(CALIBRATION_FAILED_MESSAGE);
    expect(recorder.frameCount).toBe(0);
    const result = recorder.finishInput();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('calibration-failed');
  });

  it('fails when the held frames are not still', () => {
    const planned = plan(MIN_HOLD + 30, 3);
    const H = heldCountOf(planned);
    const recorder = new RecorderState();
    startFile(recorder, H);
    for (const f of planned.filter((p) => p.kind === 'held')) {
      // The body drifts steadily, so the stillness window never holds.
      const x = 0.2 + (f.timestampMs / 1000) * 0.2;
      recorder.onFrame(buildBodyPose({ centre: { x, y: 0.5 }, timestampMs: f.timestampMs }));
    }
    expect(recorder.outcome).toBe('failed');
    expect(recorder.message).toBe(CALIBRATION_FAILED_MESSAGE);
    expect(recorder.frameCount).toBe(0);
  });

  it('does not time out calibration on wall time in tick()', () => {
    const planned = plan(MIN_HOLD + 30, 3);
    const { held } = buildFrames(planned, stillFirst(), squatClip);
    const recorder = new RecorderState();
    startFile(recorder, heldCountOf(planned));
    recorder.onFrame(held[0]!);
    recorder.tick(10 * DEFAULT_THRESHOLDS.calibration.timeoutMs);
    expect(recorder.phase).toBe('neutral');
    for (const f of held.slice(1)) recorder.onFrame(f);
    expect(recorder.phase).toBe('move');
  });

  it('applies calibration.timeoutMs to frame timestamps', () => {
    const timeout = DEFAULT_THRESHOLDS.calibration.timeoutMs;
    const recorder = new RecorderState();
    startFile(recorder, 1000);
    recorder.onFrame(squatFrame(0, 0));
    recorder.onFrame(squatFrame(timeout + 100, 700));
    expect(recorder.outcome).toBe('failed');
    expect(recorder.message).toBe(CALIBRATION_FAILED_MESSAGE);
  });

  it('auto-stops with finishInput() when move frames exist', () => {
    const planned = plan(MIN_HOLD, 3);
    const { held, clip } = buildFrames(planned, stillFirst(), squatClip);
    const recorder = new RecorderState();
    startFile(recorder, heldCountOf(planned));
    for (const f of [...held, ...clip.slice(0, 5)]) recorder.onFrame(f);
    const result = recorder.finishInput();
    expect(result.ok).toBe(true);
    expect(recorder.outcome).toBe('stopped');
    expect(recorder.phase).toBe('stopped');
  });

  it('stops early with stop() or finishInput() before any clip frame, saving nothing', () => {
    const planned = plan(MIN_HOLD, 3);
    const { held } = buildFrames(planned, stillFirst(), squatClip);
    const a = new RecorderState();
    startFile(a, heldCountOf(planned));
    for (const f of held) a.onFrame(f);
    expect(a.phase).toBe('move');
    const ra = a.stop(0);
    expect(ra.ok).toBe(false);
    expect(a.outcome).toBe('stopped-early');
    expect(a.message).toBe(STOPPED_EARLY_MESSAGE);
    expect(a.frameCount).toBe(0);

    const b = new RecorderState();
    startFile(b, heldCountOf(planned));
    for (const f of held.slice(0, 10)) b.onFrame(f);
    const rb = b.finishInput();
    expect(rb.ok).toBe(false);
    expect(b.outcome).toBe('stopped-early');
  });

  it('keeps camera behaviour after a file recording on the same instance', () => {
    const recorder = new RecorderState({ countdownSeconds: 2 });
    startFile(recorder, MIN_HOLD);
    recorder.stop(0);
    recorder.reset();
    expect(recorder.start(LABELS, 0).ok).toBe(true);
    expect(recorder.phase).toBe('countdown');
  });
});

describe('file mode recorder to replayer regression', () => {
  function roundTrip(holdFrames: number, minHoldFrames: number) {
    const planned = plan(holdFrames, 4, minHoldFrames);
    const H = heldCountOf(planned);
    const { held, clip } = buildFrames(planned, stillFirst(), squatClip);
    const recorder = new RecorderState();
    startFile(recorder, H);
    for (const f of [...held, ...clip]) recorder.onFrame(f);
    const result = recorder.finishInput();
    if (!result.ok) throw new Error(result.error.message);
    const parsed = parseFixture(result.text);
    if (!parsed.ok) throw new Error(parsed.error.message);
    expect(serializeFixture(parsed.fixture)).toBe(result.text);
    expect(parsed.fixture.neutralSegmentEnd).toBe(H);
    // serializeFixture rounds timestamps to 3 decimals.
    expect(parsed.fixture.frames[H]!.t).toBeCloseTo(clip[0]!.timestampMs, 2);
    const replay = replayFixture(parsed.fixture, 'file-mode.json');
    expect(replay.calibrationEvents.some((e) => e.type === 'calibration-failed')).toBe(false);
    expect(replay.calibrationEvents.filter((e) => e.type === 'calibration-complete')).toHaveLength(1);
    return { fixture: parsed.fixture, replay, H };
  }

  it('replays when the profile appears before the last held frame', () => {
    const { fixture, replay, H } = roundTrip(MIN_HOLD + 40, MIN_HOLD);
    const complete = replay.calibrationEvents.find((e) => e.type === 'calibration-complete')!;
    expect(complete.timestampMs).toBeLessThan(fixture.frames[H - 1]!.t);
  });

  it('replays with exactly the minimum number of held frames', () => {
    roundTrip(MIN_HOLD, MIN_HOLD);
  });
});
