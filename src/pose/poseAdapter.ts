import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PoseFrame } from '../detector';
import { createLandmarker, findFailingFile, resultToPoseFrame } from './landmarker';

export type PoseAdapterError =
  | { kind: 'camera-denied' }
  | { kind: 'model-load-failed'; file: string };

export interface PoseAdapter {
  /** Requests the webcam, loads the model and starts emitting frames. */
  start(): Promise<void>;
  /** Stops all webcam tracks and releases the Pose Landmarker. */
  stop(): void;
  onFrame(cb: (f: PoseFrame) => void): void;
  onError(cb: (e: PoseAdapterError) => void): void;
  /** The one video element the adapter reads frames from. Stable for the adapter's lifetime. */
  readonly video: HTMLVideoElement;
  /** The active camera stream, or undefined when stopped. Never a second getUserMedia stream. */
  readonly stream: MediaStream | undefined;
}

export { createVideoPoseSource, type VideoPoseSource } from './videoPoseSource';

export function createPoseAdapter(): PoseAdapter {
  const frameListeners: Array<(f: PoseFrame) => void> = [];
  const errorListeners: Array<(e: PoseAdapterError) => void> = [];

  let stream: MediaStream | undefined;
  const videoEl = document.createElement('video');
  videoEl.muted = true;
  videoEl.playsInline = true;
  let video: HTMLVideoElement | undefined;
  let landmarker: PoseLandmarker | undefined;
  let generation = 0;
  let running = false;
  let lastTimestampMs = Number.NEGATIVE_INFINITY;
  let lastVideoTime = -1;

  const emitError = (e: PoseAdapterError): void => {
    for (const cb of errorListeners) cb(e);
  };

  const release = (): void => {
    generation += 1;
    running = false;
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
    videoEl.pause();
    videoEl.srcObject = null;
    video = undefined;
    landmarker?.close();
    landmarker = undefined;
  };

  const detect = (): void => {
    if (!landmarker || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    const now = performance.now();
    const timestampMs = now > lastTimestampMs ? now : lastTimestampMs + 1;
    lastTimestampMs = timestampMs;

    let result;
    try {
      result = landmarker.detectForVideo(video, timestampMs);
    } catch {
      return; // Skip this video frame; the next one may succeed.
    }
    const frame = resultToPoseFrame(result, { width: video.videoWidth, height: video.videoHeight }, timestampMs);
    if (!frame) return; // Nobody detected: emit nothing.
    for (const cb of frameListeners) cb(frame);
  };

  const schedule = (gen: number): void => {
    const v = video;
    if (!v || gen !== generation) return;
    const step = (): void => {
      if (gen !== generation) return;
      detect();
      schedule(gen);
    };
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(step);
    else requestAnimationFrame(step);
  };

  return {
    get video(): HTMLVideoElement {
      return videoEl;
    },
    get stream(): MediaStream | undefined {
      return stream;
    },
    async start(): Promise<void> {
      if (running) return;
      running = true;
      generation += 1;
      const gen = generation;
      lastTimestampMs = Number.NEGATIVE_INFINITY;
      lastVideoTime = -1;

      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
      } catch {
        if (gen === generation) release();
        emitError({ kind: 'camera-denied' });
        return;
      }
      if (gen !== generation) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = media;

      let lm: PoseLandmarker;
      try {
        lm = await createLandmarker();
      } catch {
        const file = await findFailingFile();
        if (gen === generation) release();
        emitError({ kind: 'model-load-failed', file });
        return;
      }
      if (gen !== generation) {
        lm.close();
        return;
      }
      landmarker = lm;

      const el = videoEl;
      el.srcObject = media;
      video = el;
      try {
        await el.play();
      } catch {
        if (gen === generation) release();
        emitError({ kind: 'camera-denied' });
        return;
      }
      if (gen !== generation) return;
      schedule(gen);
    },

    stop(): void {
      release();
    },

    onFrame(cb: (f: PoseFrame) => void): void {
      frameListeners.push(cb);
    },

    onError(cb: (e: PoseAdapterError) => void): void {
      errorListeners.push(cb);
    },
  };
}
