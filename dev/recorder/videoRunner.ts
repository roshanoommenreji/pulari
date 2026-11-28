/**
 * DOM stepper for the video file source (Requirements 20.34, 20.35, 20.37, 20.39, 20.41).
 *
 * Thin on purpose: the schedule comes from `planVideoFrames` and the first-frame reuse from
 * `heldPoseFrames` (both pure, in `videoSource.ts`). This file only seeks, waits for a presented
 * frame, detects and hands frames to the sink. It never plays the video and makes no network
 * request: the file is read through an object URL that is always revoked.
 */
import type { PoseFrame } from '../../src/detector';
import {
  heldPoseFrames,
  planVideoFrames,
  type PlanError,
  type PlanInput,
  type PlannedFrame,
} from './videoSource';

/** What the runner needs from the Pose_Adapter video entry (`VideoPoseSource`). */
export interface VideoDetector {
  open(video: HTMLVideoElement): Promise<void>;
  detect(video: HTMLVideoElement, timestampMs: number): PoseFrame | undefined;
  close(): void;
}

export interface VideoRunOptions {
  startS: number | undefined;
  endS: number | undefined;
  holdS: number;
  fps: number;
  minHoldFrames: number;
}

export interface FrameInfo {
  kind: PlannedFrame['kind'];
  /** 1-based position among all planned entries. */
  index: number;
  /** Number of planned entries. */
  total: number;
}

export interface VideoSink {
  /** Called once after the plan is valid and before any frame. */
  onStart?(info: { held: number; total: number; clamped: boolean; endS: number }): void;
  onFrame(frame: PoseFrame, info: FrameInfo): void;
}

export type VideoRunResult =
  | { kind: 'finished' }
  | { kind: 'cancelled' }
  | { kind: 'invalid'; error: PlanError }
  | { kind: 'failed'; message: string };

/** Browser services the stepper uses. Replaced in unit tests. */
export interface VideoEnv {
  createVideo(): HTMLVideoElement;
  createObjectURL(file: File): string;
  revokeObjectURL(url: string): void;
  /** Resolves once the decoder has presented the current frame (bounded, never hangs). */
  framePresented(video: HTMLVideoElement): Promise<void>;
  /** Lets the UI repaint between frames. */
  yieldToUi(): Promise<void>;
  /** Seek and metadata timeout in ms. */
  timeoutMs: number;
}

export const SEEK_TIMEOUT_MS = 5000;
/** Upper bound for waiting on a presented frame after a seek. */
const PRESENT_FALLBACK_MS = 100;
/** `HTMLMediaElement.HAVE_CURRENT_DATA`, spelled out so the module loads without a DOM. */
const HAVE_CURRENT_DATA = 2;

export const MESSAGES = {
  metadata: 'The video could not be read. Try an MP4 or WebM file.',
  seekTimeout: 'The video did not seek in time. Try another file.',
  noPerson: 'No person was found on the first frame. Pick a start time where the whole body is in view.',
  model: 'The pose model could not be loaded.',
} as const;

function seekError(timeS: number): string {
  return `The video could not be decoded at ${timeS.toFixed(2)} s. Try another file.`;
}

export const browserEnv: VideoEnv = {
  createVideo(): HTMLVideoElement {
    return document.createElement('video');
  },
  createObjectURL: (file) => URL.createObjectURL(file),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  framePresented(video): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        resolve();
      };
      if ('requestVideoFrameCallback' in video) {
        video.requestVideoFrameCallback(finish);
        setTimeout(finish, PRESENT_FALLBACK_MS);
      } else {
        requestAnimationFrame(finish);
      }
    });
  },
  yieldToUi: () => new Promise((resolve) => setTimeout(resolve, 0)),
  timeoutMs: SEEK_TIMEOUT_MS,
};

class RunFailure extends Error {}

