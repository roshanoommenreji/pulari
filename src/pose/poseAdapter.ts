import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark as MpLandmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Landmark, PoseFrame } from '../detector/index.ts';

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

const MODEL_FILE = 'pose_landmarker_full.task';
/** The loader script the WASM fileset needs, used to name a failing WASM file. */
const WASM_FILE = 'vision_wasm_internal.wasm';

function baseUrl(): string {
  return `${import.meta.env.BASE_URL}mediapipe/`;
}

function toImage(l: NormalizedLandmark): Landmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

function toWorld(l: MpLandmark): Landmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

/** Names the first of our own static files that cannot be fetched. Defaults to the model. */
async function findFailingFile(): Promise<string> {
  const candidates = [`${baseUrl()}wasm/${WASM_FILE}`, `${baseUrl()}${MODEL_FILE}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) return url;
    } catch {
      return url;
    }
  }
  return `${baseUrl()}${MODEL_FILE}`;
}

async function createLandmarker(): Promise<PoseLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(`${baseUrl()}wasm`);
  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${baseUrl()}${MODEL_FILE}`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  try {
    return await make('GPU');
  } catch {
    return await make('CPU');
  }
}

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
    const image = result.landmarks[0];
    if (!image) return; // Nobody detected: emit nothing.
    const world = result.worldLandmarks[0];

    const frame: PoseFrame = {
      timestampMs,
      imageSize: { width: video.videoWidth, height: video.videoHeight },
      image: image.map(toImage),
      ...(world ? { world: world.map(toWorld) } : {}),
    };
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
