/**
 * Video file source for the Fixture_Recorder: pure schedule logic (Requirements 20.35 to 20.38).
 *
 * No DOM here. The DOM stepper that seeks a `<video>` element is added by a later task.
 *
 * Frame_Interval `I = 1000 / fps` ms. The plan has `H = round(holdS * fps)` held entries
 * (the first frame of the clip, repeated, timestamps `i * I`) followed by clip entries
 * (media time `startS + j / fps` while before the end time, timestamps `(H + j) * I`).
 * The offset `H * I` applies to recorded timestamps only. Media times are never shifted.
 */
import type { PoseFrame, ThresholdConfig } from '../../src/detector';

export interface PlanInput {
  /** Start time in seconds. Default 0. */
  startS: number | undefined;
  /** End time in seconds. Default `durationS`. */
  endS: number | undefined;
  /** `video.duration`. */
  durationS: number;
  /** Frames per second (30). */
  fps: number;
  /** "Hold first frame as neutral (s)". */
  holdS: number;
  /** Smallest number of held frames. See `neutralMinHoldFrames`. */
  minHoldFrames: number;
}

export type PlannedFrame =
  | { kind: 'held'; mediaTimeS: number; timestampMs: number }
  | { kind: 'clip'; mediaTimeS: number; timestampMs: number };

export type PlanError = { field: 'start' | 'end' | 'hold'; message: string };

export type VideoPlan =
  | { ok: true; frames: PlannedFrame[]; endS: number; clamped: boolean }
  | { ok: false; error: PlanError };

/** Only the part of the threshold config that the neutral minimum needs. */
export type CalibrationConfig = { readonly calibration: Pick<ThresholdConfig['calibration'], 'durationMs' | 'minFrames'> };

/** Shown by the page when the end time was clamped. */
export const END_CLAMPED_NOTE = 'End set to the clip length';

/**
 * Smallest number of held frames that lets the calibrator finish:
 * `max(calibration.minFrames, ceil(calibration.durationMs / I) + 1)`.
 */
export function neutralMinHoldFrames(config: CalibrationConfig, fps: number): number {
  const intervalMs = 1000 / fps;
  return Math.max(config.calibration.minFrames, Math.ceil(config.calibration.durationMs / intervalMs) + 1);
}

function badTime(value: number | undefined): boolean {
  return value !== undefined && (!Number.isFinite(value) || value < 0);
}

function fail(field: PlanError['field'], message: string): VideoPlan {
  return { ok: false, error: { field, message } };
}

/** Builds the schedule of held and clip frames, or the first validation error. */
export function planVideoFrames(p: PlanInput): VideoPlan {
  if (badTime(p.startS)) return fail('start', 'Start must be a number of seconds, 0 or more.');
  if (badTime(p.endS)) return fail('end', 'End must be a number of seconds, 0 or more.');
  if (!Number.isFinite(p.durationS) || p.durationS <= 0 || !Number.isFinite(p.fps) || p.fps <= 0) {
    return fail('end', 'The clip has no frames to read.');
  }

  const startS = p.startS ?? 0;
  const requestedEndS = p.endS ?? p.durationS;
  if (startS >= p.durationS) {
    return fail('start', `Start must be before the end of the clip (${p.durationS} s).`);
  }
  const clamped = requestedEndS > p.durationS;
  const endS = clamped ? p.durationS : requestedEndS;
  if (startS >= endS) return fail('start', 'Start must be less than End.');

  const intervalMs = 1000 / p.fps;
  if (!Number.isFinite(p.holdS) || p.holdS < 0) {
    return fail('hold', 'Hold first frame must be a number of seconds, 0 or more.');
  }
  const heldCount = Math.round(p.holdS * p.fps);
  if (heldCount < p.minHoldFrames) {
    const minS = Math.ceil((p.minHoldFrames / p.fps) * 10) / 10;
    return fail('hold', `Hold first frame for at least ${minS} s so that calibration can finish.`);
  }

  const frames: PlannedFrame[] = [];
  for (let i = 0; i < heldCount; i++) {
    frames.push({ kind: 'held', mediaTimeS: startS, timestampMs: i * intervalMs });
  }
  for (let j = 0; startS + j / p.fps < endS; j++) {
    frames.push({ kind: 'clip', mediaTimeS: startS + j / p.fps, timestampMs: (heldCount + j) * intervalMs });
  }
  if (frames.length === heldCount) return fail('end', 'The chosen range has no frames.');

  return { ok: true, frames, endS, clamped };
}

/**
 * One copy of the first detected frame for each held entry of the plan.
 * Landmarks and Image_Size are identical, only the timestamp differs.
 */
export function heldPoseFrames(frame: PoseFrame, frames: readonly PlannedFrame[]): PoseFrame[] {
  return frames.filter((f) => f.kind === 'held').map((f) => ({ ...frame, timestampMs: f.timestampMs }));
}
