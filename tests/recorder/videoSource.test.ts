import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, type PoseFrame } from '../../src/detector';
import {
  heldPoseFrames,
  neutralMinHoldFrames,
  planVideoFrames,
  type PlanInput,
  type VideoPlan,
} from '../../dev/recorder/videoSource';

const FPS = 30;
const INTERVAL_MS = 1000 / FPS;
const MIN_HOLD = neutralMinHoldFrames(DEFAULT_THRESHOLDS, FPS);

function input(over: Partial<PlanInput> = {}): PlanInput {
  return { startS: undefined, endS: undefined, durationS: 2, fps: FPS, holdS: 3, minHoldFrames: MIN_HOLD, ...over };
}

function okPlan(over: Partial<PlanInput> = {}) {
  const plan = planVideoFrames(input(over));
  if (!plan.ok) throw new Error(`expected a plan, got ${plan.error.message}`);
  return plan;
}

function errorOf(plan: VideoPlan) {
  if (plan.ok) throw new Error('expected an error');
  return plan.error;
}

describe('neutralMinHoldFrames', () => {
  it('is 61 frames at the default config and 30 fps', () => {
    expect(MIN_HOLD).toBe(61);
  });

  it('uses minFrames when it is larger', () => {
    const config = { calibration: { durationMs: 100, minFrames: 50 } };
    expect(neutralMinHoldFrames(config, FPS)).toBe(50);
  });
});

describe('planVideoFrames schedule', () => {
  it('holds 90 frames and then one clip frame per interval', () => {
    const plan = okPlan();
    const held = plan.frames.filter((f) => f.kind === 'held');
    const clip = plan.frames.filter((f) => f.kind === 'clip');
    expect(held).toHaveLength(90);
    expect(clip).toHaveLength(60);
    expect(plan.frames.slice(0, 90).every((f) => f.kind === 'held')).toBe(true);
    expect(plan.endS).toBe(2);
    expect(plan.clamped).toBe(false);
  });

  it('has strictly increasing timestamps i * I then (H + j) * I', () => {
    const { frames } = okPlan();
    frames.forEach((f, k) => expect(f.timestampMs).toBeCloseTo(k * INTERVAL_MS, 9));
    const stamps = frames.map((f) => f.timestampMs);
    stamps.slice(1).forEach((t, k) => expect(t).toBeGreaterThan(stamps[k] ?? Infinity));
  });

  it('puts every held entry at the start time', () => {
    const { frames } = okPlan({ startS: 0.5 });
    const held = frames.filter((f) => f.kind === 'held');
    expect(new Set(held.map((f) => f.mediaTimeS))).toEqual(new Set([0.5]));
  });

  it('steps clip entries by 1 / fps from the start to before the end', () => {
    const { frames } = okPlan({ startS: 0.5, endS: 1 });
    const clip = frames.filter((f) => f.kind === 'clip');
    expect(clip).toHaveLength(15);
    clip.forEach((f, j) => expect(f.mediaTimeS).toBeCloseTo(0.5 + j / FPS, 9));
    expect(clip.at(-1)?.mediaTimeS).toBeLessThan(1);
  });

  it('clamps an end beyond the clip and reports it', () => {
    const plan = okPlan({ endS: 10 });
    expect(plan.clamped).toBe(true);
    expect(plan.endS).toBe(2);
    expect(plan.frames.filter((f) => f.kind === 'clip')).toHaveLength(60);
  });

  it('does not report a clamp when the end equals the clip length', () => {
    expect(okPlan({ endS: 2 }).clamped).toBe(false);
  });

  it('keeps one clip entry when the range is shorter than one interval', () => {
    const plan = okPlan({ startS: 1, endS: 1.01 });
    expect(plan.frames.filter((f) => f.kind === 'clip')).toHaveLength(1);
  });

  it('accepts a clip shorter than one interval', () => {
    const plan = okPlan({ durationS: 0.02 });
    expect(plan.frames.filter((f) => f.kind === 'clip')).toHaveLength(1);
  });

  it('accepts the exact minimum hold', () => {
    const plan = okPlan({ holdS: MIN_HOLD / FPS });
    expect(plan.frames.filter((f) => f.kind === 'held')).toHaveLength(MIN_HOLD);
  });
});

describe('planVideoFrames validation', () => {
  it.each([
    ['negative start', { startS: -1 }, 'start'],
    ['NaN start', { startS: Number.NaN }, 'start'],
    ['infinite start', { startS: Infinity }, 'start'],
    ['negative end', { endS: -0.5 }, 'end'],
    ['NaN end', { endS: Number.NaN }, 'end'],
    ['infinite end', { endS: Infinity }, 'end'],
    ['start equal to end', { startS: 1, endS: 1 }, 'start'],
    ['start after end', { startS: 1.5, endS: 1 }, 'start'],
    ['start at the clip length', { startS: 2 }, 'start'],
    ['start beyond the clip', { startS: 5, endS: 9 }, 'start'],
    ['zero clip length', { durationS: 0 }, 'end'],
    ['non-finite clip length', { durationS: Number.NaN }, 'end'],
    ['negative hold', { holdS: -1 }, 'hold'],
    ['NaN hold', { holdS: Number.NaN }, 'hold'],
    ['zero hold', { holdS: 0 }, 'hold'],
  ] as const)('rejects %s naming the %s field', (_name, over, field) => {
    expect(errorOf(planVideoFrames(input(over))).field).toBe(field);
  });

  it('names the minimum hold in seconds', () => {
    const error = errorOf(planVideoFrames(input({ holdS: 2 })));
    expect(error.field).toBe('hold');
    expect(error.message).toContain('at least 2.1 s');
  });

  it('rejects a hold one frame below the minimum', () => {
    expect(errorOf(planVideoFrames(input({ holdS: (MIN_HOLD - 1) / FPS }))).field).toBe('hold');
  });

  it('passes the default 3 s hold at the default thresholds', () => {
    expect(planVideoFrames(input()).ok).toBe(true);
  });
});

describe('heldPoseFrames', () => {
  const frame: PoseFrame = {
    timestampMs: 0,
    imageSize: { width: 640, height: 480 },
    image: [{ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }],
  };

  it('copies the frame once per held entry with the planned timestamps', () => {
    const { frames } = okPlan();
    const held = heldPoseFrames(frame, frames);
    expect(held).toHaveLength(90);
    held.forEach((h, i) => {
      expect(h.timestampMs).toBeCloseTo(i * INTERVAL_MS, 9);
      expect(h.image).toEqual(frame.image);
      expect(h.imageSize).toEqual(frame.imageSize);
    });
  });
});