/** Resolves on the first `okEvent`, rejects on `error` or after `timeoutMs`. */
function waitForEvent(
  video: HTMLVideoElement,
  okEvent: string,
  timeoutMs: number,
  onTimeout: string,
  onError: string,
  trigger?: () => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timer);
      video.removeEventListener(okEvent, onOk);
      video.removeEventListener('error', onErr);
    };
    const onOk = (): void => {
      cleanup();
      resolve();
    };
    const onErr = (): void => {
      cleanup();
      reject(new RunFailure(onError));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new RunFailure(onTimeout));
    }, timeoutMs);
    // Listeners first, then the action that can fire the event.
    video.addEventListener(okEvent, onOk);
    video.addEventListener('error', onErr);
    trigger?.();
  });
}

/**
 * Sets `currentTime` and waits for `seeked`. When the time does not change no `seeked` event
 * fires, so it resolves at once (the current frame is already presented).
 */
async function awaitSeek(video: HTMLVideoElement, timeS: number, frameS: number, env: VideoEnv): Promise<void> {
  if (Math.abs(video.currentTime - timeS) < frameS / 2) {
    if (video.readyState >= HAVE_CURRENT_DATA) return;
    // Same time but no frame decoded yet (right after metadata): wait for the first frame.
    await waitForEvent(video, 'loadeddata', env.timeoutMs, MESSAGES.seekTimeout, seekError(timeS));
    return;
  }
  await waitForEvent(video, 'seeked', env.timeoutMs, MESSAGES.seekTimeout, seekError(timeS), () => {
    video.currentTime = timeS;
  });
  await env.framePresented(video);
}

/**
 * Reads a video file frame by frame and feeds the sink: held frames (the first frame detected
 * once and copied) then one detected frame per clip entry, all at the planned timestamps.
 * Always revokes the object URL and closes the detector.
 */
export async function runVideoFile(
  file: File,
  opts: VideoRunOptions,
  source: VideoDetector,
  sink: VideoSink,
  signal: AbortSignal,
  env: VideoEnv = browserEnv,
): Promise<VideoRunResult> {
  const url = env.createObjectURL(file);
  const video = env.createVideo();
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    await waitForEvent(video, 'loadedmetadata', env.timeoutMs, MESSAGES.metadata, MESSAGES.metadata, () => {
      video.src = url;
    });
    if (signal.aborted) return { kind: 'cancelled' };

    const plan = planVideoFrames({
      startS: opts.startS,
      endS: opts.endS,
      durationS: video.duration,
      fps: opts.fps,
      holdS: opts.holdS,
      minHoldFrames: opts.minHoldFrames,
    } satisfies PlanInput);
    if (!plan.ok) return { kind: 'invalid', error: plan.error };

    try {
      await source.open(video);
    } catch {
      return { kind: 'failed', message: MESSAGES.model };
    }

    const total = plan.frames.length;
    const heldCount = plan.frames.filter((f) => f.kind === 'held').length;
    sink.onStart?.({ held: heldCount, total, clamped: plan.clamped, endS: plan.endS });

    const frameS = 1 / opts.fps;
    let index = 0;
    let first: PoseFrame | undefined;

    if (heldCount > 0) {
      const entry = plan.frames[0]!;
      await awaitSeek(video, entry.mediaTimeS, frameS, env);
      first = source.detect(video, entry.timestampMs);
      if (!first) return { kind: 'failed', message: MESSAGES.noPerson };
      for (const frame of heldPoseFrames(first, plan.frames)) {
        if (signal.aborted) return { kind: 'cancelled' };
        index += 1;
        sink.onFrame(frame, { kind: 'held', index, total });
      }
      await env.yieldToUi();
    }

    for (const entry of plan.frames) {
      if (entry.kind !== 'clip') continue;
      if (signal.aborted) return { kind: 'cancelled' };
      index += 1;
      await awaitSeek(video, entry.mediaTimeS, frameS, env);
      if (signal.aborted) return { kind: 'cancelled' };
      const frame = source.detect(video, entry.timestampMs);
      // No person on a clip frame: skip it, like a dropped camera frame. Timestamps still increase.
      if (frame) sink.onFrame(frame, { kind: 'clip', index, total });
      await env.yieldToUi();
    }
    return { kind: 'finished' };
  } catch (e) {
    const message = e instanceof RunFailure ? e.message : e instanceof Error ? e.message : String(e);
    return { kind: 'failed', message };
  } finally {
    source.close();
    video.removeAttribute('src');
    env.revokeObjectURL(url);
  }
}
